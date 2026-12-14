import { ulid } from 'ulid';
import type { D1Database } from './db';
import { hashSeed } from './journey';
import { dateKey } from './time';
import type { Counter } from './types';

export interface CounterTotals {
  total: number;
  today: number;
  today_date: string;
}

export interface JourneyStats {
  /** 历史总秒数。 */
  seconds: number;
  /** 本周（自然周，周一起）秒数。 */
  week: number;
  today: number;
  month: number;
  /** 账号唯一种子（接口下发，用于随机宝藏关）。 */
  seed?: number;
}

export interface RecordTapsInput {
  event_id: string;
  delta: number;
  seconds?: number;
  date: string;
}

export interface RecordMinutesInput {
  event_id: string;
  minutes: number;
  taps?: number;
  date: string;
}

export interface RecordResult extends CounterTotals {
  event_id: string;
  applied: boolean;
}

export class ChantLedgerError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ChantLedgerError';
  }
}

export interface ChantLedgerDeps {
  db: D1Database;
  now?: () => number;
}

const SELECT_COUNTER =
  'SELECT id, device_id, name, caption, total, today, today_date, sound_enabled, created_at, updated_at FROM counters';

const SEVEN_DAYS_MS = 7 * 24 * 3600 * 1000;

type JourneyRow = {
  seconds: number;
  week_start: string;
  week_seconds: number;
  today_date: string;
  today_seconds: number;
  month: string;
  month_seconds: number;
};

/**
 * 服务端念诵账本深度模块：
 * 统一封装计数上报、时长上报、7 天防重清理、计数器查询/创建与西游总账读取。
 * 路由层只做鉴权与参数校验，不再直接拼接 tap_marks / counters / journey_totals SQL。
 */
export class ChantLedger {
  private readonly db: D1Database;
  private readonly now: () => number;

  constructor(deps: ChantLedgerDeps) {
    this.db = deps.db;
    this.now = deps.now ?? (() => Date.now());
  }

  async recordTaps(owner: string, counterId: string, input: RecordTapsInput): Promise<RecordResult> {
    const practice = await this.db
      .prepare('SELECT target_kind, idle_seconds FROM practices WHERE id = ? AND owner_id = ?')
      .bind(counterId, owner)
      .first<{ target_kind: string; idle_seconds: number }>();
    const exists = await this.db
      .prepare('SELECT id, last_tap_at FROM counters WHERE id = ?')
      .bind(counterId)
      .first<{ id: string; last_tap_at: string | null }>();
    if (!exists || !practice) throw new ChantLedgerError('计数器不存在', 404);

    // 时长模式：只计入上一次敲击之后、且不超过超时时长的这段时间；超时部分不计。
    let delta = input.delta;
    if (practice.target_kind === 'time') {
      const idle = Math.min(60, Math.max(1, practice.idle_seconds || 10));
      const gap = exists.last_tap_at ? (this.now() - Date.parse(exists.last_tap_at)) / 1000 : 0;
      delta = Math.max(0, Math.min(idle, Math.round(gap)));
    }

    // 次数模式：counter 加声数，西游总账加客户端测得的真实秒数（未传时按 1 声 2 秒兜底）。
    const seconds = practice.target_kind === 'time' ? delta : (input.seconds ?? input.delta * 2);
    return this.insertTapMarkAndReadTotals(owner, counterId, input.event_id, delta, seconds, input.date);
  }

  async recordMinutes(owner: string, counterId: string, input: RecordMinutesInput): Promise<RecordResult> {
    const practice = await this.db
      .prepare('SELECT target_kind FROM practices WHERE id = ? AND owner_id = ?')
      .bind(counterId, owner)
      .first<{ target_kind: string }>();
    if (!practice || practice.target_kind !== 'time') throw new ChantLedgerError('不是时长模式', 400);

    const seconds = input.minutes * 60;
    return this.insertTapMarkAndReadTotals(owner, counterId, input.event_id, input.taps ?? 0, seconds, input.date);
  }

