import type { D1Database } from './db';
import { createChantLedger, type JourneyStats } from './chant-ledger';

export type { JourneyStats };

export function journeyStats(db: D1Database, owner: string, timeZone = 'Asia/Shanghai'): Promise<JourneyStats> {
  return createChantLedger({ db }).getJourneyStats(owner, timeZone);
}
