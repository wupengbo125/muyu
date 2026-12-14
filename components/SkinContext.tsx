'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { readCache } from '@/lib/cache';
import type { JourneyStats } from '@/lib/journey-stats';
import { JOURNEY_UPDATED_EVENT } from '@/lib/journey-sync';
import type { FishSkin, FishSkinId } from '@/lib/fish-skins';
import { SkinStore, type SkinStoreSnapshot } from '@/lib/skins/store';

interface SkinContextValue extends SkinStoreSnapshot {
  selectSkin: (id: FishSkinId | string) => boolean;
  syncJourney: (stats: JourneyStats, options?: { recordPending?: boolean }) => FishSkin | null;
  acknowledgeUnlock: (equip?: boolean) => void;
  refreshSkinEvents: () => Promise<void>;
  resetAccount: () => void;
}

const SkinContext = createContext<SkinContextValue | null>(null);

export function SkinProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<SkinStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = new SkinStore();
  }
  const [snapshot, setSnapshot] = useState<SkinStoreSnapshot>(() => storeRef.current!.getSnapshot());

  useEffect(() => {
    const store = new SkinStore({
      storage: window.localStorage,
      initialJourney: readCache<JourneyStats>('journey'),
    });
    storeRef.current = store;
    setSnapshot(store.getSnapshot());
    const unsubscribe = store.subscribe(setSnapshot);
    void store.refreshEvents();

    const onJourneyUpdated = (event: Event) => {
      const detail = (event as CustomEvent<JourneyStats>).detail;
      if (detail && typeof detail.seconds === 'number') {
        store.syncJourney(detail);
      }
    };
    window.addEventListener(JOURNEY_UPDATED_EVENT, onJourneyUpdated);
    return () => {
      unsubscribe();
      window.removeEventListener(JOURNEY_UPDATED_EVENT, onJourneyUpdated);
    };
  }, []);

  const selectSkin = useCallback((id: FishSkinId | string) => storeRef.current?.selectSkin(id) ?? false, []);
  const syncJourney = useCallback(
    (stats: JourneyStats, options?: { recordPending?: boolean }) =>
      storeRef.current?.syncJourney(stats, options) ?? null,
    [],
  );
  const acknowledgeUnlock = useCallback((equip = false) => {
    storeRef.current?.acknowledgeUnlock(equip);
  }, []);
  const refreshSkinEvents = useCallback(async () => {
    await storeRef.current?.refreshEvents();
  }, []);
  const resetAccount = useCallback(() => {
    storeRef.current?.reset();
  }, []);

  const value = useMemo<SkinContextValue>(
    () => ({
      ...snapshot,
      selectSkin,
      syncJourney,
      acknowledgeUnlock,
      refreshSkinEvents,
      resetAccount,
    }),
    [snapshot, selectSkin, syncJourney, acknowledgeUnlock, refreshSkinEvents, resetAccount],
  );

  return <SkinContext.Provider value={value}>{children}</SkinContext.Provider>;
}

export function useSkin(): SkinContextValue {
  const ctx = useContext(SkinContext);
  if (!ctx) {
    throw new Error('useSkin must be used within SkinProvider');
  }
  return ctx;
}
