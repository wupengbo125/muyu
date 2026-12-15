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

let chimeBuffer: AudioBuffer | null = null;
let chimeDataPromise: Promise<ArrayBuffer | null> | null =
  typeof window !== 'undefined'
    ? fetch('/bowl-low.wav')
        .then((r) => r.arrayBuffer() as Promise<ArrayBuffer>)
        .catch(() => null)
    : null;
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

// 浏览器端预先拉取当前所选音色，避免首敲延迟
if (typeof window !== 'undefined') {
  void fetchVoiceData(loadSettings().soundVoice);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && audioCtx) {
      try { audioCtx.close(); } catch {}
      audioCtx = null;
      voiceBuffers.clear();
      chimeBuffer = null;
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
      chimeBuffer = null;
    }
    if (!audioCtx) {
      audioCtx = new Ctor();
      const activeVoice = loadSettings().soundVoice;
      void decodeVoice(audioCtx, activeVoice);
      // 钵音也提前解码好，别等莲花出现那一下才现拉现解，弱网时会没声。
      chimeDataPromise
        ?.then((buf) => (buf && audioCtx ? audioCtx.decodeAudioData(buf.slice(0)) : null))
        .then((decoded) => {
          if (decoded) chimeBuffer = decoded;
        })
        .catch(() => {
          chimeDataPromise = null;
        });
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

/** 预加载指定音色（设置页切换或打开面板时可调用）。 */
export function preloadWoodFishSound(voice?: FishSoundId): void {
  try {
    const id = resolveFishSound(voice ?? loadSettings().soundVoice);
    void fetchVoiceData(id);
  } catch {
    /* 静默 */
  }
}

/** 专注提醒未点掉时敲木鱼的声音：一声清亮的磬音，和木鱼声区分开。 */
export function playAttentionChime(): void {
  try {
    unlockIosAudioOnce();
    const ac = getAudioContext();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    if (chimeBuffer) {
      const src = ac.createBufferSource();
      const gain = ac.createGain();
      gain.gain.value = 0.55;
      src.buffer = chimeBuffer;
      src.connect(gain).connect(ac.destination);
      src.start();
      return;
    }
    // 首次加载失败（弱网/离线）时 promise 为 null：这里补一次拉取，避免从此永远没声。
    if (!chimeDataPromise && typeof window !== 'undefined') {
      chimeDataPromise = fetch('/bowl-low.wav')
        .then((r) => r.arrayBuffer() as Promise<ArrayBuffer>)
        .catch(() => null);
    }
    if (chimeDataPromise) {
      chimeDataPromise
        .then((buf) => (buf && ac.state !== 'closed' ? ac.decodeAudioData(buf.slice(0)) : null))
        .then((decoded) => {
          if (!decoded) {
            chimeDataPromise = null;
            return;
          }
          chimeBuffer = decoded;
          if (ac.state === 'closed') return;
          const src = ac.createBufferSource();
          const gain = ac.createGain();
          gain.gain.value = 0.55;
          src.buffer = decoded;
          src.connect(gain).connect(ac.destination);
          src.start();
        })
        .catch(() => {
          chimeDataPromise = null;
        });
    }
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
