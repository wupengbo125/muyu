import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FISH_SKIN,
  FISH_SKINS,
  ROUND1_TREASURE_LEVELS,
  ROUND2_TREASURE_LEVELS,
  getNewlyUnlockedFishSkins,
  getNextLockedFishSkin,
  getRoundTreasureSkins,
  getUnlockedFishSkins,
  hasSkinStageEffect,
  isSkinUnlocked,
  randomTreasureLevel,
  resolveFishSkin,
  skinRequiredCleared,
  skinUnlockTarget,
  type FishSkin,
} from '@/lib/fish-skins';

describe('fish skin treasure progression', () => {
  it('places 17 treasure skins in round 1, 2 in round 2, and the final 1 in round 3', () => {
    expect(FISH_SKINS).toHaveLength(21);
    expect(ROUND1_TREASURE_LEVELS).toHaveLength(17);
    expect(ROUND2_TREASURE_LEVELS).toHaveLength(2);
    // 初始仅解锁 classic（唯一默认免费）
    expect(getUnlockedFishSkins(0)).toHaveLength(1);
    expect(getUnlockedFishSkins(1)).toHaveLength(1);

    // 第 1 轮 17 款，通关 40 关累计解锁 1 + 17 = 18 款
    expect(getUnlockedFishSkins(2).map((s) => s.id)).toContain(FISH_SKINS[1].id);
    expect(getUnlockedFishSkins(2)).toHaveLength(2);
    expect(getUnlockedFishSkins(3)).toHaveLength(2);
    expect(getUnlockedFishSkins(4).map((s) => s.id)).toContain(FISH_SKINS[2].id);
    expect(getUnlockedFishSkins(40)).toHaveLength(18);

    // 第 2 轮 2 款：[20, 40] -> 累计 totalCleared: 60, 80
    expect(getUnlockedFishSkins(59)).toHaveLength(18);
    expect(getUnlockedFishSkins(60)).toHaveLength(19);
    expect(getUnlockedFishSkins(79)).toHaveLength(19);
    expect(getUnlockedFishSkins(80)).toHaveLength(20);

    expect(getNextLockedFishSkin(0)).toMatchObject({ round: 1, level: ROUND1_TREASURE_LEVELS[0], requiredCleared: 2 });
    expect(getNextLockedFishSkin(40)).toMatchObject({ round: 2, level: ROUND2_TREASURE_LEVELS[0], requiredCleared: 60 });

    // 第 3 轮最后 1 款，落在确定性随机关
    const final = getNextLockedFishSkin(80);
    expect(final).not.toBeNull();
    expect(final).toMatchObject({ round: 3 });
    expect(final!.requiredCleared).toBe(80 + final!.level);
    expect(getUnlockedFishSkins(final!.requiredCleared)).toHaveLength(21);
    expect(getNextLockedFishSkin(final!.requiredCleared)).toBeNull();
  });

  it('grants full-screen stage effects exclusively to 传说 and 至臻 tiers', () => {
    for (const skin of FISH_SKINS) {
      if (skin.tier === '传说' || skin.tier === '至臻') {
        expect(hasSkinStageEffect(skin)).toBe(true);
      } else {
        expect(hasSkinStageEffect(skin)).toBe(false);
      }
    }
  });

  it('places 1 random deterministic skin per round from round 3+ across levels 1..40 without locking to level 40', () => {
    const thirty: FishSkin[] = Array.from({ length: 30 }, (_, i) => ({
      id: `skin-${i + 1}`,
      name: `木鱼 ${i + 1}`,
      tier: '典藏',
      desc: '测试',
      src: `/skin-${i + 1}.png`,
    }));

    const seedA = 123456;
    const round3Targets = Array.from({ length: 9 }, (_, idx) => skinUnlockTarget(thirty[20 + idx], seedA, thirty));
    for (let i = 0; i < round3Targets.length; i += 1) {
      expect(round3Targets[i].round).toBe(3 + i);
      expect(round3Targets[i].level).toBeGreaterThanOrEqual(1);
      expect(round3Targets[i].level).toBeLessThanOrEqual(40);
      expect(round3Targets[i].totalCleared).toBe((3 + i - 1) * 40 + round3Targets[i].level);
    }

    // 同一 seed + 轮次确定性稳定
    expect(randomTreasureLevel(3, seedA)).toBe(round3Targets[0].level);
    // 多轮分布不死板固定在第 40 关，且存在多个不同随机关卡
    const distinctLevels = new Set(round3Targets.map((t) => t.level));
    expect(distinctLevels.size).toBeGreaterThan(1);
    expect(distinctLevels.has(40) && distinctLevels.size === 1).toBe(false);

    // 显式指定 unlockRound / unlockLevel 仍被尊重
    const custom: FishSkin[] = [
      { id: 'a', name: 'A', tier: '基础', desc: '', src: '/a.png', unlockRound: 0, unlockLevel: 0 },
      { id: 'b', name: 'B', tier: '传说', desc: '', src: '/b.png', unlockRound: 3, unlockLevel: 1 },
    ];
    expect(skinRequiredCleared('b', seedA, custom)).toBe(81);
    expect(isSkinUnlocked('b', 80, seedA, custom)).toBe(false);
    expect(isSkinUnlocked('b', 81, seedA, custom)).toBe(true);
  });

  it('maps round treasure levels accurately for journey route badges', () => {
    const r1 = getRoundTreasureSkins(1);
    expect(Array.from(r1.keys())).toEqual([...ROUND1_TREASURE_LEVELS]);
    expect(r1.get(2)?.id).toBe(FISH_SKINS[1].id);

    const r2 = getRoundTreasureSkins(2);
    expect(Array.from(r2.keys())).toEqual([...ROUND2_TREASURE_LEVELS]);
    expect(r2.get(40)?.id).toBe(FISH_SKINS[19].id);
  });

  it('prevents resolving locked skins before reaching treasure level', () => {
    expect(resolveFishSkin(FISH_SKINS[1].id, 0)).toBe(DEFAULT_FISH_SKIN);
    expect(resolveFishSkin(FISH_SKINS[1].id, 1)).toBe(DEFAULT_FISH_SKIN);
    expect(resolveFishSkin(FISH_SKINS[1].id, 2)).toBe(FISH_SKINS[1].id);
  });

  it('computes newly unlocked skins across treasure thresholds', () => {
    expect(getNewlyUnlockedFishSkins(0, 1)).toEqual([]);
    expect(getNewlyUnlockedFishSkins(1, 2).map((s) => s.id)).toEqual([FISH_SKINS[1].id]);
    expect(getNewlyUnlockedFishSkins(1, 6).map((s) => s.id)).toEqual([FISH_SKINS[1].id, FISH_SKINS[2].id, FISH_SKINS[3].id]);
  });
});
