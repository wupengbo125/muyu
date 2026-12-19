import { isFishSkin, type FishSkinId } from './fish-skins';

export interface SkinEvent {
  id: string;
  title: string;
  skinIds: FishSkinId[];
  startsAt: string;
  endsAt: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveSkinEvent {
  id: string;
  title: string;
  skinIds: FishSkinId[];
  startsAt: string;
  endsAt: string;
}

export interface ActiveSkinEventsPayload {
  events: ActiveSkinEvent[];
  freeSkinIds: FishSkinId[];
}

export interface SkinEventRow {
  id: string;
  title: string;
  skin_ids: string;
  starts_at: string;
  ends_at: string;
  enabled: number;
  created_at: string;
  updated_at: string;
}

export function parseSkinIds(raw: unknown): FishSkinId[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }
  const seen = new Set<FishSkinId>();
  const out: FishSkinId[] = [];
  for (const item of list) {
    if (isFishSkin(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

export function rowToSkinEvent(row: SkinEventRow): SkinEvent {
  return {
    id: row.id,
    title: row.title,
    skinIds: parseSkinIds(row.skin_ids),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    enabled: row.enabled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function isSkinEventActive(
  event: Pick<SkinEvent, 'enabled' | 'startsAt' | 'endsAt'>,
  nowMs = Date.now(),
): boolean {
  if (!event.enabled) return false;
  const start = Date.parse(event.startsAt);
  const end = Date.parse(event.endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
  return start <= nowMs && nowMs < end;
}

export function buildActiveSkinEventsPayload(
  events: readonly SkinEvent[],
  nowMs = Date.now(),
): ActiveSkinEventsPayload {
  const active: ActiveSkinEvent[] = [];
  const freeSet = new Set<FishSkinId>();
  for (const ev of events) {
    if (!isSkinEventActive(ev, nowMs)) continue;
    active.push({
      id: ev.id,
      title: ev.title,
      skinIds: ev.skinIds,
      startsAt: ev.startsAt,
      endsAt: ev.endsAt,
    });
    for (const id of ev.skinIds) freeSet.add(id);
  }
  return { events: active, freeSkinIds: Array.from(freeSet) };
}
