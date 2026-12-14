import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getEnv } from './runtime';
import { jsonError, readJson } from './http';
import { practiceOwner, practiceResponse } from './practice-http';
import { createPracticeModule } from './practice-module';
import { dateKey } from './time';

export type PracticeContext = { params: Promise<{ id: string }> };

const actionBody = z.object({
  action: z.enum(['publish', 'unpublish', 'copy', 'like', 'favorite', 'restart', 'zero', 'up', 'down']),
  enabled: z.boolean().optional().default(true),
});

function requestDate(req: NextRequest): string {
  return dateKey(new Date(), req.nextUrl.searchParams.get('timeZone') || 'Asia/Shanghai');
}

export const detailHandlers = {
  async GET(req: NextRequest, context: PracticeContext) {
    const owner = await practiceOwner(req);
    if (!owner) return jsonError('未登录', 401);
    try {
      const practices = createPracticeModule({ db: getEnv().DB, images: getEnv().IMAGES });
      return NextResponse.json(await practices.get(owner, (await context.params).id, requestDate(req)));
    } catch (error) {
      return practiceResponse(error);
    }
  },
  async PATCH(req: NextRequest, context: PracticeContext) {
    const owner = await practiceOwner(req);
    if (!owner) return jsonError('未登录', 401);
    try {
      const practices = createPracticeModule({ db: getEnv().DB, images: getEnv().IMAGES });
      return NextResponse.json(await practices.update(owner, (await context.params).id, await readJson(req), requestDate(req)));
    } catch (error) {
      return practiceResponse(error);
    }
  },
  async POST(req: NextRequest, context: PracticeContext) {
    const owner = await practiceOwner(req);
    if (!owner) return jsonError('未登录', 401);
    try {
      const body = actionBody.parse(await readJson(req));
      const id = (await context.params).id;
      const practices = createPracticeModule({ db: getEnv().DB, images: getEnv().IMAGES });
      if (body.action === 'like' || body.action === 'favorite') {
        return NextResponse.json(await practices.setInteraction(owner, id, body.action, body.enabled));
      }
      if (body.action === 'copy') return NextResponse.json(await practices.copy(owner, id));
      if (body.action === 'zero') {
        await practices.reset(owner, id);
        return NextResponse.json({ ok: true });
      }
      if (body.action === 'restart') {
        await practices.restart(owner, id);
        return NextResponse.json({ ok: true });
      }
      if (body.action === 'up' || body.action === 'down') {
        await practices.reorder(owner, id, body.action);
        return NextResponse.json({ ok: true });
      }
      if (body.action === 'unpublish') return NextResponse.json(await practices.unpublish(owner, id, requestDate(req)));
      return NextResponse.json(await practices.publish(owner, id, requestDate(req)));
    } catch (error) {
      return practiceResponse(error);
    }
  },
  async DELETE(req: NextRequest, context: PracticeContext) {
    const owner = await practiceOwner(req);
    if (!owner) return jsonError('未登录', 401);
    try {
      const practices = createPracticeModule({ db: getEnv().DB, images: getEnv().IMAGES });
      await practices.remove(owner, (await context.params).id);
      return NextResponse.json({ ok: true });
    } catch (error) {
      return practiceResponse(error);
    }
  },
};
