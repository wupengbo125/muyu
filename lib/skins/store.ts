import { storageNamespace } from '../brand';
import { journeyState } from '../journey';
import type { JourneyStats } from '../journey-stats';
import {
  parseSkinIds,
  type ActiveSkinEvent,
  type ActiveSkinEventsPayload,
} from '../skin-events';
import { DEFAULT_FISH_SKIN, FISH_SKINS, type FishSkinId } from './catalog';
import type { FishSkin } from './types';
import {
  getFishSkin,
  getNewlyUnlockedFishSkins,
  getNextLockedFishSkin,
  getUnlockedFishSkins,
  isFishSkin,
  isSkinUnlocked,
  resolveFishSkin,
} from './unlock-rules';

export interface SkinStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface SkinEventsAdapter {
  fetchActive(): Promise<ActiveSkinEventsPayload | null>;
}

export interface PendingSkinUnlock {
  skin: FishSkin;
  cleared: number;
  seed: number;
}

export interface SkinStoreSnapshot {
  journeyStats: JourneyStats | null;
  cleared: number;
  seed: number;
  skinEvents: ActiveSkinEventsPayload;
  eventFreeSet: ReadonlySet<string>;
  activeSkinId: FishSkinId;
  activeSkin: FishSkin;
  unlockedSkins: FishSkin[];
  nextLocked: ReturnType<typeof getNextLockedFishSkin>;
  pendingUnlock: PendingSkinUnlock | null;
}

export const SKIN_STORE_KEYS = {
  activeSkin: `${storageNamespace}:fish-skin`,
  unlockSeen: `${storageNamespace}:fish-skin-unlock-seen`,
  eventsCache: `${storageNamespace}:active-skin-events`,
} as const;

const EMPTY_EVENTS: ActiveSkinEventsPayload = { events: [], freeSkinIds: [] };

export const browserSkinEventsAdapter: SkinEventsAdapter = {
  async fetchActive(): Promise<ActiveSkinEventsPayload | null> {
    try {
      const res = await fetch('/api/skin-events', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) return null;
      const data = (await res.json()) as Partial<ActiveSkinEventsPayload>;
      const events: ActiveSkinEvent[] = Array.isArray(data.events)
        ? data.events.map((ev) => ({
            id: String(ev.id),
            title: String(ev.title),
            skinIds: parseSkinIds(ev.skinIds),
            startsAt: String(ev.startsAt),
            endsAt: String(ev.endsAt),
          }))
        : [];
      const freeSet = new Set<FishSkinId>();
      for (const ev of events) {
        for (const id of ev.skinIds) freeSet.add(id);
      }
      return { events, freeSkinIds: Array.from(freeSet) };
    } catch {
      return null;
    }
  },
};

export interface SkinStoreOptions {
  storage?: SkinStorageAdapter | null;
  eventsAdapter?: SkinEventsAdapter;
  initialJourney?: JourneyStats | null;
  now?: () => number;
  skins?: readonly FishSkin[];
}

/**
 * 皮肤状态、活动限免与解锁水位线的深度领域模块：
 * 统一持有当前皮肤选择、限免覆盖与唯一解锁水位线，通过 seam 注入存储与活动源 adapter，
 * 消除跨 module 读取西游原始存储键和全局 window 事件回环。
 */
export class SkinStore {
  private readonly storage: SkinStorageAdapter | null;
  private readonly eventsAdapter: SkinEventsAdapter;
  private readonly now: () => number;
  private readonly skins: readonly FishSkin[];
  private readonly listeners = new Set<(snapshot: SkinStoreSnapshot) => void>();

  private journeyStats: JourneyStats | null = null;
  private cleared = 0;
  private seed = 0;
  private skinEvents: ActiveSkinEventsPayload = EMPTY_EVENTS;
  private storedSkinId: FishSkinId = DEFAULT_FISH_SKIN;
  private pendingUnlock: PendingSkinUnlock | null = null;

  constructor(options: SkinStoreOptions = {}) {
    this.storage = options.storage ?? null;
    this.eventsAdapter = options.eventsAdapter ?? browserSkinEventsAdapter;
    this.now = options.now ?? (() => Date.now());
    this.skins = options.skins ?? FISH_SKINS;

    this.skinEvents = this.readCachedEvents();
    if (options.initialJourney && typeof options.initialJourney.seconds === 'number') {
      this.journeyStats = options.initialJourney;
      this.cleared = journeyState(options.initialJourney.seconds).totalCleared;
      this.seed = typeof options.initialJourney.seed === 'number' ? options.initialJourney.seed : 0;
    }
    this.storedSkinId = this.readStoredSkin();
  }

