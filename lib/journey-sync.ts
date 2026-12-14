import { clientTransport } from './client-transport';
import type { JourneyStats } from './journey-stats';
import { loadSettings } from './settings';

export const JOURNEY_UPDATED_EVENT = 'muyu:journey-updated';

export function publishJourneyStats(stats: JourneyStats): void {
  clientTransport.writeCache('journey', stats);
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<JourneyStats>(JOURNEY_UPDATED_EVENT, { detail: stats }));
}

/**
 * 静默同步西游修行统计：显式使用 authMode: 'silent'，
 * 遇到 401 或网络错误时只返回 null，防止匿名访问 /discover 时被踢出。
 */
export async function refreshJourneyStats(): Promise<JourneyStats | null> {
  if (typeof window === 'undefined') return null;
  try {
    const tz = loadSettings().timeZone;
    const data = await clientTransport.request<JourneyStats>(`/api/journey?timeZone=${encodeURIComponent(tz)}`, { authMode: 'silent' });
    if (!data || typeof data.seconds !== 'number') return null;
    publishJourneyStats(data);
    return data;
  } catch {
    return null;
  }
}
