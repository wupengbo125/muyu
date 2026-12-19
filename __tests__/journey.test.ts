import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { readSchemaSql, sqliteD1 } from '@/lib/local';
import {
  JOURNEY_HOURS,
  JOURNEY_LEVELS,
  JOURNEY_TARGETS,
  hashSeed,
  hm,
  journeyState,
  levelAtTotalCleared,
} from '@/lib/journey';
import { journeyStats } from '@/lib/journey-stats';
import { dateKey } from '@/lib/time';

describe('journey levels', () => {
  it('has 40 levels totalling 365 hours with monotonic targets', () => {
    expect(JOURNEY_LEVELS).toHaveLength(40);
    expect(JOURNEY_HOURS).toBe(365);
    expect(JOURNEY_TARGETS[39]).toBe(365 * 3600);
    for (let i = 1; i < JOURNEY_TARGETS.length; i += 1) expect(JOURNEY_TARGETS[i]).toBeGreaterThan(JOURNEY_TARGETS[i - 1]);
    expect(JOURNEY_LEVELS[0]).toMatchObject({ id: 1, name: '五行山收悟空', hours: 7, image: '/journey/01.jpg' });
    expect(JOURNEY_LEVELS[39]).toMatchObject({ id: 40, hours: 13, image: '/journey/40.jpg' });
  });

  it('clears a level exactly on target and starts zero progress', () => {
    expect(journeyState(0)).toMatchObject({ totalCleared: 0, currentDone: 0, currentTarget: 7 * 3600, nextAt: 7 * 3600, completed: false });
    expect(journeyState(7 * 3600 - 1).totalCleared).toBe(0);
    const exact = journeyState(7 * 3600);
    expect(exact.totalCleared).toBe(1);
    expect(exact.current?.id).toBe(2);
    expect(exact.currentDone).toBe(0);
    expect(exact.currentTarget).toBe(13 * 3600);
  });

  it('crosses several levels at once and loops into next rounds automatically', () => {
    const jumped = journeyState(20 * 3600);
    expect(jumped).toMatchObject({ totalCleared: 2, round: 1, roundCleared: 2, currentDone: 0, completed: false });

    const done = journeyState(365 * 3600);
    expect(done).toMatchObject({
      roundsCompleted: 1,
      round: 2,
      roundCleared: 0,
      totalCleared: 40,
      current: JOURNEY_LEVELS[0],
      currentDone: 0,
      completed: true,
    });

    const roundTwo = journeyState(500 * 3600);
    expect(roundTwo.completed).toBe(true);
    expect(roundTwo.roundsCompleted).toBe(1);
    expect(roundTwo.round).toBe(2);
    expect(roundTwo.totalCleared).toBeGreaterThan(40);

    expect(levelAtTotalCleared(40)).toMatchObject({ round: 1, level: JOURNEY_LEVELS[39] });
    expect(levelAtTotalCleared(41)).toMatchObject({ round: 2, level: JOURNEY_LEVELS[0] });
    expect(hashSeed('owner')).toBe(hashSeed('owner'));
    expect(hashSeed('guest-a')).not.toBe(hashSeed('guest-b'));
  });

  it('formats durations', () => {
    expect(hm(0)).toBe('0 分');
    expect(hm(59)).toBe('0 分');
    expect(hm(90)).toBe('1 分');
    expect(hm(3600)).toBe('1 小时');
    expect(hm(3600 * 8 + 60 * 30)).toBe('8 小时 30 分');
  });
});

describe('journey stats', () => {
  it('keeps one row per person: history plus natural week, independent from practices', async () => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec(readSchemaSql());
    const db = sqliteD1(sqlite);
    sqlite.prepare("INSERT INTO practices (id, owner_id, name, prompts, target, target_kind, target_seconds, idle_seconds, min_seconds, round_done, visibility, revision, publication_epoch, created_at, updated_at) VALUES ('count', 'owner', 'p', '[]', 1, 'count', 0, 10, 100, 0, 'private', 1, 0, '2026-01-01', '2026-01-01')").run();
    const mark = (event: string, delta: number, seconds: number, date: string) =>
      sqlite.prepare("INSERT INTO tap_marks (counter_id, owner_id, event_id, delta, seconds, date, created_at) VALUES ('count','owner',?,?,?,?,?)").run(event, delta, seconds, date, date);
    const key = (d: Date) => dateKey(d, 'Asia/Shanghai');
    const now = new Date();
    const day = key(now);
    const monday = new Date(now);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const lastWeek = new Date(monday);
    lastWeek.setDate(lastWeek.getDate() - 3);
    mark('e1', 30, 60, day); // 今天，本周
    mark('e2', 120, 120, key(lastWeek)); // 上周，迟到的旧上报
    mark('e3', 300, 300, '2026-10-30');
    const stats = await journeyStats(db, 'owner');
    // 上周与上月的旧上报只进历史，不进本周 / 今日 / 本月。
    const monthKey = day.slice(0, 7);
    const inMonth = 60 + (key(lastWeek).startsWith(monthKey) ? 120 : 0) + ('2026-10'.concat() === monthKey ? 300 : 0);
    expect(stats).toEqual({ seconds: 480, week: 60, today: 60, month: inMonth });
    // 删除发愿不影响西游总账；总账始终只有一行。
    sqlite.prepare("DELETE FROM practices WHERE id = 'count'").run();
    expect(await journeyStats(db, 'owner')).toMatchObject({ seconds: 480, today: 60 });
    expect((sqlite.prepare('SELECT COUNT(*) AS n FROM journey_totals').get() as { n: number }).n).toBe(1);
  });
});

