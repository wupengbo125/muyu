'use client';

import { useEffect } from 'react';

/** 注册 Service Worker：整页离线可用。只在生产构建注册，开发时不掺和。 */
export function RegisterSW() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
  }, []);
  return null;
}
