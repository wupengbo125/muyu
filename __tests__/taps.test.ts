import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readSchemaSql, sqliteD1 } from '@/lib/local';
import { ChantLedgerError, createChantLedger } from '@/lib/chant-ledger';
import { createPracticeModule } from '@/lib/practice-module';

describe('ChantLedger · 真实 SQLite 触发器下的幂等记账、跨日归零与西游总账', () => {
  let sqlite: any;
  let nowMs: number;

  beforeEach(() => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(readSchemaSql());
    nowMs = Date.parse('2026-04-15T10:00:00+08:00');
  });

  afterEach(() => {
    sqlite.close();
  });

  it('次数模式：同日累加、event_id 幂等防重、跨日今日归零，且同步累加西游总账', async () => {
    const db = sqliteD1(sqlite);
    const practices = createPracticeModule({ db });
    const ledger = createChantLedger({ db, now: () => nowMs });

    const p = await practices.create('owner-1', {
      name: '阿弥陀佛',
      description: '',
      prompts: [],
      target: 1000,
      targetKind: 'count',
    });

    const first = await ledger.recordTaps('owner-1', p.id, {
      event_id: 'EVT-1',
      delta: 10,
      seconds: 25,
      date: '2026-04-15',
    });
    expect(first).toEqual({ total: 10, today: 10, today_date: '2026-04-15', event_id: 'EVT-1', applied: true });

    // 同 event_id 重发：幂等忽略，不重复累加
    const dup = await ledger.recordTaps('owner-1', p.id, {
      event_id: 'EVT-1',
      delta: 10,
      seconds: 25,
      date: '2026-04-15',
    });
    expect(dup).toEqual({ total: 10, today: 10, today_date: '2026-04-15', event_id: 'EVT-1', applied: false });

    // 跨日上报：total 续加，today 重置为新的一天
    const nextDay = await ledger.recordTaps('owner-1', p.id, {
      event_id: 'EVT-2',
      delta: 5,
      seconds: 15,
      date: '2026-04-16',
    });
    expect(nextDay).toEqual({ total: 15, today: 5, today_date: '2026-04-16', event_id: 'EVT-2', applied: true });

    // 西游总账累计真实秒数（25 + 15 = 40）
    nowMs = Date.parse('2026-04-16T10:00:00+08:00');
    const stats = await ledger.getJourneyStats('owner-1');
    expect(stats.seconds).toBe(40);
    expect(stats.today).toBe(15);
  });

  it('时长模式：按整分钟上报（含声数）、拒绝非时长模式，且 7 天前的防重记录会被自动清理', async () => {
    const db = sqliteD1(sqlite);
    const practices = createPracticeModule({ db });
    const ledger = createChantLedger({ db, now: () => nowMs });

    const countPractice = await practices.create('owner-1', {
      name: '计数发愿',
      description: '',
      prompts: [],
      target: 100,
      targetKind: 'count',
    });
    await expect(
      ledger.recordMinutes('owner-1', countPractice.id, { event_id: 'BAD-1', minutes: 1, date: '2026-04-15' }),
    ).rejects.toThrow(ChantLedgerError);

    const timePractice = await practices.create('owner-1', {
      name: '静坐念佛',
      description: '',
      prompts: [],
      target: 100,
      targetKind: 'time',
      targetSeconds: 3600,
    });

    const m1 = await ledger.recordMinutes('owner-1', timePractice.id, {
      event_id: 'MIN-1',
      minutes: 2,
      taps: 30,
      date: '2026-04-15',
    });
    expect(m1).toEqual({ total: 120, today: 120, today_date: '2026-04-15', event_id: 'MIN-1', applied: true });

    // 同 event_id 重发不重复累加
    const m1Dup = await ledger.recordMinutes('owner-1', timePractice.id, {
      event_id: 'MIN-1',
      minutes: 2,
      taps: 30,
      date: '2026-04-15',
    });
    expect(m1Dup.applied).toBe(false);
    expect(m1Dup.total).toBe(120);

    // 8 天后再上报新事件，旧的 MIN-1 记录应从 tap_marks 被自动清理
    nowMs += 8 * 24 * 3600 * 1000;
    await ledger.recordMinutes('owner-1', timePractice.id, {
      event_id: 'MIN-2',
      minutes: 1,
      taps: 10,
      date: '2026-04-23',
    });
    const remaining = await db.prepare('SELECT event_id FROM tap_marks WHERE owner_id = ?').bind('owner-1').all<{ event_id: string }>();
    expect((remaining.results ?? []).map((r) => r.event_id)).toEqual(['MIN-2']);
  });

  it('北京时间凌晨 00:00-07:59（UTC 跨日窗口）本周统计不归零，且迟到跨天补报不清空今日计数', async () => {
    const db = sqliteD1(sqlite);
    const practices = createPracticeModule({ db });
    // 北京时间 2026-04-15 01:30+08:00（UTC 为 2026-04-14 17:30Z）
    nowMs = Date.parse('2026-04-15T01:30:00+08:00');
    const ledger = createChantLedger({ db, now: () => nowMs });

    const p = await practices.create('owner-tz', {
      name: '早课',
      description: '',
      prompts: [],
      target: 1000,
      targetKind: 'count',
    });

    // 今天（2026-04-15）先上报 20 声 / 60 秒
    await ledger.recordTaps('owner-tz', p.id, {
      event_id: 'TODAY-1',
      delta: 20,
      seconds: 60,
      date: '2026-04-15',
    });

    // 凌晨 01:30 查西游总账：week 必须包含今天的 60 秒，不能因 UTC 跨日归零
    const stats = await ledger.getJourneyStats('owner-tz', 'Asia/Shanghai');
    expect(stats.week).toBe(60);
    expect(stats.today).toBe(60);

    // 随后离线设备把昨天（2026-04-14）的 15 声 / 40 秒补报上来：total 累加到 35，但 today 仍保持 20
    const late = await ledger.recordTaps('owner-tz', p.id, {
      event_id: 'LATE-YESTERDAY',
      delta: 15,
      seconds: 40,
      date: '2026-04-14',
    });
    expect(late).toEqual({
      total: 35,
      today: 20,
      today_date: '2026-04-15',
      event_id: 'LATE-YESTERDAY',
      applied: true,
    });
  });
});
