'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { readCache, writeCache } from '@/lib/cache';
import { applyServerSnapshot, type CounterState } from '@/lib/counter-store';
import { dateKey, msUntilNextDay } from '@/lib/time';
import { captionAt, parsePrompts } from '@/lib/caption';
import { defaultSettings, loadSettings, type Settings } from '@/lib/settings';
import {
  playWoodFish,
  prefersReducedMotion,
  shouldPlaySound,
  shouldVibrate,
  vibrateShort,
} from '@/lib/sound';
import type { Counter } from '@/lib/types';
import type { CaptionData } from './Caption';

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : '操作失败';
}

function nextCaptionText(counter: Counter, beat: number): string {
  return captionAt(parsePrompts(counter.prompts ?? ''), counter.caption || counter.name, beat - 1);
}

/** 念诵页数据与感官反馈：负责服务端计数器快照、跨零点刷新与敲击音效/弹幕反馈。 */
export function useChant() {
  const [counters, setCounters] = useState<Counter[]>([]);
  const [states, setStates] = useState<Record<string, CounterState>>({});
  const [caption, setCaption] = useState<CaptionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const statesRef = useRef<Record<string, CounterState>>({});
  const settingsRef = useRef<Settings>(defaultSettings());
  const refreshSequence = useRef(0);
  const captionToken = useRef(0);

  function commitStates(next: Record<string, CounterState>) {
    statesRef.current = next;
    setStates(next);
  }

  async function refreshCounts(): Promise<void> {
    const sequence = ++refreshSequence.current;
    const { counters: list } = await api.listCounters();
    if (sequence !== refreshSequence.current) return;
    setCounters(list);
    const date = dateKey(new Date(), loadSettings().timeZone);
    const next = { ...statesRef.current };
    for (const counter of list) {
      const state = applyServerSnapshot(next[counter.id], counter, date, true, false);
      if (state) next[counter.id] = state;
    }
    commitStates(next);
    writeCache('counters', list);
  }

  useEffect(() => {
    const s = loadSettings();
    settingsRef.current = s;
    const cached = readCache<Counter[]>('counters');
    if (cached && cached.length) {
      setCounters(cached);
      const today = dateKey(new Date(), s.timeZone);
      const warm = { ...statesRef.current };
      for (const counter of cached) {
        const state = applyServerSnapshot(warm[counter.id], counter, today, true, false);
        if (state) warm[counter.id] = state;
      }
      commitStates(warm);
      setLoading(false);
    }
    void refreshCounts()
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let midnightTimer: ReturnType<typeof setTimeout>;
    const armMidnight = () => {
      midnightTimer = setTimeout(() => {
        void refreshCounts().catch(() => undefined);
        armMidnight();
      }, msUntilNextDay(new Date(), settingsRef.current.timeZone));
    };
    armMidnight();
    return () => { clearTimeout(midnightTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function feedbackTap(counter: Counter, extra = 0) {
    settingsRef.current = loadSettings();
    captionToken.current += 1;
    setCaption({
      text: nextCaptionText(counter, extra),
      durationMs: settingsRef.current.captionMs,
      token: captionToken.current,
    });
    const globalOn = settingsRef.current.soundEnabled;
    const reduced = prefersReducedMotion();
    if (shouldPlaySound(globalOn)) playWoodFish(settingsRef.current.soundVoice);
    if (shouldVibrate(globalOn, reduced)) vibrateShort(reduced);
  }

  return { counters, states, caption, loading, error, feedbackTap, refreshCounts };
}
