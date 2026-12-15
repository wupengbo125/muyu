import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { readSchemaSql, sqliteD1 } from '@/lib/local';
import { prepareAccountLocalStateForLogin, type AccountLoginStorage } from '@/lib/account-storage';
import { ChantLedger } from '@/lib/chant-ledger';
import { PracticeModule } from '@/lib/practice-module';
import { ADMIN_USERNAME } from '@/lib/session';

const envState = vi.hoisted(() => ({
  db: null as any,
  owner: 'owner-a',
  authenticated: true,
  r2: new Map<string, { body: ArrayBuffer; contentType: string }>(),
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

vi.mock('@/lib/session', async () => {
  const actual = await vi.importActual<typeof import('@/lib/session')>('@/lib/session');
  return {
    ...actual,
    requireSession: async () => envState.authenticated,
    currentOwner: async () => (envState.authenticated ? envState.owner : null),
  };
});

function memoryStorage(): AccountLoginStorage & { raw: Map<string, string> } {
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

describe('bug hunt regressions', () => {
  let sqlite: any;

  beforeEach(() => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(readSchemaSql());
    envState.db = sqliteD1(sqlite);
    envState.owner = 'owner-a';
    envState.authenticated = true;
    envState.r2.clear();
    process.env.common_username = 'main';
    process.env.common_password = 'main-pass';
    delete process.env.account2_username;
    delete process.env.account2_password;
  });

  afterEach(() => {
    sqlite.close();
  });

  it('blocks public registration of reserved ADMIN_USERNAME', async () => {
    const registerRoute = await import('@/app/api/auth/register/route');
    const res = await registerRoute.POST(new NextRequest('http://localhost/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: ADMIN_USERNAME, password: 'attacker-password' }),
      headers: { 'cf-connecting-ip': '2.2.2.2' },
    }));
    expect(res.status).toBe(409);
  });

  it('preserves taps and seconds when recordTaps flushes onto a time-mode practice', async () => {
    const practices = new PracticeModule({ db: envState.db });
    const created = await practices.create('owner-a', {
      name: '楞严咒',
      prompts: [],
      target: 100,
      targetKind: 'time',
      targetSeconds: 3600,
      idleSeconds: 20,
      minSeconds: 50,
    });
    let clock = Date.parse('2026-12-15T01:00:00Z');
    const ledger = new ChantLedger({ db: envState.db, now: () => clock });

    const first = await ledger.recordTaps('owner-a', created.id, {
      event_id: 'offline-batch-1',
      delta: 100,
      seconds: 180,
      date: '2026-12-15',
    });
    expect(first.applied).toBe(true);
    expect(first.total).toBe(180);

    clock += 7_000;
    const second = await ledger.recordTaps('owner-a', created.id, {
      event_id: 'offline-batch-2',
      delta: 100,
      seconds: 180,
      date: '2026-12-15',
    });
    expect(second.applied).toBe(true);
    expect(second.total).toBe(360);

    const row = sqlite.prepare('SELECT taps_total, taps_today, seconds_total, seconds_today FROM counters WHERE id = ?').get(created.id);
    expect(row).toEqual({ taps_total: 200, taps_today: 200, seconds_total: 360, seconds_today: 360 });
  });

  it('rejects non-raster MIME types in POST /api/images and hardens GET /api/img/[...key] headers', async () => {
    const practices = new PracticeModule({ db: envState.db });
    const created = await practices.create('owner-a', {
      name: '佛号',
      prompts: [],
      target: 100,
      targetKind: 'count',
      targetSeconds: 0,
      idleSeconds: 20,
      minSeconds: 50,
    });

    const imagesRoute = await import('@/app/api/images/route');
    const imgRoute = await import('@/app/api/img/[...key]/route');

    const htmlForm = new FormData();
    htmlForm.set('counter_id', created.id);
    htmlForm.set('file', new File(['<script>alert(1)</script>'], 'xss.html', { type: 'text/html' }));
    const htmlRes = await imagesRoute.POST(new NextRequest('http://localhost/api/images', { method: 'POST', body: htmlForm }));
    expect(htmlRes.status).toBe(400);

    const svgForm = new FormData();
    svgForm.set('counter_id', created.id);
    svgForm.set('file', new File(['<svg onload="alert(1)"/>'], 'xss.svg', { type: 'image/svg+xml' }));
    const svgRes = await imagesRoute.POST(new NextRequest('http://localhost/api/images', { method: 'POST', body: svgForm }));
    expect(svgRes.status).toBe(400);

    const pngForm = new FormData();
    pngForm.set('counter_id', created.id);
    pngForm.set('file', new File([new Uint8Array([137, 80, 78, 71])], 'ok.png', { type: 'image/png' }));
    const pngRes = await imagesRoute.POST(new NextRequest('http://localhost/api/images', { method: 'POST', body: pngForm }));
    expect(pngRes.status).toBe(201);
    const { url } = await pngRes.json() as { url: string };
    const r2Key = url.replace('/api/img/', '');

    const getRes = await imgRoute.GET(new NextRequest(`http://localhost${url}`), { params: Promise.resolve({ key: r2Key.split('/') }) });
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('content-type')).toBe('image/png');
    expect(getRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(getRes.headers.get('content-security-policy')).toContain("default-src 'none'");

    // Legacy unsafe R2 object must be neutralized on read.
    const legacyKey = `${created.id}/legacy-xss.html`;
    envState.r2.set(legacyKey, { body: new TextEncoder().encode('<script>alert(1)</script>').buffer, contentType: 'text/html' });
    sqlite.prepare('INSERT INTO images (id, counter_id, device_id, r2_key, content_type, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run('legacy-img-1', created.id, 'owner-a', legacyKey, 'text/html', '2026-12-15T00:00:00Z');
    const legacyRes = await imgRoute.GET(new NextRequest(`http://localhost/api/img/${legacyKey}`), { params: Promise.resolve({ key: legacyKey.split('/') }) });
    expect(legacyRes.status).toBe(200);
    expect(legacyRes.headers.get('content-type')).toBe('application/octet-stream');
    expect(legacyRes.headers.get('content-disposition')).toBe('attachment');
    expect(legacyRes.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('returns rounds_done in ChantLedger.listCounters so chant progress reflects the current round', async () => {
    const practices = new PracticeModule({ db: envState.db });
    const created = await practices.create('owner-a', {
      name: '南无阿弥陀佛',
      prompts: [],
      target: 100,
      targetKind: 'count',
      targetSeconds: 0,
      idleSeconds: 20,
      minSeconds: 50,
    });
    const ledger = new ChantLedger({ db: envState.db });
    await ledger.recordTaps('owner-a', created.id, {
      event_id: 'r1',
      delta: 100,
      seconds: 200,
      date: '2026-12-15',
    });
    await practices.restart('owner-a', created.id);

    const counters = await ledger.listCounters('owner-a');
    expect(counters).toHaveLength(1);
    expect(counters[0].rounds_done).toBe(1);
  });

  it('clears prior account local state when logging in as a different user, but keeps queue on same-user re-login', () => {
    const store = memoryStorage();
    store.setItem('muyu:username', 'alice');
    store.setItem('muyu:journey-cleared', '12');
    store.setItem('muyu:pending-chant-reports:c1', '[{"eventId":"e1"}]');
    store.setItem('muyu:theme', 'dark');

    // Same user re-authenticates after 401 expiry: preserve offline queue & watermarks.
    prepareAccountLocalStateForLogin('alice', store);
    expect(store.getItem('muyu:journey-cleared')).toBe('12');
    expect(store.getItem('muyu:pending-chant-reports:c1')).toBe('[{"eventId":"e1"}]');

    // Different user logs in without explicit logout: wipe account-scoped state, keep device theme.
    prepareAccountLocalStateForLogin('bob', store);
    expect(store.getItem('muyu:username')).toBe('bob');
    expect(store.getItem('muyu:journey-cleared')).toBeNull();
    expect(store.getItem('muyu:pending-chant-reports:c1')).toBeNull();
    expect(store.getItem('muyu:theme')).toBe('dark');
  });
});
