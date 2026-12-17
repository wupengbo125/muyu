'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Plus, Volume2, VolumeX } from 'lucide-react';
import { createState } from '@/lib/counter-store';
import { storageNamespace } from '@/lib/brand';
import { hasSkinStageEffect, skinTierKey } from '@/lib/fish-skins';
import { useSkin } from './SkinContext';
import { refreshJourneyStats } from '@/lib/journey-sync';
import { AUTO_TAP_DEFAULT_SECONDS, loadSettings, saveSettings } from '@/lib/settings';
import {
  ATTENTION_HINT_LIMIT,
  readAttentionHintCount,
  recordAttentionHintDismissal,
  shouldShowAttentionHint,
} from '@/lib/attention';
import { ChantEngine, type ChantSnapshot } from '@/lib/chant-engine';
import { sendChantReportHttp } from '@/lib/chant-report';
import { playAttentionChime } from '@/lib/sound';
import { Caption } from './Caption';
import { FishStageEffect } from './FishStageEffect';
import { WoodenFish } from './WoodenFish';
import { ChantCounts } from './ChantCounts';
import { useChant } from './useChant';

// 莲花只出现在木鱼周围的空白处，每次随机，防止肌肉记忆直接点掉。
const ATTENTION_SPOTS: ReadonlyArray<{
  top: string;
  left: string;
  align: 'left' | 'center' | 'right';
  vAlign: 'bottom' | 'top';
}> = [
  { top: '8%', left: '10%', align: 'left', vAlign: 'bottom' },
  { top: '6%', left: '50%', align: 'center', vAlign: 'bottom' },
  { top: '10%', left: '82%', align: 'right', vAlign: 'bottom' },
  { top: '46%', left: '5%', align: 'left', vAlign: 'bottom' },
  { top: '46%', left: '88%', align: 'right', vAlign: 'bottom' },
  { top: '78%', left: '12%', align: 'left', vAlign: 'top' },
  { top: '82%', left: '48%', align: 'center', vAlign: 'top' },
  { top: '76%', left: '80%', align: 'right', vAlign: 'top' },
];

// 时间模式统一按整分钟展示，不带冒号：本次 X 分，今日/累计 X 分（满 60 分进成 X 时 X 分）。
function mins(seconds: number): string {
  return `${Math.floor(Math.max(0, seconds) / 60)} 分`;
}

function hm(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds / 60));
  const hours = Math.floor(total / 60);
  return hours > 0 ? `${hours} 时 ${total % 60} 分` : `${total} 分`;
}

const INITIAL_SNAPSHOT: ChantSnapshot = {
  taps: 0,
  paused: true,
  sessionSeconds: 0,
  attentionActive: false,
  attentionSpot: 0,
  syncError: '',
  pending: {},
};

