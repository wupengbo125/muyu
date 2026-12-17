import { describe, expect, it } from 'vitest';
import { CAPTION_REPEAT_COUNT, captionAt, parsePrompts } from '@/lib/caption';
import { reportDisplayAmount } from '@/lib/chant-report';

describe('弹幕取词', () => {
  it('每条弹幕连续出现 3 次再换下一条并循环，空项被跳过', () => {
    expect(CAPTION_REPEAT_COUNT).toBe(3);
    const prompts = ['一', ' ', '二'];
    expect(captionAt(prompts, '兜底', 0)).toBe('一');
    expect(captionAt(prompts, '兜底', 1)).toBe('一');
    expect(captionAt(prompts, '兜底', 2)).toBe('一');
    expect(captionAt(prompts, '兜底', 3)).toBe('二');
    expect(captionAt(prompts, '兜底', 4)).toBe('二');
    expect(captionAt(prompts, '兜底', 5)).toBe('二');
    expect(captionAt(prompts, '兜底', 6)).toBe('一');
  });

  it('第一次敲击显示第一条：调用方传本次敲击数，取词前减 1', () => {
    const prompts = ['第一句', '第二句', '第三句'];
    // useChant 的 nextCaptionText 传 (本次敲击数 - 1)，第 1–3 敲为第一句，第 4–6 敲为第二句，第 7 敲为第三句。
    expect(captionAt(prompts, '兜底', 1 - 1)).toBe('第一句');
    expect(captionAt(prompts, '兜底', 2 - 1)).toBe('第一句');
    expect(captionAt(prompts, '兜底', 3 - 1)).toBe('第一句');
    expect(captionAt(prompts, '兜底', 4 - 1)).toBe('第二句');
    expect(captionAt(prompts, '兜底', 6 - 1)).toBe('第二句');
    expect(captionAt(prompts, '兜底', 7 - 1)).toBe('第三句');
  });

  it('没有弹幕时回到名称或说明，坏 JSON 不崩', () => {
    expect(captionAt([], '名称', 5)).toBe('名称');
    expect(parsePrompts('not json')).toEqual([]);
    expect(parsePrompts('["a", 1, "b"]')).toEqual(['a', 'b']);
  });
});

describe('待报批次折算', () => {
  const base = { eventId: 'e', counterId: 'c', date: '2026-11-17' };
  it('时长批次分钟变秒，次数批次保持声数', () => {
    expect(reportDisplayAmount({ ...base, path: 'minutes', amount: 3 })).toBe(180);
    expect(reportDisplayAmount({ ...base, path: 'taps', amount: 100 })).toBe(100);
  });
});
