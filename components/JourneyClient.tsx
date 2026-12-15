'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Check, Crown, Lock, Moon, Sparkles, Star, Sun, X } from 'lucide-react';
import { api } from '@/lib/api';
import { readCache } from '@/lib/cache';
import {
  getRoundTreasureSkins,
  hasSkinStageEffect,
  skinTierKey,
  type FishSkin,
} from '@/lib/fish-skins';
import { useSkin } from './SkinContext';
import { JOURNEY_LEVELS, JOURNEY_TARGETS, journeyState, hm, levelAtTotalCleared } from '@/lib/journey';
import { journeyRank } from '@/lib/journey-rank';
import { publishJourneyStats } from '@/lib/journey-sync';
import type { JourneyStats } from '@/lib/journey-stats';
import { FishStageEffect } from './FishStageEffect';
import styles from './JourneyPages.module.css';

export function JourneyClient() {
  const { selectSkin, syncJourney, pendingUnlock, acknowledgeUnlock } = useSkin();
  const pendingUnlockRef = useRef(pendingUnlock);
  pendingUnlockRef.current = pendingUnlock;
  const [stats, setStats] = useState<JourneyStats | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const cached = readCache<JourneyStats>('journey');
    if (cached) setStats((prev) => prev ?? cached);
    setLoadError(false);
    api.journeyStats()
      .then((next) => {
        if (!alive) return;
        setStats(next);
        setLoadError(false);
      })
      .catch(() => {
        if (alive) setLoadError(true);
      });
    return () => { alive = false; };
  }, [reloadTick]);
  // 壳是静态的，数据到了再画，避免闪一屏 0。所有 hooks 必须在提前返回之前。
  const seed = stats?.seed ?? 0;
  const state = journeyState((stats ?? { seconds: 0, week: 0, today: 0, month: 0 }).seconds);
  const [celebrating, setCelebrating] = useState<number | null>(null);
  const [unlockedSkin, setUnlockedSkin] = useState<FishSkin | null>(null);

  useEffect(() => {
    if (!stats) return;
    let rawPrevious: string | null = null;
    try { rawPrevious = window.localStorage.getItem('muyu:journey-cleared'); } catch {}
    if (rawPrevious === null) {
      try { window.localStorage.setItem('muyu:journey-cleared', String(state.totalCleared)); } catch {}
      syncJourney(stats, { recordPending: false });
      publishJourneyStats(stats);
      return;
    }
    const previous = Number(rawPrevious);
    if (!Number.isFinite(previous)) {
      try { window.localStorage.setItem('muyu:journey-cleared', String(state.totalCleared)); } catch {}
      syncJourney(stats, { recordPending: false });
      publishJourneyStats(stats);
      return;
    }
    if (state.totalCleared > previous) {
      try { window.localStorage.setItem('muyu:journey-cleared', String(state.totalCleared)); } catch {}
      const synced = syncJourney(stats, { recordPending: false });
      const pending = pendingUnlockRef.current;
      if (pending) acknowledgeUnlock(false);
      setUnlockedSkin(synced ?? pending?.skin ?? null);
      setCelebrating(state.totalCleared);
      publishJourneyStats(stats);
      return;
    }
    publishJourneyStats(stats);
  }, [stats, state.totalCleared, seed, syncJourney, acknowledgeUnlock]);

  useEffect(() => {
    if (!celebrating) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCelebrating(null);
        setUnlockedSkin(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [celebrating]);

  const closeCelebration = () => {
    setCelebrating(null);
    setUnlockedSkin(null);
  };

  if (!stats) {
    if (loadError) {
      return (
        <main className={`page ${styles.root}`}>
          <header className="page-header">
            <div><p className="eyebrow">修行里程</p><h1 className="page-title">西游取经</h1></div>
          </header>
          <div className="skeleton-list" role="alert">
            <div className="skeleton-card" style={{ gap: 12 }}>
              <p className="error-message">加载修行里程失败，请检查网络后重试。</p>
              <button type="button" className="primary-button" onClick={() => setReloadTick((n) => n + 1)}>
                重新加载
              </button>
            </div>
          </div>
        </main>
      );
    }
    return (
      <main className={`page ${styles.root}`} role="status" aria-label="正在载入">
        <header className="page-header">
          <div><p className="eyebrow">修行里程</p><h1 className="page-title">西游取经</h1></div>
        </header>
        <div className="skeleton-list">
          <div className="skeleton-card" style={{ gap: 14 }}>
            <div className="skeleton-bar" style={{ width: '100%', height: 180, borderRadius: 10 }} />
            <div className="skeleton-bar" style={{ width: '42%', height: 18 }} />
            <div className="skeleton-bar" style={{ width: '76%', height: 12 }} />
          </div>
          <div className="skeleton-card">
            <div className="skeleton-bar" style={{ width: '60%', height: 14 }} />
            <div className="skeleton-bar" style={{ width: '100%', height: 12 }} />
          </div>
        </div>
      </main>
    );
  }
  const rank = journeyRank(stats.seconds);
  const clearedInfo = celebrating ? levelAtTotalCleared(celebrating) : null;
  const roundTreasures = getRoundTreasureSkins(state.round, seed);
  const progress = Math.min(100, (state.currentDone / Math.max(1, state.currentTarget)) * 100);
  const hasRankIcons = rank.crown > 0 || rank.sun > 0 || rank.moon > 0 || rank.star > 0;
  const unlockedHasFx = unlockedSkin ? hasSkinStageEffect(unlockedSkin) : false;
  const unlockedTierKey = unlockedSkin ? skinTierKey(unlockedSkin.tier) : 'basic';

  return (
    <main className={`page ${styles.root}`}>
      <header className="page-header">
        <div><p className="eyebrow">修行里程</p><h1 className="page-title">西游取经</h1></div>
      </header>

      {(hasRankIcons || state.roundsCompleted > 0) && (
        <div className={styles.rank} aria-label="修行等级">
          {Array.from({ length: rank.crown }, (_, index) => <Crown key={`crown-${index}`} size={18} aria-hidden />)}
          {Array.from({ length: rank.sun }, (_, index) => <Sun key={`sun-${index}`} size={18} aria-hidden />)}
          {Array.from({ length: rank.moon }, (_, index) => <Moon key={`moon-${index}`} size={18} aria-hidden />)}
          {Array.from({ length: rank.star }, (_, index) => <Star key={`star-${index}`} size={18} aria-hidden />)}
          {state.roundsCompleted > 0 && <span className={styles.roundBadge}>第 {state.round} 轮</span>}
        </div>
      )}

      <section className={styles.hero}>
        <img className={styles.heroImage} src={state.current.image} alt="" />
        <div className={styles.heroBody}>
          <p className={styles.heroKicker}>
            {state.round > 1 ? `第 ${state.round} 轮 · 第 ${state.current.id} 关 / 40` : `第 ${state.current.id} 关 / 40`}
          </p>
          <h2 className={styles.heroTitle}>{state.current.name}</h2>
          <p className={styles.heroMeta}>{state.current.summary}</p>
        </div>
      </section>

      <div className={styles.progressBar} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} aria-label={`第 ${state.current.id} 关进度`}>
        <i style={{ width: `${progress}%` }} />
      </div>
      <div className={styles.progressRow}>
        <span>本关 {hm(state.currentDone)} / {hm(state.currentTarget)}</span>
        <span>{hrsPercent(state)}</span>
      </div>
      <p className={styles.remain}>
        累计修行 {hm(state.seconds)} · 距本关差 {hm(state.levelRemain)} · 距第 {state.roundsCompleted + 1} 颗星差 {hm(state.nextStarRemain)}
      </p>

      <section className={styles.stats} aria-label="修行统计">
        <div><span>今日</span><b>{hm(stats.today)}</b></div>
        <div><span>本周</span><b>{hm(stats.week)}</b></div>
        <div><span>本月</span><b>{hm(stats.month)}</b></div>
        <div><span>历史</span><b>{hm(stats.seconds)}</b></div>
        <div><span>本轮进度</span><b>{state.roundCleared} / 40</b></div>
      </section>

      <section aria-labelledby="route-title">
        <h2 id="route-title" className={styles.sectionTitle}>取经路线{state.round > 1 ? `（第 ${state.round} 轮）` : ''}</h2>
        <ol className={styles.route}>
          {JOURNEY_LEVELS.map((level, index) => {
            const done = index < state.roundCleared;
            const current = index === state.roundCleared;
            const treasure = roundTreasures.get(level.id);
            return <li key={level.id} className={`${styles.level} ${done ? styles.done : current ? styles.current : styles.locked}`}>
              <span className={styles.levelIndex}>{String(level.id).padStart(2, '0')}</span>
              <img className={styles.levelThumb} src={level.image} alt="" loading="lazy" />
              <div className={styles.grow}>
                <h3 className={styles.levelName}>
                  {level.name}
                  {treasure && (
                    done
                      ? <span className={styles.treasureDone}>已得 · {treasure.name}</span>
                      : <span className={styles.treasure}>含法器</span>
                  )}
                </h3>
                <p className={styles.levelSummary}>{level.summary}</p>
                <p className={styles.levelMeta}>{done ? '已圆满' : current ? `进行中 · 差 ${hm(Math.max(0, JOURNEY_TARGETS[index] - state.roundSeconds))}` : `本关 ${level.hours} 小时`}</p>
              </div>
              {done ? <Check size={17} className={styles.stateIcon} /> : current ? <Sparkles size={17} className={styles.stateIcon} /> : <Lock size={15} className={styles.lockIcon} />}
            </li>;
          })}
        </ol>
      </section>

      {clearedInfo && <div className={styles.overlay} onClick={closeCelebration} role="dialog" aria-modal="true" aria-label="通关">
        <div className={styles.celebration} onClick={(event) => event.stopPropagation()}>
          <button type="button" className={styles.close} aria-label="关闭" onClick={closeCelebration}><X size={18} /></button>
          <img className={styles.celebrationImage} src={clearedInfo.level.image} alt="" />
          <p className={styles.heroKicker}>
            {clearedInfo.round > 1 ? `第 ${clearedInfo.round} 轮 · 第 ${clearedInfo.level.id} 关已圆满` : `第 ${clearedInfo.level.id} 关已圆满`}
          </p>
          <h2 className={styles.celebrationTitle}>{clearedInfo.level.name}</h2>
          {clearedInfo.level.id === JOURNEY_LEVELS.length
            ? <p className={styles.celebrationText}>本轮真经已取，喜获新星！已开启第 {clearedInfo.round + 1} 轮取经</p>
            : <p className={styles.celebrationText}>下一关：{JOURNEY_LEVELS[clearedInfo.level.id]?.name} · {JOURNEY_LEVELS[clearedInfo.level.id]?.hours} 小时</p>}
          {unlockedSkin ? (
            <div className="px-4 pt-1">
              <div
                className="skin-unlock-preview"
                data-has-fx={unlockedHasFx ? 'true' : 'false'}
                style={unlockedSkin.scene ? ({
                  '--skin-accent': unlockedSkin.scene.accent,
                  '--skin-accent-soft': unlockedSkin.scene.accentSoft,
                } as CSSProperties) : undefined}
              >
                <FishStageEffect skin={unlockedSkin} compact />
                <img src={unlockedSkin.src} width={88} height={88} alt="" className="skin-unlock-preview-fish" />
              </div>
              <div className="skin-unlock-meta">
                <span className="skin-tier" data-tier={unlockedTierKey}>{unlockedSkin.tier}</span>
                {unlockedHasFx && <span className="skin-scene-tag">专属光波</span>}
                <span className="skin-unlock-name">{unlockedSkin.name}</span>
              </div>
              <p className="skin-unlock-title">解锁到新的章节，是否启用新的木鱼？</p>
              <div className="skin-unlock-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    selectSkin(unlockedSkin.id);
                    closeCelebration();
                  }}
                >
                  启用新的木鱼
                </button>
                <button type="button" className="secondary-button" onClick={closeCelebration}>
                  暂不更换
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="primary-button" onClick={closeCelebration}>继续</button>
          )}
        </div>
      </div>}
    </main>
  );
}

function hrsPercent(state: ReturnType<typeof journeyState>): string {
  const done = Math.round((state.currentDone / Math.max(1, state.currentTarget)) * 100);
  return `${done}%`;
}