export function ChantClient() {
  const { counters, states, caption, loading, error, feedbackTap, refreshCounts } = useChant();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [autoTapEnabled, setAutoTapEnabled] = useState(false);
  const [autoTapSeconds, setAutoTapSeconds] = useState(AUTO_TAP_DEFAULT_SECONDS);
  const [autoTapRunning, setAutoTapRunning] = useState(false);
  const [autoPulseToken, setAutoPulseToken] = useState(0);
  const [attentionHintCount, setAttentionHintCount] = useState(ATTENTION_HINT_LIMIT);
  const [snapshot, setSnapshot] = useState<ChantSnapshot>(INITIAL_SNAPSHOT);
  const { activeSkin, activeSkinId } = useSkin();
  const engineRef = useRef<ChantEngine | null>(null);

  useEffect(() => {
    const loaded = loadSettings();
    setSoundEnabled(loaded.soundEnabled);
    setAutoTapEnabled(loaded.autoTapEnabled);
    setAutoTapSeconds(loaded.autoTapSeconds);
    setAttentionHintCount(readAttentionHintCount(window.localStorage));
    const requested = new URLSearchParams(window.location.search).get('counter');
    try {
      const recent = localStorage.getItem(`${storageNamespace}:selected-counter`);
      setSelectedId(requested || recent);
      if (requested) localStorage.setItem(`${storageNamespace}:selected-counter`, requested);
    } catch {
      setSelectedId(requested);
    }
  }, []);

  useEffect(() => {
    const engine = new ChantEngine({
      storage: window.localStorage,
      storageKey: `${storageNamespace}:pending-chant-reports`,
      transport: {
        sendReport: sendChantReportHttp,
        onConfirmed: async () => {
          await refreshCounts();
          void refreshJourneyStats();
        },
      },
    });
    engineRef.current = engine;
    setSnapshot(engine.getSnapshot());
    const unsubscribe = engine.subscribe(setSnapshot);
    void engine.flush();

    const leaving = (event: BeforeUnloadEvent) => {
      if (engine.hasPending()) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const onPageHide = () => {
      setAutoTapRunning(false);
      engine.discard();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setAutoTapRunning(false);
        engine.discard();
      } else {
        void refreshCounts().catch(() => undefined);
        void engine.flush();
      }
    };
    const timer = setInterval(() => engine.tick(), 500);

    window.addEventListener('beforeunload', leaving);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      unsubscribe();
      engine.dispose();
      engineRef.current = null;
      window.removeEventListener('beforeunload', leaving);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selected = counters.find((counter) => counter.id === selectedId) ?? counters[0];
  const state = selected ? states[selected.id] ?? createState('') : null;

  const currentSettings = loadSettings();
  const isTime = selected?.target_kind === 'time';
  const idleSeconds = Math.min(60, Math.max(1, selected?.idle_seconds ?? 10));
  const minSeconds = Math.max(60, selected?.min_seconds ?? 300);
  const tapBatch = Math.max(1, selected?.min_seconds ?? 100);
  const threshold = isTime ? minSeconds : tapBatch;

  useEffect(() => {
    engineRef.current?.configure({
      counterId: selected?.id ?? null,
      isTime: Boolean(isTime),
      idleSeconds,
      threshold,
      timeZone: currentSettings.timeZone,
      attentionEnabled: currentSettings.attentionEnabled,
    });
  }, [selected?.id, isTime, idleSeconds, threshold, currentSettings.timeZone, currentSettings.attentionEnabled]);

  const performTap = () => {
    if (!selected) return;
    const outcome = engineRef.current?.tap();
    if (!outcome || outcome.kind === 'ignored') return;
    if (outcome.kind === 'attention-chime') {
      if (outcome.shouldChime) playAttentionChime();
      return;
    }
    feedbackTap(selected, outcome.taps);
  };

  const performTapRef = useRef(performTap);
  performTapRef.current = performTap;

  // 切换发愿或关闭自动敲击开关时停止当前自动敲击
  useEffect(() => {
    setAutoTapRunning(false);
  }, [selected?.id, autoTapEnabled]);

  // 自动敲击主循环：按设置间隔（2–10 秒）自动敲击并触发木鱼涟漪动画
  useEffect(() => {
    if (!autoTapEnabled || !autoTapRunning || !selected) return;
    const id = window.setInterval(() => {
      performTapRef.current();
      setAutoPulseToken((n) => n + 1);
    }, autoTapSeconds * 1000);
    return () => window.clearInterval(id);
  }, [autoTapEnabled, autoTapRunning, autoTapSeconds, selected]);

  // 自动敲击运行期间尝试申请 Screen Wake Lock，支持该 API 的手机浏览器可保持常亮
  useEffect(() => {
    if (!autoTapRunning) return;
    let sentinel: { release: () => Promise<void> } | null = null;
    let cancelled = false;
    const wakeLock = (navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    }).wakeLock;
    if (wakeLock?.request) {
      void wakeLock.request('screen').then((s) => {
        if (cancelled) {
          void s.release().catch(() => {});
        } else {
          sentinel = s;
        }
      }).catch(() => {});
    }
    return () => {
      cancelled = true;
      if (sentinel) void sentinel.release().catch(() => {});
    };
  }, [autoTapRunning]);

  const pendingExtra = engineRef.current?.pendingFor(selected?.id) ?? 0;
  const shownToday = (state?.today ?? 0) + pendingExtra;
  const shownTotal = (state?.total ?? 0) + pendingExtra;

  const toggleSound = () => {
    const next = !soundEnabled;
    saveSettings({ ...loadSettings(), soundEnabled: next });
    setSoundEnabled(next);
  };

  const hasStageFx = hasSkinStageEffect(activeSkin);
  const tierKey = skinTierKey(activeSkin.tier);
  const skinStyle = activeSkin.scene
    ? ({
        '--skin-accent': activeSkin.scene.accent,
        '--skin-accent-soft': activeSkin.scene.accentSoft,
      } as CSSProperties)
    : undefined;

  return (
    <main
      className="page chant-page"
      data-skin-tier={tierKey}
      style={skinStyle}
    >
      <header className="chant-header">
        <span className="chant-brand flex items-center gap-2">
          <img src={activeSkin.src} width={40} height={40} alt="" />
          <span>{selected?.title || ''}</span>
          {hasStageFx && (
            <span className="skin-tier" data-tier={tierKey}>{activeSkin.tier}</span>
          )}
        </span>
        <button type="button" className="icon-button" onClick={toggleSound}
          aria-label={soundEnabled ? '关闭全部音效' : '开启全局音效'}
          title={soundEnabled ? '关闭全部音效' : '开启全局音效'} aria-pressed={!soundEnabled}>
          {soundEnabled ? <Volume2 size={21} /> : <VolumeX size={21} />}
        </button>
      </header>

      {(error || snapshot.syncError) && <div className="chant-notice"><p className="error-message" role="alert">{error || snapshot.syncError}</p></div>}

      {loading ? <div className="empty-state loading-state" role="status"><img src="/wooden-fish.png" alt="" className="loading-fish" />正在载入</div> : !selected ? (
        <div className="empty-state">
          <div className="fish-stage"><WoodenFish disabled onTap={() => undefined} /></div>
          <h1 className="page-title text-ink">从一个发愿开始</h1>
          <Link className="primary-button" href="/practices"><Plus size={18} />创建发愿</Link>
        </div>
      ) : (
        <div className="chant-center">
          <div className="fish-stage" data-has-fx={activeSkin.scene ? 'true' : 'false'}>
            <FishStageEffect skin={activeSkin} />
            <div className="chant-caption" aria-live="off">
              {caption && <Caption key={caption.token} data={caption} />}
            </div>
            {snapshot.attentionActive && (() => {
              const spot = ATTENTION_SPOTS[snapshot.attentionSpot % ATTENTION_SPOTS.length];
              const showHint = shouldShowAttentionHint(attentionHintCount);
              return (
                <button
                  type="button"
                  className="attention-dot"
                  style={{ top: spot.top, left: spot.left }}
                  aria-label="点击这里继续"
                  onClick={() => {
                    engineRef.current?.dismissAttention();
                    if (showHint) {
                      setAttentionHintCount(recordAttentionHintDismissal(window.localStorage));
                    }
                  }}
                >
                  <span className="attention-lotus"><img src="/lotus.png" width={26} height={26} alt="" draggable={false} /></span>
                  {showHint && (
                    <span className="attention-hint" data-align={spot.align} data-valign={spot.vAlign}>点击这里继续</span>
                  )}
                </button>
              );
            })()}
            <WoodenFish
              skinId={activeSkinId}
              autoPulseToken={autoPulseToken}
              onTap={() => {
                if (autoTapEnabled) {
                  if (autoTapRunning) {
                    setAutoTapRunning(false);
                    return;
                  }
                  performTap();
                  setAutoTapRunning(true);
                  return;
                }
                performTap();
              }}
            />
          </div>
          {isTime ? (
            <ChantCounts
              main={mins(snapshot.sessionSeconds)}
              today={hm(shownToday)}
              total={hm(shownTotal)}
              paused={snapshot.paused}
              progress={(selected.target_seconds ?? 0) > 0 ? Math.min(100, Math.max(0, ((shownTotal - (selected.rounds_done ?? 0) * (selected.target_seconds ?? 0)) / (selected.target_seconds ?? 1)) * 100)) : null}
            />
          ) : (
            <ChantCounts
              main={snapshot.taps.toLocaleString()}
              today={shownToday.toLocaleString()}
              total={shownTotal.toLocaleString()}
              unit=" 声"
              paused={snapshot.paused}
              progress={selected.target ? Math.min(100, Math.max(0, ((shownTotal - (selected.rounds_done ?? 0) * selected.target) / selected.target) * 100)) : null}
            />
          )}
          {autoTapEnabled && (
            <p className="chant-auto-status" role="status" aria-live="polite">
              {autoTapRunning ? `自动敲击中（每 ${autoTapSeconds} 秒） · 轻点木鱼停止` : `自动敲击已开（每 ${autoTapSeconds} 秒） · 轻点木鱼开始`}
            </p>
          )}
        </div>
      )}
    </main>
  );
}