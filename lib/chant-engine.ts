import { attentionDelay } from '@/lib/attention';
import {
  reportDisplayAmount,
  sendChantReportHttp,
  type PendingChantReport,
  type ReportTransportResult,
} from '@/lib/chant-report';
import { PendingQueue } from '@/lib/storage';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
import { dateKey } from '@/lib/time';

export interface ChantClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): ReturnType<typeof setTimeout>;
  clearTimeout(id: ReturnType<typeof setTimeout>): void;
}

export interface ChantTransport {
  sendReport(report: PendingChantReport): Promise<ReportTransportResult>;
  onConfirmed?(report: PendingChantReport): Promise<void>;
}

export interface ChantConfig {
  counterId: string | null;
  isTime: boolean;
  idleSeconds: number;
  threshold: number;
  timeZone: string;
  attentionEnabled: boolean;
}

export interface ChantSnapshot {
  taps: number;
  paused: boolean;
  sessionSeconds: number;
  attentionActive: boolean;
  attentionSpot: number;
  syncError: string;
  pending: Readonly<Record<string, PendingChantReport>>;
}

export type ChantTapOutcome =
  | { kind: 'ignored' }
  | { kind: 'attention-chime'; shouldChime: boolean }
  | { kind: 'tap'; taps: number };

const RETRY_DELAY_MS = 1500;
const CHIME_COOLDOWN_MS = 350;
const ATTENTION_SPOT_COUNT = 8;
const MAX_TAP_BATCH_SECONDS = 86400;
const TIME_MODE_TAP_UNIT = 10;

const DEFAULT_CLOCK: ChantClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
};

export interface ChantEngineOptions {
  storage?: StorageLike;
  storageKey?: string;
  clock?: ChantClock;
  transport?: ChantTransport;
  random?: () => number;
}

/**
 * 念诵会话与持久上报深度引擎：
 * 统一封装计时/计数会话、超时清零、别走神莲花调度、乐观增量展示与幂等重试上报。
 * 外部依赖（存储、时钟、传输、随机源）均在 seam 处以 adapter 注入，便于全链路单测。
 */
export class ChantEngine {
  private readonly clock: ChantClock;
  private readonly transport: ChantTransport;
  private readonly random: () => number;
  private readonly queue: PendingQueue<PendingChantReport> | null;
  private readonly listeners = new Set<(snapshot: ChantSnapshot) => void>();

  private config: ChantConfig = {
    counterId: null,
    isTime: false,
    idleSeconds: 10,
    threshold: 100,
    timeZone: 'Asia/Shanghai',
    attentionEnabled: false,
  };

  private startAt: number | null = null;
  private lastTapAt: number | null = null;
  private taps = 0;
  private reported = 0;
  private reportedAt = 0;
  private tapsReported = 0;
  private paused = true;

  private attentionActive = false;
  private attentionPausedAt: number | null = null;
  private attentionSpot = 0;
  private nextAttentionAt: number | null = null;
  private lastChimeAt = 0;

  private pending: Record<string, PendingChantReport> = {};
  private syncError = '';
  private sending = false;
  private disposed = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private eventSeq = 0;

  constructor(options: ChantEngineOptions = {}) {
    this.clock = options.clock ?? DEFAULT_CLOCK;
    this.transport = options.transport ?? { sendReport: sendChantReportHttp };
    this.random = options.random ?? Math.random;

    let queue: PendingQueue<PendingChantReport> | null = null;
    if (options.storage) {
      try {
        queue = new PendingQueue<PendingChantReport>(options.storage, options.storageKey ?? 'muyu:pending-chant-reports');
        for (const item of queue.values()) {
          this.pending[item.eventId] = item;
        }
      } catch {
        this.syncError = '无法读取待同步记录，请检查浏览器存储设置';
      }
    }
    this.queue = queue;
  }

