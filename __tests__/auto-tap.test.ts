import { describe, expect, it } from 'vitest';
import {
  AUTO_TAP_DEFAULT_SECONDS,
  AUTO_TAP_MAX_SECONDS,
  AUTO_TAP_MIN_SECONDS,
  clampAutoTapSeconds,
} from '@/lib/settings';

describe('自动敲击间隔', () => {
  it('限制在 2 到 10 秒的整数范围内，非法值回落默认 2 秒', () => {
    expect(AUTO_TAP_MIN_SECONDS).toBe(2);
    expect(AUTO_TAP_MAX_SECONDS).toBe(10);
    expect(AUTO_TAP_DEFAULT_SECONDS).toBe(2);
    expect(clampAutoTapSeconds(0)).toBe(2);
    expect(clampAutoTapSeconds(1)).toBe(2);
    expect(clampAutoTapSeconds(2)).toBe(2);
    expect(clampAutoTapSeconds(5)).toBe(5);
    expect(clampAutoTapSeconds(4.6)).toBe(5);
    expect(clampAutoTapSeconds(10)).toBe(10);
    expect(clampAutoTapSeconds(15)).toBe(10);
    expect(clampAutoTapSeconds(Number.NaN)).toBe(2);
  });
});
