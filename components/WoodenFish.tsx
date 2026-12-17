'use client';

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import {
  getFishSkin,
  hasSkinStageEffect,
  skinTierKey,
  type FishSkinEffect,
  type FishSkinId,
} from '@/lib/fish-skins';
import { useSkin } from './SkinContext';

interface Ripple {
  id: number;
}

const TAP_COOLDOWN_MS = 250;

const SPARK_COUNT: Record<FishSkinEffect, number> = {
  glow: 0,
  mandala: 6,
  incense: 4,
  dunhuang: 6,
  aurora: 6,
  astral: 6,
  sunburst: 8,
  lotus: 6,
  prism: 8,
};

export function WoodenFish({ onTap, disabled, skinId, autoPulseToken = 0 }: { onTap: () => void; disabled?: boolean; skinId?: FishSkinId; autoPulseToken?: number }) {
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const [pressed, setPressed] = useState(false);
  const seq = useRef(0);
  const lastTapAt = useRef(0);
  const pressTimer = useRef<number | null>(null);
  const { activeSkin } = useSkin();

  useEffect(() => {
    return () => {
      if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    };
  }, []);

  const playTapVisual = () => {
    setPressed(true);
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null;
      setPressed(false);
    }, 115);
    const id = ++seq.current;
    setRipples((r) => [...r, { id }]);
    window.setTimeout(() => setRipples((r) => r.filter((x) => x.id !== id)), 880);
  };

  useEffect(() => {
    if (autoPulseToken > 0) playTapVisual();
  }, [autoPulseToken]);

  const triggerTap = () => {
    if (disabled) return;
    const now = performance.now();
    if (now - lastTapAt.current < TAP_COOLDOWN_MS) return;
    lastTapAt.current = now;
    onTap();
    playTapVisual();
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    triggerTap();
  };

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    // 指针/触控已在 pointerdown 立即触发；此处仅保留键盘（回车/空格，detail === 0）触发。
    if (event.detail !== 0) return;
    triggerTap();
  };

  const currentSkin = skinId ? getFishSkin(skinId) : activeSkin;
  const tierKey = skinTierKey(currentSkin.tier);
  const hasTapFx = hasSkinStageEffect(currentSkin);
  const effect: FishSkinEffect = currentSkin.scene?.effect ?? 'glow';
  const sparkTotal = hasTapFx ? SPARK_COUNT[effect] : 0;
  const skinStyle = currentSkin.scene
    ? ({
        '--skin-accent': currentSkin.scene.accent,
        '--skin-accent-soft': currentSkin.scene.accentSoft,
      } as CSSProperties)
    : undefined;

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      disabled={disabled}
      aria-label="敲木鱼，念一声"
      className="wooden-fish"
      data-pressed={pressed ? 'true' : 'false'}
      data-skin-tier={tierKey}
      data-effect={effect}
      style={skinStyle}
    >
      {ripples.map((r) => (
        <span key={r.id} className="fish-ripple-wrap" data-effect={effect} aria-hidden="true">
          <span className="fish-ripple" />
          {hasTapFx && <span className="fish-ripple fish-ripple-echo" />}
          {effect === 'sunburst' && <span className="fish-ripple fish-ripple-third" />}
          {sparkTotal > 0 &&
            Array.from({ length: sparkTotal }, (_, idx) => {
              const base = (360 / sparkTotal) * idx;
              const jitter = ((r.id * 29 + idx * 17) % 28) - 14;
              return (
                <span
                  key={idx}
                  className="fish-tap-spark"
                  data-shape={effect}
                  style={{ '--spark-deg': `${base + jitter}deg`, '--spark-i': idx } as CSSProperties}
                />
              );
            })}
        </span>
      ))}
      <img src={currentSkin.src} width={720} height={720} alt="" draggable={false} />
    </button>
  );
}
