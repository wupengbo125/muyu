import type { JourneyStats } from './journey-stats';
import { clientTransport, TransportError } from './client-transport';
import { loadSettings } from './settings';
import type { Counter, ImageView } from './types';

export { TransportError as ApiError };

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
  listImages(counterId: string): Promise<{ images: ImageView[] }> {
    return clientTransport.request(`/api/images?counter_id=${encodeURIComponent(counterId)}`);
  },
  uploadImage(counterId: string, file: File): Promise<{ id: string; url: string }> {
    const form = new FormData();
    form.append('counter_id', counterId);
    form.append('file', file);
    return clientTransport.request('/api/images', { method: 'POST', body: form });
  },
  deleteImage(id: string): Promise<{ ok: boolean }> {
    return clientTransport.request(`/api/images/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};
