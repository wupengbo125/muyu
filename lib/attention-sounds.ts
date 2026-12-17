// 别走神提醒音效目录（临时 10 选 1 试听用，定版后可精简为单个音效）。

export interface AttentionSound {
  readonly id: AttentionSoundId;
  readonly name: string;
  readonly tag: string;
  readonly desc: string;
  readonly src: string;
}

export const ATTENTION_SOUNDS = [
  {
    id: 'qing-crisp',
    name: '清亮引磬',
    tag: '引磬',
    desc: '脆亮通透，一眼惊醒',
    src: '/sounds/attention-qing-crisp.wav',
  },
  {
    id: 'qing-double',
    name: '引磬双响',
    tag: '两声',
    desc: '连敲两下，辨识度高',
    src: '/sounds/attention-qing-double.wav',
  },
  {
    id: 'bowl-bright',
    name: '明净铜钵',
    tag: '铜钵',
    desc: '中高音铜钵，清晰余韵',
    src: '/sounds/attention-bowl-bright.wav',
  },
  {
    id: 'bell-temple',
    name: '晨钟小铃',
    tag: '铜铃',
    desc: '清脆手摇铜铃，响亮不刺',
    src: '/sounds/attention-bell-temple.wav',
  },
  {
    id: 'wind-chime',
    name: '清风风铃',
    tag: '风铃',
    desc: '三音上行风铃，轻灵明显',
    src: '/sounds/attention-wind-chime.wav',
  },
  {
    id: 'jade-chime',
    name: '玉磬清鸣',
    tag: '玉磬',
    desc: '玉石清鸣，干净利落',
    src: '/sounds/attention-jade-chime.wav',
  },
  {
    id: 'double-ding',
    name: '双音叮咚',
    tag: '双音',
    desc: '上行双音提示，极易听清',
    src: '/sounds/attention-double-ding.wav',
  },
  {
    id: 'triple-bell',
    name: '三清铃响',
    tag: '三声',
    desc: '轻快三连小铃，节奏醒神',
    src: '/sounds/attention-triple-bell.wav',
  },
  {
    id: 'guqin-harmonic',
    name: '古琴泛音',
    tag: '琴音',
    desc: '拨弦泛音，沉静又清晰',
    src: '/sounds/attention-guqin-harmonic.wav',
  },
  {
    id: 'zen-gong',
    name: '小铜锣声',
    tag: '小锣',
    desc: '聚焦小锣，穿透力强',
    src: '/sounds/attention-zen-gong.wav',
  },
] as const;

export type AttentionSoundId = (typeof ATTENTION_SOUNDS)[number]['id'];

export const DEFAULT_ATTENTION_SOUND: AttentionSoundId = 'qing-crisp';

export function resolveAttentionSound(value: unknown): AttentionSoundId {
  if (typeof value === 'string') {
    const hit = ATTENTION_SOUNDS.find((s) => s.id === value);
    if (hit) return hit.id;
  }
  return DEFAULT_ATTENTION_SOUND;
}

export function getAttentionSound(id: unknown): AttentionSound {
  const resolved = resolveAttentionSound(id);
  return ATTENTION_SOUNDS.find((s) => s.id === resolved) ?? ATTENTION_SOUNDS[0];
}
