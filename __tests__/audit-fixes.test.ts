import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { readSchemaSql, sqliteD1 } from '@/lib/local';
import { clearAccountLocalState } from '@/lib/account-storage';
import { ChantEngine, type ChantClock, type StorageLike } from '@/lib/chant-engine';
import { sendChantReportHttp, type PendingChantReport, type ReportTransportResult } from '@/lib/chant-report';
import { JOURNEY_TARGETS } from '@/lib/journey';
import { SKIN_STORE_KEYS, SkinStore } from '@/lib/skins/store';

const envState = vi.hoisted(() => ({
  db: null as any,
  owner: 'owner-a',
  authenticated: true,
  r2: new Map<string, { body: ArrayBuffer; contentType: string }>(),
}));

vi.mock('@/lib/session', () => ({
  requireSession: async () => envState.authenticated,
  currentOwner: async () => (envState.authenticated ? envState.owner : null),
}));

vi.mock('@/lib/runtime', () => ({
  getEnv: () => ({
    DB: envState.db,
    IMAGES: {
      put: async (key: string, value: ArrayBuffer, opts?: { httpMetadata?: { contentType?: string } }) => {
        envState.r2.set(key, { body: value, contentType: opts?.httpMetadata?.contentType ?? 'application/octet-stream' });
      },
      get: async (key: string) => {
        const hit = envState.r2.get(key);
        if (!hit) return null;
        return { body: hit.body, httpMetadata: { contentType: hit.contentType } };
      },
      delete: async (key: string) => {
        envState.r2.delete(key);
      },
    },
  }),
}));

function memoryStorage(): StorageLike & { raw: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    raw: map,
    get length() { return map.size; },
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
  };
}

class FakeClock implements ChantClock {
  current = 1_700_000_000_000;
  private nextId = 1;
  private timers = new Map<number, { at: number; fn: () => void }>();
  now() { return this.current; }
  setTimeout(fn: () => void, ms: number) {
    const id = this.nextId++;
    this.timers.set(id, { at: this.current + ms, fn });
    return id as unknown as ReturnType<typeof setTimeout>;
  }
  clearTimeout(id: ReturnType<typeof setTimeout>) {
    this.timers.delete(id as unknown as number);
  }
  advance(ms: number) {
    this.current += ms;
    for (const [id, timer] of Array.from(this.timers.entries())) {
      if (timer.at <= this.current) {
        this.timers.delete(id);
        timer.fn();
      }
    }
  }
}

