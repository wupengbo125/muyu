import { NextRequest, NextResponse } from 'next/server';
import { getEnv } from '@/lib/runtime';
import { currentOwner, jsonError } from '@/lib/http';
import { isSafeImageMimeType } from '@/lib/image-access';

export async function GET(req: NextRequest, { params }: { params: Promise<{ key: string[] }> }) {
  // v3：<img src> 自动携带 session cookie，验 session 并校验归属当前账号；URL 不再带 device_id。
  const owner = await currentOwner(req);
  if (!owner) return jsonError('未登录', 401);
  try {
    const { DB, IMAGES } = getEnv();
    const key = (await params).key.join('/');
    const row = await DB.prepare(
      'SELECT i.r2_key FROM images i JOIN practices p ON p.id = i.counter_id WHERE i.r2_key = ? AND p.owner_id = ?',
    )
      .bind(key, owner)
      .first();
    if (!row) return new NextResponse('Not found', { status: 404 });
    const obj = await IMAGES.get(key);
    if (!obj) return new NextResponse('Not found', { status: 404 });
    const headers = new Headers();
    const rawType = obj.httpMetadata?.contentType || '';
    if (isSafeImageMimeType(rawType)) {
      headers.set('content-type', rawType.split(';')[0].trim().toLowerCase());
    } else {
      headers.set('content-type', 'application/octet-stream');
      headers.set('content-disposition', 'attachment');
    }
    headers.set('x-content-type-options', 'nosniff');
    headers.set('content-security-policy', "default-src 'none'; sandbox");
    // 图片靠 session cookie 鉴权且属私有数据：禁止 public 共享缓存，避免把登录者响应回给未登录者。
    headers.set('cache-control', 'private, no-store');
    return new NextResponse(obj.body, { headers });
  } catch {
    return new NextResponse('读取失败', { status: 500 });
  }
}
