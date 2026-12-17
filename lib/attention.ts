// 专注提醒：念诵进行中随机 50–100 秒出现一朵小莲花，点掉才继续；期间时间与次数冻结。
export const ATTENTION_MIN_MS = 50 * 1000;
export const ATTENTION_MAX_MS = 100 * 1000;

/** enabled 为 true 时在 50–100 秒之间随机返回下一次提醒间隔（毫秒）；false 返回 null。 */
export function attentionDelay(enabled: boolean, random: () => number = Math.random): number | null {
  if (!enabled) return null;
  return ATTENTION_MIN_MS + Math.floor(random() * (ATTENTION_MAX_MS - ATTENTION_MIN_MS));
}
