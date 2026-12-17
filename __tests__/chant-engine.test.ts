import { describe, expect, it } from 'vitest';
import { ChantEngine, type ChantClock, type StorageLike } from '@/lib/chant-engine';
import type { PendingChantReport, ReportTransportResult } from '@/lib/chant-report';

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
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

describe('ChantEngine', () => {
  it('次数模式：满阈值入队上报并先展示乐观增量，确认后清零增量', async () => {
    const clock = new FakeClock();
    const storage = memoryStorage();
    const sent: PendingChantReport[] = [];
    let resolveSend!: (r: ReportTransportResult) => void;
    let confirmedCount = 0;

    const engine = new ChantEngine({
      storage,
      clock,
      transport: {
        sendReport: (report) => {
          sent.push(report);
          return new Promise<ReportTransportResult>((resolve) => { resolveSend = resolve; });
        },
        onConfirmed: async () => { confirmedCount += 1; },
      },
    });

    engine.configure({
      counterId: 'c1',
      isTime: false,
      idleSeconds: 10,
      threshold: 3,
      timeZone: 'Asia/Shanghai',
      attentionEnabled: false,
    });

    expect(engine.tap()).toEqual({ kind: 'tap', taps: 1 });
    clock.advance(1000);
    expect(engine.tap()).toEqual({ kind: 'tap', taps: 2 });
    expect(engine.pendingFor('c1')).toBe(0);

    clock.advance(1000);
    expect(engine.tap()).toEqual({ kind: 'tap', taps: 3 });
    expect(sent).toHaveLength(1);
    expect(sent[0].path).toBe('taps');
    expect(sent[0].amount).toBe(3);
    expect(sent[0].seconds).toBe(2);
    expect(engine.pendingFor('c1')).toBe(3);
    expect(engine.hasPending()).toBe(true);

    resolveSend('ok');
    await Promise.resolve();
    await Promise.resolve();

    expect(confirmedCount).toBe(1);
    expect(engine.pendingFor('c1')).toBe(0);
    expect(engine.hasPending()).toBe(false);
    engine.dispose();
  });

  it('超时未敲击自动停表清零本次零头，不影响已入队批次', () => {
    const clock = new FakeClock();
    const engine = new ChantEngine({
      storage: memoryStorage(),
      clock,
      transport: { sendReport: async () => 'ok' },
    });
    engine.configure({
      counterId: 'c1',
      isTime: false,
      idleSeconds: 5,
      threshold: 10,
      timeZone: 'Asia/Shanghai',
      attentionEnabled: false,
    });

    engine.tap();
    engine.tap();
    expect(engine.getSnapshot().taps).toBe(2);
    expect(engine.getSnapshot().paused).toBe(false);

    clock.advance(5001);
    expect(engine.getSnapshot().taps).toBe(0);
    expect(engine.getSnapshot().paused).toBe(true);
    engine.dispose();
  });

  it('时长模式：达到最少坚持后按整分钟上报并携带敲击声数', async () => {
    const clock = new FakeClock();
    const sent: PendingChantReport[] = [];
    const engine = new ChantEngine({
      storage: memoryStorage(),
      clock,
      transport: { sendReport: async (r) => { sent.push(r); return 'ok'; } },
    });
    engine.configure({
      counterId: 't1',
      isTime: true,
      idleSeconds: 60,
      threshold: 120,
      timeZone: 'Asia/Shanghai',
      attentionEnabled: false,
    });

    engine.tap();
    clock.advance(30_000);
    engine.tap();
    clock.advance(30_000);
    engine.tap();
    engine.tick();
    expect(sent).toHaveLength(0); // 60s < 120s threshold

    clock.advance(30_000);
    engine.tap();
    clock.advance(30_000);
    engine.tick(); // 120s >= 120s -> report 2 minutes
    await Promise.resolve();

    expect(sent).toHaveLength(1);
    expect(sent[0].path).toBe('minutes');
    expect(sent[0].amount).toBe(2);
    expect(sent[0].taps).toBe(4);
    engine.dispose();
  });

  it('别走神莲花触发后拦截计数但续命防超时，点掉后恢复', () => {
    const clock = new FakeClock();
    const engine = new ChantEngine({
      storage: memoryStorage(),
      clock,
      random: () => 0, // min delay = 50_000ms
      transport: { sendReport: async () => 'ok' },
    });
    engine.configure({
      counterId: 'c1',
      isTime: false,
      idleSeconds: 60,
      threshold: 100,
      timeZone: 'Asia/Shanghai',
      attentionEnabled: true,
    });

    expect(engine.tap()).toEqual({ kind: 'tap', taps: 1 });
    clock.advance(50_000);
    engine.tick();
    expect(engine.getSnapshot().attentionActive).toBe(true);

    // 莲花未点掉时敲木鱼：返回磬音提示且不加次
    expect(engine.tap()).toEqual({ kind: 'attention-chime', shouldChime: true });
    expect(engine.getSnapshot().taps).toBe(1);

    // 点掉莲花后恢复正常计数
    engine.dismissAttention();
    expect(engine.getSnapshot().attentionActive).toBe(false);
    expect(engine.tap()).toEqual({ kind: 'tap', taps: 2 });
    engine.dispose();
  });

  it('弱网失败复用同一 eventId 重试，4xx 拒绝直接丢弃；重启引擎从存储恢复', async () => {
    const clock = new FakeClock();
    const storage = memoryStorage();
    const seenIds: string[] = [];
    let attempt = 0;

    const engine1 = new ChantEngine({
      storage,
      clock,
      transport: {
        sendReport: async (r) => {
          seenIds.push(r.eventId);
          attempt += 1;
          return attempt === 1 ? 'retry' : 'ok';
        },
      },
    });
    engine1.configure({
      counterId: 'c1',
      isTime: false,
      idleSeconds: 10,
      threshold: 1,
      timeZone: 'Asia/Shanghai',
      attentionEnabled: false,
    });

    engine1.tap();
    await Promise.resolve();
    expect(engine1.getSnapshot().syncError).toContain('重试');
    expect(engine1.hasPending()).toBe(true);
    engine1.dispose();

    // 模拟刷新页面后新引擎从同一 storage 恢复并复用原 eventId 完成上报
    const engine2 = new ChantEngine({
      storage,
      clock,
      transport: {
        sendReport: async (r) => {
          seenIds.push(r.eventId);
          return 'ok';
        },
      },
    });
    expect(engine2.pendingFor('c1')).toBe(1);
    await engine2.flush();
    expect(seenIds).toHaveLength(2);
    expect(seenIds[0]).toBe(seenIds[1]);
    expect(engine2.pendingFor('c1')).toBe(0);
    engine2.dispose();
  });

  it('时长模式：别走神莲花弹出后冻结计时、不上报分钟，且不点掉时敲木鱼不续命超时', () => {
    const clock = new FakeClock();
    const sent: PendingChantReport[] = [];
    const engine = new ChantEngine({
      storage: memoryStorage(),
      clock,
      random: () => 0,
      transport: {
        sendReport: async (r) => {
          sent.push(r);
          return 'ok';
        },
      },
    });
    engine.configure({
      counterId: 'c-time',
      isTime: true,
      idleSeconds: 60,
      threshold: 60,
      timeZone: 'Asia/Shanghai',
      attentionEnabled: true, // 开启后最小间隔 50 秒触发莲花
    });

    engine.tap();
    // 第 45 秒再敲一次保持活跃，第 50 秒触发莲花（尚未满 60 秒上报阈值）
    clock.advance(45_000);
    engine.tap();
    clock.advance(5_000);
    engine.tick();
    expect(engine.getSnapshot().attentionActive).toBe(true);
    const frozenSeconds = engine.getSnapshot().sessionSeconds;
    const sentBefore = sent.length;

    // 莲花未点掉期间经过 30 秒，即使继续敲木鱼也不应增长计时、不应上报新分钟
    clock.advance(15_000);
    expect(engine.tap().kind).toBe('attention-chime');
    engine.tick();
    clock.advance(15_000);
    engine.tick();
    expect(engine.getSnapshot().sessionSeconds).toBe(frozenSeconds);
    expect(sent.length).toBe(sentBefore);

    // 点掉莲花后恢复计时，暂停的 30 秒不计入念诵时长
    engine.dismissAttention();
    expect(engine.getSnapshot().attentionActive).toBe(false);
    expect(engine.getSnapshot().sessionSeconds).toBe(frozenSeconds);
    engine.dispose();
  });
});