  async listCounters(owner: string): Promise<Counter[]> {
    const base =
      'SELECT c.id, c.device_id, c.name, c.caption, c.total, c.today, c.today_date, c.sound_enabled, c.created_at, c.updated_at, p.name AS title, p.prompts AS prompts, p.target AS target';
    const where =
      ' FROM counters c LEFT JOIN practices p ON p.id = c.id WHERE c.id IN (SELECT id FROM practices WHERE owner_id = ?) ORDER BY c.created_at ASC, c.id ASC';
    let res;
    try {
      res = await this.db
        .prepare(`${base}, p.target_kind AS target_kind, p.target_seconds AS target_seconds, p.idle_seconds AS idle_seconds, p.min_seconds AS min_seconds${where}`)
        .bind(owner)
        .all<Counter>();
    } catch {
      // 兼容尚未执行 0008 迁移的库（老测试库只跑到 0004/0007）。
      res = await this.db.prepare(`${base}${where}`).bind(owner).all<Counter>();
    }
    return res.results ?? [];
  }

  async createCounter(owner: string, input: { name: string; caption?: string }): Promise<Counter | null> {
    const id = ulid();
    const nowIso = new Date(this.now()).toISOString();
    await this.db
      .prepare(
        "INSERT INTO counters (id, device_id, name, caption, total, today, today_date, sound_enabled, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 0, '', 1, ?, ?)",
      )
      .bind(id, owner, input.name, input.caption ?? '', nowIso, nowIso)
      .run();
    return this.db.prepare(`${SELECT_COUNTER} WHERE id = ?`).bind(id).first<Counter>();
  }

  async getJourneyStats(owner: string, timeZone = 'Asia/Shanghai'): Promise<JourneyStats> {
    const empty: JourneyStats = { seconds: 0, week: 0, today: 0, month: 0 };
    const row = await this.db
      .prepare(
        'SELECT seconds, week_start, week_seconds, today_date, today_seconds, month, month_seconds FROM journey_totals WHERE owner_id = ?',
      )
      .bind(owner)
      .first<JourneyRow>();
    if (!row) return empty;
    const nowDate = new Date(this.now());
    const day = dateKey(nowDate, timeZone);
    const [year, month, date] = day.split('-').map(Number);
    const utcDay = new Date(Date.UTC(year, month - 1, date));
    utcDay.setUTCDate(utcDay.getUTCDate() - ((utcDay.getUTCDay() + 6) % 7));
    const weekStart = utcDay.toISOString().slice(0, 10);
    return {
      seconds: Math.max(0, row.seconds),
      week: row.week_start === weekStart ? Math.max(0, row.week_seconds) : 0,
      today: row.today_date === day ? Math.max(0, row.today_seconds) : 0,
      month: row.month === day.slice(0, 7) ? Math.max(0, row.month_seconds) : 0,
    };
  }

  async getJourneySummary(owner: string, timeZone = 'Asia/Shanghai'): Promise<JourneyStats & { seed: number }> {
    const stats = await this.getJourneyStats(owner, timeZone);
    return { ...stats, seed: hashSeed(owner) };
  }

  private async insertTapMarkAndReadTotals(
    owner: string,
    counterId: string,
    eventId: string,
    delta: number,
    seconds: number,
    date: string,
  ): Promise<RecordResult> {
    const nowMs = this.now();
    const inserted = await this.db
      .prepare(
        'INSERT OR IGNORE INTO tap_marks (counter_id, owner_id, event_id, delta, seconds, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(counterId, owner, eventId, delta, seconds, date, new Date(nowMs).toISOString())
      .run();
    if (!inserted.success) throw new ChantLedgerError('上报失败', 500);

    // 防重记录只留 7 天，库不会随敲击无限变大。
    await this.db
      .prepare('DELETE FROM tap_marks WHERE owner_id = ? AND created_at < ?')
      .bind(owner, new Date(nowMs - SEVEN_DAYS_MS).toISOString())
      .run();

    const applied = Number(inserted.meta?.changes ?? 0) > 0;
    const current = await this.db
      .prepare('SELECT total, today, today_date FROM counters WHERE id = ?')
      .bind(counterId)
      .first<CounterTotals>();
    return {
      total: current?.total ?? 0,
      today: current?.today ?? 0,
      today_date: current?.today_date ?? '',
      event_id: eventId,
      applied,
    };
  }
}

export function createChantLedger(deps: ChantLedgerDeps): ChantLedger {
  return new ChantLedger(deps);
}
