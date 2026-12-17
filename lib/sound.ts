import {
  getAttentionSound,
  resolveAttentionSound,
  type AttentionSoundId,
} from './attention-sounds';
import { getFishSound, resolveFishSound, type FishSoundId } from './fish-sounds';
import { loadSettings } from './settings';

export function shouldPlaySound(enabled: boolean): boolean {
  return enabled;
}

export function shouldVibrate(enabled: boolean, reducedMotion: boolean): boolean {
  return enabled && !reducedMotion;
}

/** 读取 prefers-reduced-motion；node 测试环境 / 不支持时返回 false。 */
export function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

let audioCtx: AudioContext | null = null;
const voiceBuffers = new Map<FishSoundId, AudioBuffer>();
const voiceDataPromises = new Map<FishSoundId, Promise<ArrayBuffer | null>>();

const attentionBuffers = new Map<AttentionSoundId, AudioBuffer>();
const attentionDataPromises = new Map<AttentionSoundId, Promise<ArrayBuffer | null>>();
let activeAttentionSource: AudioBufferSourceNode | null = null;
let attentionPlaySeq = 0;
let iosAudioUnlocked = false;

function fetchVoiceData(voice: FishSoundId): Promise<ArrayBuffer | null> {
  const cached = voiceDataPromises.get(voice);
  if (cached) return cached;
  if (typeof window === 'undefined') return Promise.resolve(null);
  const { src } = getFishSound(voice);
  const p = fetch(src)
    .then((r) => {
      if (!r.ok) {
        voiceDataPromises.delete(voice);
        return null;
      }
      return r.arrayBuffer() as Promise<ArrayBuffer>;
    })
    .catch(() => {
      voiceDataPromises.delete(voice);
      return null;
    });
  voiceDataPromises.set(voice, p);
  return p;
}

function fetchAttentionData(sound: AttentionSoundId): Promise<ArrayBuffer | null> {
  const cached = attentionDataPromises.get(sound);
  if (cached) return cached;
  if (typeof window === 'undefined') return Promise.resolve(null);
  const { src } = getAttentionSound(sound);
  const p = fetch(src)
    .then((r) => {
      if (!r.ok) {
        attentionDataPromises.delete(sound);
        return null;
      }
      return r.arrayBuffer() as Promise<ArrayBuffer>;
    })
    .catch(() => {
      attentionDataPromises.delete(sound);
      return null;
    });
  attentionDataPromises.set(sound, p);
  return p;
}

// 浏览器端预先拉取当前所选木鱼音色与别走神音效，避免首敲延迟
if (typeof window !== 'undefined') {
  const initial = loadSettings();
  void fetchVoiceData(initial.soundVoice);
  void fetchAttentionData(initial.attentionSound);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && audioCtx) {
      try { audioCtx.close(); } catch {}
      audioCtx = null;
      voiceBuffers.clear();
      attentionBuffers.clear();
      activeAttentionSource = null;
    }
  });
}

/** 极短静音 wav（44 字节 RIFF 头），用于 iOS PWA 音频会话解锁。 */
const SILENT_WAV =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

/** iOS PWA 音频会话解锁：用户手势栈内播一次极短静音。模块级 bool 保证只执行一次。 */
function unlockIosAudioOnce(): void {
  if (iosAudioUnlocked) return;
  iosAudioUnlocked = true;
  try {
    const a = new Audio(SILENT_WAV);
    a.play().catch(() => {});
  } catch {
    /* 静默 */
  }
}

