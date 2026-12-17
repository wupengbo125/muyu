import { describe, expect, it } from 'vitest';
import {
  ATTENTION_HINT_LIMIT,
  ATTENTION_HINT_STORAGE_KEY,
  ATTENTION_MAX_MS,
  ATTENTION_MIN_MS,
  attentionDelay,
  readAttentionHintCount,
  recordAttentionHintDismissal,
  shouldShowAttentionHint,
  type HintStorageLike,
} from '@/lib/attention';

function makeStorage(initial: Record<string, string> = {}): HintStorageLike {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
  };
}

describe('别走神间隔', () => {
  it('关闭时返回 null', () => {
    expect(attentionDelay(false)).toBeNull();
  });

  it('开启时落在 50–100 秒之间', () => {
    expect(ATTENTION_MIN_MS).toBe(50_000);
    expect(ATTENTION_MAX_MS).toBe(100_000);
    expect(attentionDelay(true, () => 0)).toBe(50_000);
    expect(attentionDelay(true, () => 0.999999)).toBeLessThan(100_000);
    for (let i = 0; i < 50; i += 1) {
      const value = attentionDelay(true)!;
      expect(value).toBeGreaterThanOrEqual(50_000);
      expect(value).toBeLessThan(100_000);
    }
  });
});

describe('别走神小莲花新手提示', () => {
  it('前 10 次显示「点击这里继续」，第 10 次点掉后不再显示', () => {
    expect(ATTENTION_HINT_LIMIT).toBe(10);
    const storage = makeStorage();

    for (let i = 0; i < 10; i += 1) {
      expect(shouldShowAttentionHint(readAttentionHintCount(storage))).toBe(true);
      const next = recordAttentionHintDismissal(storage);
      expect(next).toBe(i + 1);
    }

    expect(readAttentionHintCount(storage)).toBe(10);
    expect(shouldShowAttentionHint(readAttentionHintCount(storage))).toBe(false);

    // 超过上限不再增长
    expect(recordAttentionHintDismissal(storage)).toBe(10);
  });

  it('存储值损坏或缺失时兜底为 0', () => {
    expect(readAttentionHintCount(makeStorage({ [ATTENTION_HINT_STORAGE_KEY]: 'nan' }))).toBe(0);
    expect(readAttentionHintCount(makeStorage({ [ATTENTION_HINT_STORAGE_KEY]: '-3' }))).toBe(0);
    expect(readAttentionHintCount(null)).toBe(0);
  });
});
