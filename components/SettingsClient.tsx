'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

const SWIPE_CLOSE_THRESHOLD = 72;

export function SettingsClient() {
  const router = useRouter();
  const { journeyStats, resetAccount } = useSkin();
  const [openKey, setOpenKey] = useState<SectionKey | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [logoutSheetOpen, setLogoutSheetOpen] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const mountedRef = useRef(true);
  const logoutTriggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);
  const dragStartYRef = useRef<number | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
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

    return () => {
      alive = false;
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!logoutSheetOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        logoutTriggerRef.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cancelButtonRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!busy) setLogoutSheetOpen(false);
        return;
      }
      if (e.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !dialog.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialog.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [logoutSheetOpen, busy]);

  const toggle = (key: SectionKey) => {
    setOpenKey((cur) => (cur === key ? null : key));
  };

  const resetDrag = () => {
    dragStartYRef.current = null;
    dragPointerIdRef.current = null;
    setIsDragging(false);
    setDragY(0);
  };

  const closeSheet = () => {
    if (busy) return;
    resetDrag();
    setLogoutSheetOpen(false);
  };

  const onSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (busy) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dragStartYRef.current = e.clientY;
    dragPointerIdRef.current = e.pointerId;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 忽略不支持指针捕获的环境 */
    }
  };

  const onSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId || dragStartYRef.current === null) return;
    const delta = Math.max(0, e.clientY - dragStartYRef.current);
    setDragY(delta);
  };

  const onSheetPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    const delta = dragStartYRef.current === null ? 0 : Math.max(0, e.clientY - dragStartYRef.current);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* 忽略 */
    }
    resetDrag();
    if (delta >= SWIPE_CLOSE_THRESHOLD && !busy) {
      setLogoutSheetOpen(false);
    }
  };

  const logout = async () => {
    if (busy) return;
    setBusy(true);
    try {
      try {
        await api.logout();
      } catch {
        /* 忽略接口失败，仍清除本地状态并跳转登录 */
      }
      clearAccountLocalState();
      resetAccount();
      router.push('/login');
      router.refresh();
    } catch {
      /* 防止 router.push / reset 异常导致 busy 永久卡死 */
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const logoutSheet = logoutSheetOpen && typeof document !== 'undefined'
    ? createPortal(
      <>
        <div
          className="settings-sheet-scrim"
          aria-hidden="true"
          onClick={closeSheet}
        />
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-confirm-title"
          className="settings-sheet"
          data-dragging={isDragging ? 'true' : undefined}
          style={dragY > 0 ? { transform: `translate(-50%, ${dragY}px)` } : undefined}
          onPointerDown={onSheetPointerDown}
          onPointerMove={onSheetPointerMove}
          onPointerUp={onSheetPointerEnd}
          onPointerCancel={onSheetPointerEnd}
        >
          <div className="settings-sheet-handle" aria-hidden="true">
            <div className="settings-sheet-grab" />
          </div>
          <div className="settings-sheet-body settings-confirm-body">
            <h2 id="logout-confirm-title" className="settings-confirm-title">确认退出登录？</h2>
            <p className="settings-confirm-desc">退出后将清除本机登录状态，并返回登录页。</p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void logout()}
              className="settings-confirm-btn settings-confirm-danger"
            >
              {busy ? '正在退出…' : '退出登录'}
            </button>
            <button
              ref={cancelButtonRef}
              type="button"
              disabled={busy}
              onClick={closeSheet}
              className="settings-confirm-btn settings-confirm-cancel"
            >
              取消
            </button>
          </div>
        </div>
      </>,
      document.body,
    )
    : null;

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
        ref={logoutTriggerRef}
        type="button"
        onClick={() => setLogoutSheetOpen(true)}
        disabled={busy}
        className="mine-logout"
      >
        退出登录
      </button>

      {logoutSheet}

      <footer className="mine-footer">
        <p>{siteName} · {siteSubtitle}</p>
      </footer>
    </main>
  );
}
