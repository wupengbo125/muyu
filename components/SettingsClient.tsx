'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { clearAccountLocalState } from '@/lib/account-storage';
import { siteName, siteSubtitle } from '@/lib/brand';
import { publishJourneyStats } from '@/lib/journey-sync';
import { AdminSkinEventsPanel } from './AdminSkinEventsPanel';
import { useSkin } from './SkinContext';
import { AppearanceSection } from './settings/AppearanceSection';
import { ChantPreferencesSection } from './settings/ChantPreferencesSection';
import { ProfileSection } from './settings/ProfileSection';
import { SkinGallerySection } from './settings/SkinGallerySection';

type SectionKey = 'profile' | 'skin' | 'theme' | 'palette' | 'sound' | 'caption' | 'autoTap' | 'attention' | 'timezone' | 'admin';

export function SettingsClient() {
  const router = useRouter();
  const { journeyStats, resetAccount } = useSkin();
  const [openKey, setOpenKey] = useState<SectionKey | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api.me()
      .then((data) => {
        if (alive && data.isAdmin) setIsAdmin(true);
      })
      .catch(() => {});

    api.journeyStats()
      .then((next) => {
        if (alive) publishJourneyStats(next);
      })
      .catch(() => {});

    return () => { alive = false; };
  }, []);

  const toggle = (key: SectionKey) => {
    setOpenKey((cur) => (cur === key ? null : key));
  };

  const logout = async () => {
    setBusy(true);
    try {
      await api.logout();
    } catch {
      /* 忽略，仍跳登录 */
    }
    clearAccountLocalState();
    resetAccount();
    router.push('/login');
    router.refresh();
  };

  return (
    <main className="page mine-page">
      <header className="page-header mine-header">
        <h1 className="page-title">我的</h1>
      </header>

      <ProfileSection
        open={openKey === 'profile'}
        onToggle={() => toggle('profile')}
        journeyStats={journeyStats}
      />

      <section className="mine-group" aria-label="外观与皮肤">
        <SkinGallerySection
          open={openKey === 'skin'}
          onToggle={() => toggle('skin')}
        />
        <AppearanceSection
          paletteOpen={openKey === 'palette'}
          themeOpen={openKey === 'theme'}
          onTogglePalette={() => toggle('palette')}
          onToggleTheme={() => toggle('theme')}
        />
      </section>

      <ChantPreferencesSection
        openKey={openKey}
        onToggle={(key) => toggle(key)}
      />

      {isAdmin && (
        <AdminSkinEventsPanel
          open={openKey === 'admin'}
          onToggle={() => toggle('admin')}
        />
      )}

      <button
        type="button"
        onClick={() => void logout()}
        disabled={busy}
        className="mine-logout"
      >
        退出登录
      </button>

      <footer className="mine-footer">
        <p>{siteName} · {siteSubtitle}</p>
      </footer>
    </main>
  );
}