  subscribe(listener: (snapshot: SkinStoreSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  getSnapshot(): SkinStoreSnapshot {
    const eventFreeSet = new Set<string>(this.skinEvents.freeSkinIds);
    const activeSkinId = resolveFishSkin(this.storedSkinId, this.cleared, this.seed, eventFreeSet);
    return {
      journeyStats: this.journeyStats,
      cleared: this.cleared,
      seed: this.seed,
      skinEvents: this.skinEvents,
      eventFreeSet,
      activeSkinId,
      activeSkin: getFishSkin(activeSkinId),
      unlockedSkins: getUnlockedFishSkins(this.cleared, this.seed, this.skins, eventFreeSet),
      nextLocked: getNextLockedFishSkin(this.cleared, this.seed, this.skins),
      pendingUnlock: this.pendingUnlock,
    };
  }

  selectSkin(id: FishSkinId | string): boolean {
    if (!isFishSkin(id)) return false;
    const eventFreeSet = new Set<string>(this.skinEvents.freeSkinIds);
    if (!isSkinUnlocked(id, this.cleared, this.seed, this.skins, eventFreeSet)) return false;
    this.storedSkinId = id;
    this.writeStorage(SKIN_STORE_KEYS.activeSkin, id);
    this.emit();
    return true;
  }

  /**
   * 同步西游进度并推进解锁水位线：
   * - 首次无水位记录仅落盘当前水位，不补弹历史进度；
   * - 跨过宝藏关时推进水位并返回最新解锁款，若 recordPending=true 同时挂起全局解锁弹窗。
   */
  syncJourney(stats: JourneyStats, options: { recordPending?: boolean } = {}): FishSkin | null {
    if (!stats || typeof stats.seconds !== 'number') return null;
    const nextCleared = journeyState(stats.seconds).totalCleared;
    const nextSeed = typeof stats.seed === 'number' ? stats.seed : 0;
    this.journeyStats = stats;
    this.cleared = nextCleared;
    this.seed = nextSeed;
    this.storedSkinId = this.readStoredSkin();

    const unlocked = this.advanceUnlockWatermark(nextCleared, nextSeed);
    if (unlocked && options.recordPending !== false) {
      this.pendingUnlock = { skin: unlocked, cleared: nextCleared, seed: nextSeed };
    }
    this.emit();
    return unlocked;
  }

  acknowledgeUnlock(equip = false): void {
    const current = this.pendingUnlock;
    this.pendingUnlock = null;
    if (equip && current) {
      const eventFreeSet = new Set<string>(this.skinEvents.freeSkinIds);
      if (isFishSkin(current.skin.id) && isSkinUnlocked(current.skin.id, this.cleared, this.seed, this.skins, eventFreeSet)) {
        this.storedSkinId = current.skin.id;
        this.writeStorage(SKIN_STORE_KEYS.activeSkin, current.skin.id);
      }
    }
    this.emit();
  }

  reset(): void {
    this.journeyStats = null;
    this.cleared = 0;
    this.seed = 0;
    this.pendingUnlock = null;
    this.storedSkinId = DEFAULT_FISH_SKIN;
    this.removeStorage(SKIN_STORE_KEYS.unlockSeen);
    this.removeStorage(SKIN_STORE_KEYS.activeSkin);
    this.emit();
  }

  async refreshEvents(): Promise<ActiveSkinEventsPayload> {
    const fetched = await this.eventsAdapter.fetchActive();
    if (fetched) {
      this.skinEvents = fetched;
      this.writeStorage(SKIN_STORE_KEYS.eventsCache, JSON.stringify(fetched));
      this.storedSkinId = this.readStoredSkin();
      this.emit();
      return fetched;
    }
    const cached = this.readCachedEvents();
    this.skinEvents = cached;
    this.storedSkinId = this.readStoredSkin();
    this.emit();
    return cached;
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) listener(snap);
  }

  private readStorage(key: string): string | null {
    if (!this.storage) return null;
    try {
      return this.storage.getItem(key);
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, value: string): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(key, value);
    } catch {
      /* 忽略配额 / 隐私模式错误 */
    }
  }

  private removeStorage(key: string): void {
    if (!this.storage?.removeItem) return;
    try {
      this.storage.removeItem(key);
    } catch {
      /* 忽略隐私模式错误 */
    }
  }

  private readStoredSkin(): FishSkinId {
    const raw = this.readStorage(SKIN_STORE_KEYS.activeSkin);
    return resolveFishSkin(raw, this.cleared, this.seed, this.skinEvents.freeSkinIds);
  }

  private readCachedEvents(): ActiveSkinEventsPayload {
    const raw = this.readStorage(SKIN_STORE_KEYS.eventsCache);
    if (!raw) return EMPTY_EVENTS;
    try {
      const parsed = JSON.parse(raw) as { events?: ActiveSkinEvent[] };
      if (!Array.isArray(parsed?.events)) return EMPTY_EVENTS;
      const nowMs = this.now();
      const valid: ActiveSkinEvent[] = [];
      const freeSet = new Set<FishSkinId>();
      for (const ev of parsed.events) {
        if (!ev || typeof ev.id !== 'string' || typeof ev.title !== 'string') continue;
        const start = Date.parse(ev.startsAt);
        const end = Date.parse(ev.endsAt);
        if (!Number.isFinite(start) || !Number.isFinite(end) || !(start <= nowMs && nowMs < end)) continue;
        const skinIds = parseSkinIds(ev.skinIds);
        valid.push({ id: ev.id, title: ev.title, skinIds, startsAt: ev.startsAt, endsAt: ev.endsAt });
        for (const id of skinIds) freeSet.add(id);
      }
      return { events: valid, freeSkinIds: Array.from(freeSet) };
    } catch {
      return EMPTY_EVENTS;
    }
  }

  private advanceUnlockWatermark(totalCleared: number, seed: number): FishSkin | null {
    const current = Math.max(0, Math.floor(totalCleared));
    const rawSeen = this.readStorage(SKIN_STORE_KEYS.unlockSeen);
    const seen = rawSeen === null ? null : Number(rawSeen);
    if (seen === null || !Number.isFinite(seen) || seen < 0) {
      this.writeStorage(SKIN_STORE_KEYS.unlockSeen, String(current));
      return null;
    }
    const prev = Math.floor(seen);
    if (current <= prev) return null;
    const newly = getNewlyUnlockedFishSkins(prev, current, seed, this.skins);
    this.writeStorage(SKIN_STORE_KEYS.unlockSeen, String(current));
    return newly.length > 0 ? newly[newly.length - 1] : null;
  }
}
