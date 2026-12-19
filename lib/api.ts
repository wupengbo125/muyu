import type { JourneyStats } from './journey-stats';
import { clientTransport } from './client-transport';
import { loadSettings } from './settings';
import type { Counter } from './types';

export const api = {
  me(): Promise<{ authenticated: boolean; isAdmin?: boolean }> {
    return clientTransport.request('/api/auth/me');
  },
  journeyStats(timeZone?: string): Promise<JourneyStats> {
    const tz = timeZone || loadSettings().timeZone;
    return clientTransport.request(`/api/journey?timeZone=${encodeURIComponent(tz)}`);
  },
  logout(): Promise<{ ok: boolean }> {
    return clientTransport.request('/api/auth/logout', { method: 'POST' });
  },
  listCounters(): Promise<{ counters: Counter[] }> {
    return clientTransport.request('/api/counters');
  },
};
