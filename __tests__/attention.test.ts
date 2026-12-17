import { describe, expect, it } from 'vitest';
import { ATTENTION_MAX_MS, ATTENTION_MIN_MS, attentionDelay } from '@/lib/attention';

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