/** 首次用户手势内创建 AudioContext。任何异常静默收口到 null。 */
function getAudioContext(): AudioContext | null {
  try {
    const Ctor =
      typeof window === 'undefined'
        ? null
        : window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (audioCtx && ((audioCtx.state as string) === 'interrupted' || audioCtx.state === 'closed')) {
      try { audioCtx.close(); } catch {}
      audioCtx = null;
      voiceBuffers.clear();
      attentionBuffers.clear();
      activeAttentionSource = null;
    }
    if (!audioCtx) {
      audioCtx = new Ctor();
      const active = loadSettings();
      void decodeVoice(audioCtx, active.soundVoice);
      void decodeAttention(audioCtx, active.attentionSound);
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function decodeVoice(ac: AudioContext, voice: FishSoundId): Promise<AudioBuffer | null> {
  const ready = voiceBuffers.get(voice);
  if (ready) return Promise.resolve(ready);
  return fetchVoiceData(voice)
    .then((buf) => {
      if (!buf || ac.state === 'closed') return null;
      return ac.decodeAudioData(buf.slice(0));
    })
    .then((decoded) => {
      if (decoded && ac.state !== 'closed') {
        voiceBuffers.set(voice, decoded);
        return decoded;
      }
      return null;
    })
    .catch(() => null);
}

function decodeAttention(ac: AudioContext, sound: AttentionSoundId): Promise<AudioBuffer | null> {
  const ready = attentionBuffers.get(sound);
  if (ready) return Promise.resolve(ready);
  return fetchAttentionData(sound)
    .then((buf) => {
      if (!buf || ac.state === 'closed') return null;
      return ac.decodeAudioData(buf.slice(0));
    })
    .then((decoded) => {
      if (decoded && ac.state !== 'closed') {
        attentionBuffers.set(sound, decoded);
        return decoded;
      }
      return null;
    })
    .catch(() => {
      attentionDataPromises.delete(sound);
      return null;
    });
}

/** 轻微自然手敲起伏：每次敲击 ±1.2% 音高微移与 0.94–1.0 力度微差，避免机械连发感。 */
function startNaturalTap(ac: AudioContext, buffer: AudioBuffer): void {
  const src = ac.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = 0.988 + Math.random() * 0.024;
  const gain = ac.createGain();
  gain.gain.value = 0.94 + Math.random() * 0.06;
  src.connect(gain).connect(ac.destination);
  src.start();
}

function stopActiveAttentionSource(): void {
  if (!activeAttentionSource) return;
  try { activeAttentionSource.stop(); } catch {}
  activeAttentionSource = null;
}

function startAttentionBuffer(ac: AudioContext, buffer: AudioBuffer): void {
  stopActiveAttentionSource();
  const src = ac.createBufferSource();
  const gain = ac.createGain();
  gain.gain.value = 1.0;
  src.buffer = buffer;
  src.connect(gain).connect(ac.destination);
  src.onended = () => {
    if (activeAttentionSource === src) activeAttentionSource = null;
  };
  activeAttentionSource = src;
  src.start();
}

/** 播放指定木鱼音色 buffer。 */
function playBuffer(ac: AudioContext, voice: FishSoundId): void {
  const ready = voiceBuffers.get(voice);
  if (ready) {
    try {
      startNaturalTap(ac, ready);
      return;
    } catch {
      voiceBuffers.delete(voice);
    }
  }
  void decodeVoice(ac, voice).then((decoded) => {
    if (!decoded || ac.state === 'closed') return;
    try {
      startNaturalTap(ac, decoded);
    } catch {
      /* 静默 */
    }
  });
}

/** 预加载指定木鱼音色（设置页切换或打开面板时可调用）。 */
export function preloadWoodFishSound(voice?: FishSoundId): void {
  try {
    const id = resolveFishSound(voice ?? loadSettings().soundVoice);
    void fetchVoiceData(id);
  } catch {
    /* 静默 */
  }
}

/** 预加载指定别走神提醒音效（打开试选面板时可调用）。 */
export function preloadAttentionSound(sound?: AttentionSoundId): void {
  try {
    const id = resolveAttentionSound(sound ?? loadSettings().attentionSound);
    void fetchAttentionData(id);
  } catch {
    /* 静默 */
  }
}

/** 专注提醒未点掉时敲木鱼的声音：响亮清晰的提醒音，不受木鱼静音影响。 */
export function playAttentionChime(sound?: AttentionSoundId): void {
  try {
    unlockIosAudioOnce();
    const ac = getAudioContext();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    const seq = ++attentionPlaySeq;
    stopActiveAttentionSource();
    const id = resolveAttentionSound(sound ?? loadSettings().attentionSound);
    const ready = attentionBuffers.get(id);
    if (ready) {
      try {
        startAttentionBuffer(ac, ready);
        return;
      } catch {
        attentionBuffers.delete(id);
      }
    }
    void decodeAttention(ac, id).then((decoded) => {
      if (seq !== attentionPlaySeq || !decoded || ac.state === 'closed') return;
      try {
        startAttentionBuffer(ac, decoded);
      } catch {
        /* 静默 */
      }
    });
  } catch {
    /* 静默 */
  }
}

export function playWoodFish(voice?: FishSoundId): void {
  try {
    unlockIosAudioOnce();
    const ac = getAudioContext();
    if (!ac) return;
    if (ac.state === 'suspended') {
      ac.resume().catch(() => {});
    }
    const id = resolveFishSound(voice ?? loadSettings().soundVoice);
    playBuffer(ac, id);
  } catch {
    /* 任何异常静默失败，绝不阻塞计数 */
  }
}

/** Android navigator.vibrate 短脉冲；iOS / 不支持 / reduced-motion 静默 no-op。 */
export function vibrateShort(reducedMotion = false): void {
  if (reducedMotion) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(12);
    }
  } catch {
    /* 静默 */
  }
}
