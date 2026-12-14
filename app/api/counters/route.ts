import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getEnv } from '@/lib/runtime';
import { currentOwner, jsonError, readJson } from '@/lib/http';
import { createChantLedger } from '@/lib/chant-ledger';

export async function GET(req: NextRequest) {
  const owner = await currentOwner(req);
  if (!owner) return jsonError('未登录', 401);
  try {
    const ledger = createChantLedger({ db: getEnv().DB });
    const counters = await ledger.listCounters(owner);
    return NextResponse.json({ counters });
  } catch {
    return jsonError('获取计数器失败', 500);
  }
}

const CreateBody = z.object({
  name: z.string().trim().min(1).max(60),
  caption: z.string().max(200).optional().default(''),
});

export async function POST(req: NextRequest) {
  const owner = await currentOwner(req);
  if (!owner) return jsonError('未登录', 401);
  const parsed = CreateBody.safeParse(await readJson(req));
  if (!parsed.success) return jsonError('输入无效：name 必填且不超过 60 字', 400);
  try {
    const ledger = createChantLedger({ db: getEnv().DB });
    const counter = await ledger.createCounter(owner, parsed.data);
    return NextResponse.json({ counter }, { status: 201 });
  } catch {
    return jsonError('创建计数器失败', 500);
  }
}
