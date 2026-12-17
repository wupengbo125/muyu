// 字幕时长 / 时区 / 点击音效全局总开关 / 木鱼音色 / 别走神提醒等可持久化设置的常量与 localStorage 读写

import {
  DEFAULT_ATTENTION_SOUND,
  resolveAttentionSound,
  type AttentionSoundId,
} from './attention-sounds';
import { storageNamespace } from './brand';
import { DEFAULT_FISH_SOUND, resolveFishSound, type FishSoundId } from './fish-sounds';

export const CAPTION_MIN_MS = 200;
export const CAPTION_MAX_MS = 10000;
export const CAPTION_DEFAULT_MS = 1200;
export const DEFAULT_TIMEZONE = 'Asia/Shanghai';
export const ATTENTION_DEFAULT_ENABLED = true;
export const AUTO_TAP_MIN_SECONDS = 2;
export const AUTO_TAP_MAX_SECONDS = 10;
export const AUTO_TAP_DEFAULT_SECONDS = 2;
export const AUTO_TAP_INTERVAL_MS = AUTO_TAP_DEFAULT_SECONDS * 1000;

export interface Settings {
  captionMs: number;
  timeZone: string;
  soundEnabled: boolean; // 全局总开关：false 时任何计数器都不响（一键全关）
  /** 木鱼音色：不同木材与大小的真实木鱼声。 */
  soundVoice: FishSoundId;
  /** 别走神提醒开关：开启后每隔 50–100 秒随机出现一朵小莲花。 */
  attentionEnabled: boolean;
  /** 别走神提醒音效（临时多选，定版后可精简）。 */
  attentionSound: AttentionSoundId;
  /** 自动敲击模式：开启后首页轻点木鱼启动自动敲击，再点停止。 */
  autoTapEnabled: boolean;
  /** 自动敲击间隔（秒）：2–10 整数。 */
  autoTapSeconds: number;
}

const SETTINGS_KEY = `${storageNamespace}:settings`;

export function clampCaptionMs(value: number): number {
  if (!Number.isFinite(value)) return CAPTION_DEFAULT_MS;
  return Math.min(CAPTION_MAX_MS, Math.max(CAPTION_MIN_MS, Math.round(value)));
}

export function clampAutoTapSeconds(value: number): number {
  if (!Number.isFinite(value)) return AUTO_TAP_DEFAULT_SECONDS;
  return Math.min(AUTO_TAP_MAX_SECONDS, Math.max(AUTO_TAP_MIN_SECONDS, Math.round(value)));
}

export function defaultSettings(): Settings {
  return {
    captionMs: CAPTION_DEFAULT_MS,
    timeZone: DEFAULT_TIMEZONE,
    soundEnabled: true,
    soundVoice: DEFAULT_FISH_SOUND,
    attentionEnabled: ATTENTION_DEFAULT_ENABLED,
    attentionSound: DEFAULT_ATTENTION_SOUND,
    autoTapEnabled: false,
    autoTapSeconds: AUTO_TAP_DEFAULT_SECONDS,
  };
}

export function loadSettings(): Settings {
  if (typeof window === 'undefined') return defaultSettings();
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaultSettings();
    const parsed = JSON.parse(raw) as Partial<Settings> & { attentionLevel?: unknown };
    let attentionEnabled = ATTENTION_DEFAULT_ENABLED;
    if (typeof parsed.attentionEnabled === 'boolean') {
      attentionEnabled = parsed.attentionEnabled;
    } else if (parsed.attentionLevel !== undefined) {
      const legacy = Number(parsed.attentionLevel);
      attentionEnabled = Number.isFinite(legacy) && legacy > 0;
    }
    return {
      captionMs: clampCaptionMs(Number(parsed.captionMs)),
      timeZone: typeof parsed.timeZone === 'string' && parsed.timeZone ? parsed.timeZone : DEFAULT_TIMEZONE,
      // 老数据缺字段时默认开；仅显式 false 才关。
      soundEnabled: parsed.soundEnabled !== false,
      soundVoice: resolveFishSound(parsed.soundVoice),
      attentionEnabled,
      attentionSound: resolveAttentionSound(parsed.attentionSound),
      autoTapEnabled: parsed.autoTapEnabled === true,
      autoTapSeconds: clampAutoTapSeconds(Number(parsed.autoTapSeconds)),
    };
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(settings: Settings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* 忽略配额 / 隐私模式错误 */
  }
}
