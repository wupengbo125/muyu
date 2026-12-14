import { NextRequest, NextResponse } from 'next/server';
import { currentOwner, jsonError } from '@/lib/http';
import { getEnv } from '@/lib/runtime';
import { createChantLedger } from '@/lib/chant-ledger';

/** 西游统计：壳静态化后由客户端拉取，未登录 401（middleware 统一挡）。 */
export async function GET(req: NextRequest) {
  const owner = await currentOwner(req);
  if (!owner) return jsonError('未登录', 401);
  const timeZone = req.nextUrl.searchParams.get('timeZone') || 'Asia/Shanghai';
  const summary = await createChantLedger({ db: getEnv().DB }).getJourneySummary(owner, timeZone);
  return NextResponse.json(summary);
}
