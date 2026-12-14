'use client';

import { useEffect, type CSSProperties } from 'react';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import { hasSkinStageEffect, skinTierKey, skinUnlockTarget } from '@/lib/fish-skins';
import { JOURNEY_LEVELS } from '@/lib/journey';
import { refreshJourneyStats } from '@/lib/journey-sync';
import { FishStageEffect } from './FishStageEffect';
import { useSkin } from './SkinContext';

export function SkinUnlockWatcher() {
  const pathname = usePathname();
  const { pendingUnlock, acknowledgeUnlock } = useSkin();

  useEffect(() => {
    if (pathname === '/journey' || pathname.startsWith('/discover')) return;
    void refreshJourneyStats();
  }, [pathname]);

  const visible = Boolean(pendingUnlock) && pathname !== '/journey';

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') acknowledgeUnlock(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, acknowledgeUnlock]);

  if (!visible || !pendingUnlock) return null;

  const target = skinUnlockTarget(pendingUnlock.skin, pendingUnlock.seed);
  const levelName = JOURNEY_LEVELS[target.level - 1]?.name;
  const tierKey = skinTierKey(pendingUnlock.skin.tier);
  const hasFx = hasSkinStageEffect(pendingUnlock.skin);
  const cardStyle = pendingUnlock.skin.scene
    ? ({
        '--skin-accent': pendingUnlock.skin.scene.accent,
        '--skin-accent-soft': pendingUnlock.skin.scene.accentSoft,
      } as CSSProperties)
    : undefined;

  return (
    <div
      className="skin-unlock-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="解锁新木鱼"
      onClick={() => acknowledgeUnlock(false)}
    >
      <div
        className="skin-unlock-card"
        data-tier={tierKey}
        style={cardStyle}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="skin-unlock-close"
          aria-label="关闭"
          onClick={() => acknowledgeUnlock(false)}
        >
          <X size={18} />
        </button>

        <p className="skin-unlock-kicker">
          {target.round > 1 ? `第 ${target.round} 轮 · 第 ${target.level} 关` : `第 ${target.level} 关`}
          {levelName ? ` · ${levelName}` : ''} 已通关
        </p>

        <div className="skin-unlock-preview" data-has-fx={hasFx ? 'true' : 'false'}>
          <FishStageEffect skin={pendingUnlock.skin} compact />
          <img src={pendingUnlock.skin.src} width={112} height={112} alt="" className="skin-unlock-preview-fish" />
        </div>

        <div className="skin-unlock-meta">
          <span className="skin-tier" data-tier={tierKey}>{pendingUnlock.skin.tier}</span>
          {hasFx && <span className="skin-scene-tag">专属光波</span>}
          <span className="skin-unlock-name">{pendingUnlock.skin.name}</span>
        </div>

        <h2 className="skin-unlock-title">解锁到新的章节，是否启用新的木鱼？</h2>

        <div className="skin-unlock-actions">
          <button type="button" className="primary-button" onClick={() => acknowledgeUnlock(true)}>
            启用新的木鱼
          </button>
          <button type="button" className="secondary-button" onClick={() => acknowledgeUnlock(false)}>
            暂不更换
          </button>
        </div>
      </div>
    </div>
  );
}
