export type FishSkinTier = '基础' | '精工' | '典藏' | '史诗' | '传说' | '至臻';
export type FishSkinTierKey = 'basic' | 'craft' | 'collector' | 'epic' | 'legendary' | 'mythic';
export type FishSkinEffect =
  | 'glow'
  | 'mandala'
  | 'incense'
  | 'dunhuang'
  | 'aurora'
  | 'astral'
  | 'sunburst'
  | 'lotus'
  | 'prism';

export interface FishSkinScene {
  /** 环绕木鱼的舞台光相特效类型 */
  effect: FishSkinEffect;
  /** 柔和径向氛围光晕（自然融进浅/深底色，不截断上下栏） */
  backdrop: string;
  /** 主光效色（呼吸光晕 / 敲击涟漪 / 法阵线稿 / 高阶卡片边框） */
  accent: string;
  /** 辅助光效色（双层光环 / 丝带 / 逸散微粒） */
  accentSoft: string;
}

export interface FishSkin {
  id: string;
  name: string;
  tier: FishSkinTier;
  desc: string;
  src: string;
  /** 史诗及以上附带周围光相特效；传说与至臻带动态法阵/丝带/微粒与双环敲击回响 */
  scene?: FishSkinScene;
  /** 可选显式指定第几轮解锁（0 表示初始自带；1 起为轮次）。 */
  unlockRound?: number;
  /** 可选显式指定该轮第几关通关解锁（1..40）。 */
  unlockLevel?: number;
}

export interface SkinUnlockTarget {
  /** 0 表示初始自带；1+ 表示第几轮 */
  round: number;
  /** 0 表示初始自带；1..40 表示该轮第几关通关解锁 */
  level: number;
  /** 累计总通关数 (round - 1) * 40 + level（初始自带为 0） */
  totalCleared: number;
}

export const TIER_KEYS: Record<FishSkinTier, FishSkinTierKey> = {
  基础: 'basic',
  精工: 'craft',
  典藏: 'collector',
  史诗: 'epic',
  传说: 'legendary',
  至臻: 'mythic',
};

export function skinTierKey(tier: FishSkinTier | string): FishSkinTierKey {
  return TIER_KEYS[tier as FishSkinTier] ?? 'basic';
}

export function hasSkinStageEffect(skin: FishSkin): boolean {
  return Boolean(skin.scene && skin.scene.effect !== 'glow');
}
