import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getEnv } from '@/lib/runtime';
import { currentOwner, jsonError, readJson } from '@/lib/http';
import { ChantLedgerError, createChantLedger } from '@/lib/chant-ledger';

const TapBody = z.object({
  event_id: z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/),
  delta: z.number().int().min(1).max(10000).default(1),
  /** 本批真实念诵秒数（次数模式按时长记账用，和声数分开）。 */
  seconds: z.number().int().min(1).max(86400).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const owner = await currentOwner(req);
  if (!owner) return jsonError('未登录', 401);
  const { id } = await params;
  const parsed = TapBody.safeParse(await readJson(req));
  if (!parsed.success) return jsonError('输入无效', 400);
  try {
    const ledger = createChantLedger({ db: getEnv().DB });
    const result = await ledger.recordTaps(owner, id, parsed.data);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ChantLedgerError) return jsonError(error.message, error.status);
    return jsonError('上报失败', 500);
  }
}