describe('审计修复回归测试', () => {
  let sqlite: any;

  beforeEach(() => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(readSchemaSql());
    envState.db = sqliteD1(sqlite);
    envState.owner = 'owner-a';
    envState.authenticated = true;
    envState.r2.clear();
  });

  afterEach(() => {
    sqlite.close();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('Item 1: 图片接口严格校验 owner 归属，阻止跨账号列举、查看、上传与删除', async () => {
    const practices = await import('@/app/api/practices/route');
    const images = await import('@/app/api/images/route');
    const imageDetail = await import('@/app/api/images/[id]/route');
    const imgGet = await import('@/app/api/img/[...key]/route');

    const created = await (await practices.POST(new NextRequest('http://localhost/api/practices', {
      method: 'POST',
      body: JSON.stringify({ name: 'A 的发愿', prompts: [], target: 108 }),
    }))).json() as { id: string };

    // owner-a 上传图片
    const formA = new FormData();
    formA.append('counter_id', created.id);
    formA.append('file', new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' }));
    const uploadRes = await images.POST(new NextRequest('http://localhost/api/images', { method: 'POST', body: formA }));
    expect(uploadRes.status).toBe(201);
    const uploaded = await uploadRes.json() as { id: string; url: string };
    const r2Key = uploaded.url.replace(/^\/api\/img\//, '');

    // owner-a 可列举与读取
    expect((await images.GET(new NextRequest(`http://localhost/api/images?counter_id=${created.id}`))).status).toBe(200);
    expect((await imgGet.GET(new NextRequest(`http://localhost/api/img/${r2Key}`), { params: Promise.resolve({ key: r2Key.split('/') }) })).status).toBe(200);

    // 切换为 owner-b：列举、读取、上传、删除全部 404
    envState.owner = 'owner-b';
    expect((await images.GET(new NextRequest(`http://localhost/api/images?counter_id=${created.id}`))).status).toBe(404);
    expect((await imgGet.GET(new NextRequest(`http://localhost/api/img/${r2Key}`), { params: Promise.resolve({ key: r2Key.split('/') }) })).status).toBe(404);

    const formB = new FormData();
    formB.append('counter_id', created.id);
    formB.append('file', new File([new Uint8Array([4, 5, 6])], 'b.png', { type: 'image/png' }));
    expect((await images.POST(new NextRequest('http://localhost/api/images', { method: 'POST', body: formB }))).status).toBe(404);
    expect((await imageDetail.DELETE(new NextRequest(`http://localhost/api/images/${uploaded.id}`, { method: 'DELETE' }), { params: Promise.resolve({ id: uploaded.id }) })).status).toBe(404);

    // 切回 owner-a：图片仍在且可正常删除
    envState.owner = 'owner-a';
    expect((await imageDetail.DELETE(new NextRequest(`http://localhost/api/images/${uploaded.id}`, { method: 'DELETE' }), { params: Promise.resolve({ id: uploaded.id }) })).status).toBe(200);
  });

  it('Item 3: /api/journey 按 query 参数 timeZone 计算今日/本周/本月', async () => {
    vi.useFakeTimers();
    // 2026-04-16T02:00:00Z -> Asia/Shanghai 是 2026-04-16，America/Los_Angeles 是 2026-04-15
    vi.setSystemTime(new Date('2026-04-16T02:00:00Z'));

    const practices = await import('@/app/api/practices/route');
    const taps = await import('@/app/api/counters/[id]/taps/route');
    const journey = await import('@/app/api/journey/route');

    const created = await (await practices.POST(new NextRequest('http://localhost/api/practices', {
      method: 'POST',
      body: JSON.stringify({ name: '洛杉矶念诵', prompts: [], target: 108 }),
    }))).json() as { id: string };

    await taps.POST(new NextRequest(`http://localhost/api/counters/${created.id}/taps`, {
      method: 'POST',
      body: JSON.stringify({ event_id: 'tz-evt-1', delta: 10, seconds: 120, date: '2026-04-15' }),
    }), { params: Promise.resolve({ id: created.id }) });

    const laRes = await journey.GET(new NextRequest('http://localhost/api/journey?timeZone=America/Los_Angeles'));
    expect(laRes.status).toBe(200);
    expect(await laRes.json()).toMatchObject({ today: 120, seconds: 120 });

    const shRes = await journey.GET(new NextRequest('http://localhost/api/journey?timeZone=Asia/Shanghai'));
    expect(shRes.status).toBe(200);
    expect(await shRes.json()).toMatchObject({ today: 0, seconds: 120 });
  });

  it('Item 4: 退出登录清理账号级缓存、水位线与待同步队列，且 SkinStore.reset 后新账号正常弹窗', () => {
    const storage = memoryStorage();
    storage.setItem('muyu:cache:journey', '{"seconds":9999}');
    storage.setItem('muyu:cache:practices', '{"practices":[],"wishlists":[]}');
    storage.setItem('muyu:cache:counters', '[]');
    storage.setItem('muyu:journey-cleared', '25');
    storage.setItem(SKIN_STORE_KEYS.unlockSeen, '25');
    storage.setItem(SKIN_STORE_KEYS.activeSkin, 'lotus');
    storage.setItem('muyu:selected-counter', 'c-old');
    storage.setItem('muyu:last-practice', 'p-old');
    storage.setItem('muyu:username', 'alice');
    storage.setItem('muyu:pending-chant-reports:evt-1', '{"item":{}}');
    // 设备级偏好保留
    storage.setItem('muyu:settings', '{"soundEnabled":false}');
    storage.setItem('muyu:theme', 'dark');

    const store = new SkinStore({ storage });
    store.syncJourney({ seconds: JOURNEY_TARGETS[20], today: 0, week: 0, month: 0, seed: 1 });
    expect(store.getSnapshot().cleared).toBeGreaterThan(10);

    clearAccountLocalState(storage);
    store.reset();

    expect(storage.getItem('muyu:cache:journey')).toBeNull();
    expect(storage.getItem('muyu:cache:practices')).toBeNull();
    expect(storage.getItem('muyu:cache:counters')).toBeNull();
    expect(storage.getItem('muyu:journey-cleared')).toBeNull();
    expect(storage.getItem(SKIN_STORE_KEYS.unlockSeen)).toBeNull();
    expect(storage.getItem(SKIN_STORE_KEYS.activeSkin)).toBeNull();
    expect(storage.getItem('muyu:selected-counter')).toBeNull();
    expect(storage.getItem('muyu:last-practice')).toBeNull();
    expect(storage.getItem('muyu:username')).toBeNull();
    expect(storage.getItem('muyu:pending-chant-reports:evt-1')).toBeNull();
    expect(storage.getItem('muyu:settings')).toBe('{"soundEnabled":false}');
    expect(storage.getItem('muyu:theme')).toBe('dark');

    // 新账号（低进度）首次同步立水位，跨过第 2 关正常弹出解锁
    expect(store.syncJourney({ seconds: JOURNEY_TARGETS[0], today: 0, week: 0, month: 0, seed: 7 })).toBeNull();
    const unlocked = store.syncJourney({ seconds: JOURNEY_TARGETS[1], today: 0, week: 0, month: 0, seed: 7 });
    expect(unlocked).not.toBeNull();
    expect(store.getSnapshot().pendingUnlock?.skin.id).toBe(unlocked?.id);
  });

  it('Item 5: target 为 0 时服务端返回 400 而非数据库 CHECK 约束 500', async () => {
    const practices = await import('@/app/api/practices/route');
    const res = await practices.POST(new NextRequest('http://localhost/api/practices', {
      method: 'POST',
      body: JSON.stringify({ name: '时长发愿', prompts: [], target: 0, targetKind: 'time', targetSeconds: 3600 }),
    }));
    expect(res.status).toBe(400);
  });

  it('Item 6: 401 保留待同步队列不丢弃，且次数模式长批次 (>3600s) 正常上报', async () => {
    // 6A: sendChantReportHttp 对 401 返回 auth
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{"error":"未登录"}', { status: 401 }));
    const authRes = await sendChantReportHttp({
      eventId: 'e1', counterId: 'c1', date: '2026-04-15', path: 'taps', amount: 10, seconds: 20,
    });
    expect(authRes).toBe('auth');

    // ChantEngine 收到 auth 不丢弃队列，重新登录后 flush 可补报成功
    const clock = new FakeClock();
    const storage = memoryStorage();
    let mode: ReportTransportResult = 'auth';
    const sent: PendingChantReport[] = [];
    const engine = new ChantEngine({
      storage,
      clock,
      transport: {
        sendReport: async (report) => {
          sent.push(report);
          return mode;
        },
      },
    });
    engine.configure({
      counterId: 'c1',
      isTime: false,
      idleSeconds: 60,
      threshold: 2,
      timeZone: 'Asia/Shanghai',
      attentionEnabled: false,
    });

    engine.tap();
    clock.advance(1000);
    engine.tap();
    await Promise.resolve();
    await Promise.resolve();

    expect(sent).toHaveLength(1);
    expect(engine.hasPending()).toBe(true);
    expect(engine.pendingFor('c1')).toBe(2);
    expect(engine.getSnapshot().syncError).toContain('登录已过期');

    // 重新登录后再次 flush
    mode = 'ok';
    await engine.flush();
    expect(engine.hasPending()).toBe(false);
    expect(engine.pendingFor('c1')).toBe(0);
    expect(engine.getSnapshot().syncError).toBe('');
    engine.dispose();

    // 6B: 服务端接受 seconds > 3600 的长批次上报
    const practices = await import('@/app/api/practices/route');
    const taps = await import('@/app/api/counters/[id]/taps/route');
    const created = await (await practices.POST(new NextRequest('http://localhost/api/practices', {
      method: 'POST',
      body: JSON.stringify({ name: '长批次计数', prompts: [], target: 10000 }),
    }))).json() as { id: string };

    const longBatch = await taps.POST(new NextRequest(`http://localhost/api/counters/${created.id}/taps`, {
      method: 'POST',
      body: JSON.stringify({ event_id: 'long-batch-1', delta: 2000, seconds: 4200, date: '2026-04-15' }),
    }), { params: Promise.resolve({ id: created.id }) });
    expect(longBatch.status).toBe(200);
    expect(await longBatch.json()).toMatchObject({ total: 2000, applied: true });
  });

  it('Round 2: 编辑、公开、公开后再编辑、撤回及详情读取按 timeZone 保留 today_total', async () => {
    vi.useFakeTimers();
    // 2026-04-16T02:00:00Z -> America/Los_Angeles 是 2026-04-15，Asia/Shanghai 是 2026-04-16
    vi.setSystemTime(new Date('2026-04-16T02:00:00Z'));

    const practices = await import('@/app/api/practices/route');
    const practiceDetail = await import('@/app/api/practices/[id]/route');
    const taps = await import('@/app/api/counters/[id]/taps/route');

    const created = await (await practices.POST(new NextRequest('http://localhost/api/practices', {
      method: 'POST',
      body: JSON.stringify({ name: '早课发愿', prompts: ['南无阿弥陀佛'], target: 108 }),
    }))).json() as { id: string };

    await taps.POST(new NextRequest(`http://localhost/api/counters/${created.id}/taps`, {
      method: 'POST',
      body: JSON.stringify({ event_id: 'r2-evt-1', delta: 15, seconds: 180, date: '2026-04-15' }),
    }), { params: Promise.resolve({ id: created.id }) });

    const ctx = { params: Promise.resolve({ id: created.id }) };
    const laUrl = `http://localhost/api/practices/${created.id}?timeZone=America%2FLos_Angeles`;
    const shUrl = `http://localhost/api/practices/${created.id}?timeZone=Asia%2FShanghai`;

    // 1. GET 详情按时区返回今日统计
    const gotLa = await practiceDetail.GET(new NextRequest(laUrl), ctx);
    expect(gotLa.status).toBe(200);
    expect(await gotLa.json()).toMatchObject({ personal_total: 15, today_total: 15 });

    const gotSh = await practiceDetail.GET(new NextRequest(shUrl), ctx);
    expect(gotSh.status).toBe(200);
    expect(await gotSh.json()).toMatchObject({ personal_total: 15, today_total: 0 });

    // 2. PATCH 编辑私有发愿保留 today_total
    const patchedPrivate = await practiceDetail.PATCH(new NextRequest(laUrl, {
      method: 'PATCH',
      body: JSON.stringify({ name: '早课发愿·改' }),
    }), ctx);
    expect(patchedPrivate.status).toBe(200);
    expect(await patchedPrivate.json()).toMatchObject({ name: '早课发愿·改', personal_total: 15, today_total: 15 });

    // 3. POST publish 保留 today_total
    const published = await practiceDetail.POST(new NextRequest(laUrl, {
      method: 'POST',
      body: JSON.stringify({ action: 'publish' }),
    }), ctx);
    expect(published.status).toBe(200);
    expect(await published.json()).toMatchObject({ visibility: 'public', personal_total: 15, today_total: 15 });

    // 4. PATCH 编辑已公开发愿（走重新送审分支）保留 today_total，且切换为时长模式时返回今日秒数
    const patchedPublic = await practiceDetail.PATCH(new NextRequest(laUrl, {
      method: 'PATCH',
      body: JSON.stringify({ targetKind: 'time', targetSeconds: 3600 }),
    }), ctx);
    expect(patchedPublic.status).toBe(200);
    expect(await patchedPublic.json()).toMatchObject({
      visibility: 'public',
      targetKind: 'time',
      personal_total: 180,
      today_total: 180,
    });

    // 5. POST unpublish 保留 today_total
    const unpublished = await practiceDetail.POST(new NextRequest(laUrl, {
      method: 'POST',
      body: JSON.stringify({ action: 'unpublish' }),
    }), ctx);
    expect(unpublished.status).toBe(200);
    expect(await unpublished.json()).toMatchObject({ visibility: 'private', personal_total: 180, today_total: 180 });
  });
});
