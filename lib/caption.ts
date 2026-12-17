// 弹幕取词：次数/时长两种念诵共用一处逻辑；每条连续出现 3 次再换下一条。
export const CAPTION_REPEAT_COUNT = 3;

export function parsePrompts(raw: string): string[] {
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? list.filter((text): text is string => typeof text === 'string') : [];
  } catch {
    return [];
  }
}

export function captionAt(
  prompts: string[],
  fallback: string,
  beat: number,
  repeat = CAPTION_REPEAT_COUNT,
): string {
  const nonempty = prompts.filter((text) => text.trim() !== '');
  if (!nonempty.length) return fallback;
  const step = Math.max(1, Math.floor(repeat));
  return nonempty[Math.floor(Math.abs(beat) / step) % nonempty.length];
}
