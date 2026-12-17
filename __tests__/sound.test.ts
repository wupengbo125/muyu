import { afterEach, describe, expect, it, vi } from 'vitest';
import { prefersReducedMotion, shouldPlaySound, shouldVibrate } from '@/lib/sound';

describe('shouldPlaySound', () => {
  it('开启音效', () => {
    expect(shouldPlaySound(true)).toBe(true);
  });

  it('关闭音效', () => {
    expect(shouldPlaySound(false)).toBe(false);
  });
});

describe('shouldVibrate · reduced-motion 抑制震动', () => {
  it('音效开启且无 reduce → 震动', () => {
    expect(shouldVibrate(true, false)).toBe(true);
  });

  it('reduced-motion → 不震动', () => {
    expect(shouldVibrate(true, true)).toBe(false);
  });

  it('总开关 off → 不震动', () => {
    expect(shouldVibrate(false, false)).toBe(false);
    expect(shouldVibrate(false, true)).toBe(false);
  });
});

describe('prefersReducedMotion', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('无 window（node 测试环境）→ false', () => {
    vi.stubGlobal('window', undefined);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('matchMedia 命中 reduce → true', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('matchMedia 未命中 → false', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(prefersReducedMotion()).toBe(false);
  });
});

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  ATTENTION_SOUNDS,
  DEFAULT_ATTENTION_SOUND,
  getAttentionSound,
  resolveAttentionSound,
} from '@/lib/attention-sounds';

describe('别走神 10 种候选音效', () => {
  it('共 10 种音效且每个 wav 文件都真实存在、非法值回落默认', () => {
    expect(ATTENTION_SOUNDS).toHaveLength(10);
    const ids = new Set(ATTENTION_SOUNDS.map((s) => s.id));
    expect(ids.size).toBe(10);
    for (const item of ATTENTION_SOUNDS) {
      const diskPath = join(process.cwd(), 'public', item.src.replace(/^\//, ''));
      expect(existsSync(diskPath)).toBe(true);
      expect(resolveAttentionSound(item.id)).toBe(item.id);
      expect(getAttentionSound(item.id).src).toBe(item.src);
    }
    expect(resolveAttentionSound('unknown-sound')).toBe(DEFAULT_ATTENTION_SOUND);
    expect(resolveAttentionSound(null)).toBe(DEFAULT_ATTENTION_SOUND);
  });
});
