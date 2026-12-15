import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { hashPassword } from '@/lib/auth';
import { seedDefaultPractices } from '@/lib/default-practices';
import { ADMIN_USERNAME, createSession, getAccounts, ownerFor, setSessionCookie } from '@/lib/session';
import { jsonError } from '@/lib/http';
import { getEnv } from '@/lib/runtime';

const Body = z.object({
  username: z.string().trim().min(2, '用户名至少 2 个字符').max(20, '用户名最多 20 个字符').regex(/^[A-Za-z0-9_]+$/, '用户名只能用字母、数字、下划线'),
  password: z.string().min(8, '密码至少 8 位').max(72, '密码最多 72 位'),
});

// 随手防一下：同 IP 10 分钟最多 3 个号，全站最多 10 个号，满了就关注册。
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_PER_IP = 3;
const TOTAL_MAX = 10;

export async function POST(req: NextRequest) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? '输入无效', 400);
  const { username, password } = parsed.data;
  try {
    const { DB } = getEnv();
    // 内置账号（主账号 / 第二账号）的名字不放出去。
    const builtins = await getAccounts();
    if (username.toLowerCase() === ADMIN_USERNAME.toLowerCase() || builtins.some((account) => account.username === username)) return jsonError('用户名已被使用', 409);

    const ip = req.headers.get('cf-connecting-ip')?.trim() || 'unknown';
    const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString();
    const recent = await DB.prepare('SELECT COUNT(*) AS n FROM accounts WHERE created_ip = ? AND created_at > ?').bind(ip, since).first<{ n: number }>();
    if ((recent?.n ?? 0) >= RATE_MAX_PER_IP) return jsonError('注册太频繁，请稍后再试', 429);
    const total = await DB.prepare('SELECT COUNT(*) AS n FROM accounts').first<{ n: number }>();
    if ((total?.n ?? 0) >= TOTAL_MAX) return jsonError('注册暂未开放', 403);

    const owner = await ownerFor(username);
    await DB.prepare('INSERT INTO accounts (username, password_hash, created_ip, created_at) VALUES (?, ?, ?, ?)')
      .bind(username, await hashPassword(password), ip, new Date().toISOString()).run();
    await seedDefaultPractices(DB, owner);
    const res = NextResponse.json({ ok: true });
    setSessionCookie(res, await createSession(owner), req.nextUrl.protocol === 'https:');
    return res;
  } catch (error) {
    if (String(error).includes('UNIQUE')) return jsonError('用户名已被使用', 409);
    console.error('register failed', error);
    return jsonError('注册失败，请稍后再试', 500);
  }
}
