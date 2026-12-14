import { describe, expect, it } from 'vitest';
import { DEFAULT_FISH_SKIN, FISH_SKINS } from '@/lib/fish-skins';
import { JOURNEY_TARGETS } from '@/lib/journey';
import { SkinStore, type SkinStorageAdapter } from '@/lib/skins/store';

function memoryStorage(): SkinStorageAdapter {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
  };
}

describe('SkinStore', () => {
  it('首次同步进度只立水位线不误弹解锁，跨过宝藏关后挂起解锁并支持一键启用', () => {
    const storage = memoryStorage();
    const store = new SkinStore({ storage });

    // 首次同步第 1 关进度：仅记录水位，不弹新解锁
    const first = store.syncJourney({ seconds: JOURNEY_TARGETS[0], today: 0, week: 0, month: 0, seed: 42 });
    expect(first).toBeNull();
    expect(store.getSnapshot().pendingUnlock).toBeNull();
    expect(store.getSnapshot().activeSkinId).toBe(DEFAULT_FISH_SKIN);

    // 推进到第 2 关（首个宝藏关）：解锁新款木鱼并挂起弹窗
    const second = store.syncJourney({ seconds: JOURNEY_TARGETS[1], today: 0, week: 0, month: 0, seed: 42 });
    expect(second).not.toBeNull();
    expect(store.getSnapshot().pendingUnlock?.skin.id).toBe(second?.id);

    // 确认并启用新皮肤：清空 pendingUnlock 并持久化选择
    store.acknowledgeUnlock(true);
    expect(store.getSnapshot().pendingUnlock).toBeNull();
    expect(store.getSnapshot().activeSkinId).toBe(second?.id);

    // 重新实例化 Store（模拟刷新页面）：从同一 storage 恢复已选皮肤且不重复弹窗
    const reloaded = new SkinStore({
      storage,
      initialJourney: { seconds: JOURNEY_TARGETS[1], today: 0, week: 0, month: 0, seed: 42 },
    });
    expect(reloaded.getSnapshot().activeSkinId).toBe(second?.id);
    expect(reloaded.syncJourney({ seconds: JOURNEY_TARGETS[1], today: 0, week: 0, month: 0, seed: 42 })).toBeNull();
  });

  it('活动限免期间可选未解锁皮肤，活动过期后自动回退到默认皮肤', async () => {
    const storage = memoryStorage();
    const lockedSkin = FISH_SKINS.find((s) => s.id !== DEFAULT_FISH_SKIN)!;
    let activeNow = true;

    const store = new SkinStore({
      storage,
      eventsAdapter: {
        fetchActive: async () => activeNow
          ? {
              events: [{
                id: 'ev1',
                title: '限免体验',
                skinIds: [lockedSkin.id],
                startsAt: '2026-01-01T00:00:00Z',
                endsAt: '2026-12-31T00:00:00Z',
              }],
              freeSkinIds: [lockedSkin.id],
            }
          : { events: [], freeSkinIds: [] },
      },
    });

    // 未拉取活动前不可选未解锁皮肤
    expect(store.selectSkin(lockedSkin.id)).toBe(false);

    // 拉取活动后可选
    await store.refreshEvents();
    expect(store.selectSkin(lockedSkin.id)).toBe(true);
    expect(store.getSnapshot().activeSkinId).toBe(lockedSkin.id);

    // 活动结束后刷新：自动回退到默认皮肤
    activeNow = false;
    await store.refreshEvents();
    expect(store.getSnapshot().activeSkinId).toBe(DEFAULT_FISH_SKIN);
  });
});
