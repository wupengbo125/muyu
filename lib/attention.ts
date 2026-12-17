import { storageNamespace } from './brand';

// 专注提醒：念诵进行中随机 50–100 秒出现一朵小莲花，点掉才继续；期间时间与次数冻结。
export const ATTENTION_MIN_MS = 50 * 1000;
export const ATTENTION_MAX_MS = 100 * 1000;
export const ATTENTION_HINT_LIMIT = 10;
export const ATTENTION_HINT_STORAGE_KEY = `${storageNamespace}:attention-hint-count`;

export type HintStorageLike = Pick<Storage, 'getItem' | 'setItem'>;

/** enabled 为 true 时在 50–100 秒之间随机返回下一次提醒间隔（毫秒）；false 返回 null。 */
export function attentionDelay(enabled: boolean, random: () => number = Math.random): number | null {
  if (!enabled) return null;
  return ATTENTION_MIN_MS + Math.floor(random() * (ATTENTION_MAX_MS - ATTENTION_MIN_MS));
}

/** 读取新手提示已生效次数（损坏或不可用存储均兜底为 0）。 */
export function readAttentionHintCount(storage?: HintStorageLike | null): number {
  if (!storage) return 0;
  try {
    const raw = storage.getItem(ATTENTION_HINT_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.min(ATTENTION_HINT_LIMIT, parsed);
  } catch {
    return 0;
  }
}

/** 仅新手前 10 次显示「点击这里继续」。 */
export function shouldShowAttentionHint(count: number): boolean {
  return count < ATTENTION_HINT_LIMIT;
}

/** 记录一次点掉莲花，返回更新后的次数（上限 10）。 */
export function recordAttentionHintDismissal(storage?: HintStorageLike | null): number {
  const next = Math.min(ATTENTION_HINT_LIMIT, readAttentionHintCount(storage) + 1);
  if (storage) {
    try {
      storage.setItem(ATTENTION_HINT_STORAGE_KEY, String(next));
    } catch {
      /* 忽略配额 / 隐私模式错误 */
    }
  }
  return next;
}