  subscribe(listener: (snapshot: ChantSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  getSnapshot(): ChantSnapshot {
    const effectiveNow = this.attentionActive && this.attentionPausedAt !== null
      ? this.attentionPausedAt
      : this.clock.now();
    const sessionSeconds = this.paused || this.startAt === null
      ? 0
      : Math.max(0, (effectiveNow - this.startAt) / 1000);
    return {
      taps: this.taps,
      paused: this.paused,
      sessionSeconds,
      attentionActive: this.attentionActive,
      attentionSpot: this.attentionSpot,
      syncError: this.syncError,
      pending: { ...this.pending },
    };
  }

  pendingFor(counterId: string | null | undefined): number {
    if (!counterId) return 0;
    let sum = 0;
    for (const report of Object.values(this.pending)) {
      if (report.counterId === counterId) sum += reportDisplayAmount(report);
    }
    return sum;
  }

  hasPending(): boolean {
    return (this.queue?.size ?? 0) > 0 || Object.keys(this.pending).length > 0;
  }

  configure(next: ChantConfig): void {
    const prev = this.config;
    const sessionChanged =
      prev.counterId !== next.counterId ||
      prev.isTime !== next.isTime ||
      prev.idleSeconds !== next.idleSeconds ||
      prev.threshold !== next.threshold;
    const attentionChanged = prev.attentionEnabled !== next.attentionEnabled;
    this.config = { ...next };

    if (sessionChanged) {
      this.resetSession();
    } else if (attentionChanged) {
      if (!next.attentionEnabled) {
        this.nextAttentionAt = null;
        if (this.attentionActive && this.attentionPausedAt !== null) {
          const pausedMs = Math.max(0, this.clock.now() - this.attentionPausedAt);
          if (this.startAt !== null) this.startAt += pausedMs;
          if (this.reportedAt > 0) this.reportedAt += pausedMs;
        }
        this.attentionActive = false;
        this.attentionPausedAt = null;
      } else if (!this.paused && !this.attentionActive) {
        this.scheduleNextAttention();
      }
      this.emit();
    }
  }

  tap(): ChantTapOutcome {
    if (!this.config.counterId) return { kind: 'ignored' };
    const now = this.clock.now();
    const gap = this.lastTapAt === null ? Infinity : now - this.lastTapAt;

    if (this.attentionActive) {
      if (gap > this.config.idleSeconds * 1000) {
        this.resetSession();
      } else {
        if (!this.paused && this.startAt !== null) {
          this.lastTapAt = now;
          this.armIdleTimer();
        }
        const shouldChime = now - this.lastChimeAt > CHIME_COOLDOWN_MS;
        if (shouldChime) this.lastChimeAt = now;
        return { kind: 'attention-chime', shouldChime };
      }
    }

    if (this.startAt === null || gap > this.config.idleSeconds * 1000) {
      this.startAt = now;
      this.lastTapAt = now;
      this.taps = 0;
      this.reported = 0;
      this.reportedAt = now;
      this.tapsReported = 0;
      this.paused = false;
      this.scheduleNextAttention();
    } else {
      this.lastTapAt = now;
    }

    this.taps += 1;
    this.armIdleTimer();
    this.evaluateBatches(now);
    this.emit();
    return { kind: 'tap', taps: this.taps };
  }

  tick(): void {
    if (this.paused || this.startAt === null) return;
    const now = this.clock.now();

    if (this.lastTapAt !== null && now - this.lastTapAt > this.config.idleSeconds * 1000) {
      this.resetSession();
      return;
    }

    if (this.config.attentionEnabled && !this.attentionActive) {
      if (this.nextAttentionAt === null) {
        this.scheduleNextAttention();
      } else if (now >= this.nextAttentionAt) {
        this.nextAttentionAt = null;
        this.attentionSpot = Math.floor(this.random() * ATTENTION_SPOT_COUNT);
        this.attentionActive = true;
        this.attentionPausedAt = now;
      }
    }

    if (this.config.isTime && !this.attentionActive) {
      this.evaluateBatches(now);
    }

    this.emit();
  }

  dismissAttention(): void {
    const now = this.clock.now();
    if (this.attentionPausedAt !== null) {
      const pausedMs = Math.max(0, now - this.attentionPausedAt);
      if (this.startAt !== null) this.startAt += pausedMs;
      if (this.reportedAt > 0) this.reportedAt += pausedMs;
      this.attentionPausedAt = null;
    }
    this.attentionActive = false;
    if (!this.paused && this.startAt !== null) {
      this.lastTapAt = now;
      this.armIdleTimer();
    }
    this.scheduleNextAttention();
    this.emit();
  }

  discard(): void {
    this.resetSession();
  }

  async flush(): Promise<void> {
    if (this.sending || this.disposed) return;
    if (this.retryTimer !== null) {
      this.clock.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.sending = true;
    try {
      while (!this.disposed) {
        const nextReport = this.nextQueuedReport();
        if (!nextReport) break;
        const result = await this.transport.sendReport(nextReport);
        if (this.disposed) return;

        if (result === 'ok') {
          this.queue?.remove(nextReport.eventId);
          this.syncError = '';
          if (this.transport.onConfirmed) {
            try {
              await this.transport.onConfirmed(nextReport);
            } catch {
              // 刷新服务端数值失败不阻塞队列推进
            }
          }
          this.dropPending(nextReport.eventId);
          continue;
        }

        if (result === 'auth') {
          this.syncError = '登录已过期，重新登录后将自动同步';
          this.emit();
          return;
        }

        if (result === 'rejected') {
          this.queue?.remove(nextReport.eventId);
          this.dropPending(nextReport.eventId);
          this.syncError = '部分记录因无效被丢弃';
          this.emit();
          continue;
        }

        this.syncError = '部分念诵尚未同步，正在重试…';
        this.emit();
        this.retryTimer = this.clock.setTimeout(() => {
          this.retryTimer = null;
          void this.flush();
        }, RETRY_DELAY_MS);
        return;
      }
      if (!this.disposed && this.syncError.includes('正在重试')) {
        this.syncError = '';
        this.emit();
      }
    } finally {
      this.sending = false;
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.idleTimer !== null) {
      this.clock.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.retryTimer !== null) {
      this.clock.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.listeners.clear();
  }

  private emit(): void {
    if (this.disposed) return;
    const snap = this.getSnapshot();
    for (const listener of this.listeners) listener(snap);
  }

  private resetSession(): void {
    if (this.idleTimer !== null) {
      this.clock.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.startAt = null;
    this.lastTapAt = null;
    this.taps = 0;
    this.reported = 0;
    this.reportedAt = 0;
    this.tapsReported = 0;
    this.paused = true;
    this.attentionActive = false;
    this.attentionPausedAt = null;
    this.nextAttentionAt = null;
    this.emit();
  }

  private armIdleTimer(): void {
    if (this.idleTimer !== null) this.clock.clearTimeout(this.idleTimer);
    this.idleTimer = this.clock.setTimeout(() => {
      this.idleTimer = null;
      this.resetSession();
    }, this.config.idleSeconds * 1000);
  }

  private scheduleNextAttention(): void {
    if (!this.config.attentionEnabled) {
      this.nextAttentionAt = null;
      return;
    }
    const delay = attentionDelay(this.config.attentionEnabled, this.random);
    this.nextAttentionAt = delay === null ? null : this.clock.now() + delay;
  }

  private evaluateBatches(now: number): void {
    const { counterId, isTime, threshold } = this.config;
    if (!counterId || threshold <= 0) return;

    if (!isTime) {
      const whole = Math.floor(this.taps / threshold);
      if (whole > this.reported) {
        const batch = (whole - this.reported) * threshold;
        const spent = Math.min(MAX_TAP_BATCH_SECONDS, Math.max(1, Math.round((now - this.reportedAt) / 1000)));
        this.reported = whole;
        this.reportedAt = now;
        this.enqueue(counterId, 'taps', batch, spent, undefined, now);
      }
      return;
    }

    if (this.startAt === null) return;
    const elapsedSeconds = (now - this.startAt) / 1000;
    if (elapsedSeconds >= threshold) {
      const whole = Math.floor(elapsedSeconds / 60);
      if (whole > this.reported) {
        const batch = whole - this.reported;
        const rawTaps = this.taps - this.tapsReported;
        const batchTaps = Math.floor(rawTaps / TIME_MODE_TAP_UNIT) * TIME_MODE_TAP_UNIT;
        this.reported = whole;
        this.tapsReported += batchTaps;
        this.enqueue(counterId, 'minutes', batch, undefined, batchTaps, now);
      }
    }
  }

  private enqueue(
    counterId: string,
    path: 'minutes' | 'taps',
    amount: number,
    seconds: number | undefined,
    taps: number | undefined,
    now: number,
  ): void {
    if (amount <= 0) return;
    this.eventSeq += 1;
    const reportId = `${path}-${counterId}-${now}-${amount}-${this.eventSeq}`;
    const report: PendingChantReport = {
      eventId: reportId,
      counterId,
      path,
      amount,
      seconds,
      taps,
      date: dateKey(new Date(now), this.config.timeZone),
    };
    this.pending[reportId] = report;
    try {
      this.queue?.add(report);
    } catch {
      this.syncError = '无法保存待同步记录，请检查浏览器存储设置';
    }
    void this.flush();
  }

  private nextQueuedReport(): PendingChantReport | undefined {
    if (this.queue) {
      const items = this.queue.values();
      if (items.length > 0) return items[0];
    }
    const pendingList = Object.values(this.pending);
    return pendingList[0];
  }

  private dropPending(eventId: string): void {
    if (!(eventId in this.pending)) return;
    delete this.pending[eventId];
    this.emit();
  }
}
