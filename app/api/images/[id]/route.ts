import { NextRequest, NextResponse } from 'next/server';
import { getEnv } from '@/lib/runtime';
import { currentOwner, jsonError } from '@/lib/http';

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const owner = await currentOwner(req);
  if (!owner) return jsonError('未登录', 401);
  const { id } = await params;
  try {
    const { DB, IMAGES } = getEnv();
    const row = await DB.prepare(
      'SELECT i.r2_key FROM images i JOIN practices p ON p.id = i.counter_id WHERE i.id = ? AND p.owner_id = ?',
    )
      .bind(id, owner)
      .first<{ r2_key: string }>();
    if (!row) return jsonError('图片不存在', 404);
    try {
      await IMAGES.delete(row.r2_key);
    } catch {
      /* 忽略 R2 对象已不存在 */
    }
    await DB.prepare(
      'DELETE FROM images WHERE id = ? AND counter_id IN (SELECT id FROM practices WHERE owner_id = ?)',
    )
      .bind(id, owner)
      .run();
    return NextResponse.json({ ok: true });
  } catch {
    return jsonError('删除失败', 500);
  }
}
