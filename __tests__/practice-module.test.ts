import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { readSchemaSql, sqliteD1 } from '@/lib/local';
import { createPracticeModule } from '@/lib/practice-module';

describe('PracticeModule (direct sqliteD1 without HTTP mocks)', () => {
  it('直接通过领域接口完成创建、排序、归零、再念一次、审核注入与复制', async () => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec(readSchemaSql());
    const db = sqliteD1(sqlite);
    const reviewed: string[] = [];

    try {
      const practices = createPracticeModule({
        db,
        moderation: async (submission) => {
          reviewed.push(submission.snapshot.name);
          return { approved: !submission.snapshot.name.includes('违禁'), reason: '含违禁词' };
        },
      });

      const a = await practices.create('owner-a', {
        name: '阿弥陀佛',
        description: '日课一万声',
        prompts: ['南无阿弥陀佛'],
        target: 10000,
      });
      const b = await practices.create('owner-a', {
        name: '心经',
        description: '晚间静诵',
        prompts: ['观自在菩萨'],
        target: 100,
      });

      // 上移 b，顺序变为 [b, a]
      await practices.reorder('owner-a', b.id, 'up');
      const ordered = await practices.list('owner-a', '2026-12-14');
      expect(ordered.map((x) => x.id)).toEqual([b.id, a.id]);

      // 注入审核 adapter：正常通过并公开
      const published = await practices.publish('owner-a', a.id);
      expect(published.visibility).toBe('public');
      expect(reviewed).toContain('阿弥陀佛');

      // 其他用户复制已公开的发愿
      const copied = await practices.copy('owner-b', a.id);
      expect(copied.owner_id).toBe('owner-b');
      expect(copied.source_id).toBe(a.id);

      // 再念一次（roundsDone +1）与归零（roundsDone -> 0）
      await practices.restart('owner-a', a.id);
      expect((await practices.get('owner-a', a.id)).roundsDone).toBe(1);
      await practices.reset('owner-a', a.id);
      expect((await practices.get('owner-a', a.id)).roundsDone).toBe(0);

      // 修改已公开内容为违禁词：自动重新送审并被拒
      const rejected = await practices.update('owner-a', a.id, { name: '违禁词测试' });
      expect(rejected.visibility).toBe('rejected');
    } finally {
      sqlite.close();
    }
  });

  it('拒绝越权清零他人发愿计数，且复制发愿按末尾追加并支持互相排序', async () => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec(readSchemaSql());
    const db = sqliteD1(sqlite);

    try {
      const practices = createPracticeModule({ db });
      const pub = await practices.create('owner-a', {
        name: '公开源发愿',
        description: '',
        prompts: [],
        target: 100,
      });
      await practices.publish('owner-a', pub.id);
      await db.prepare("UPDATE counters SET total = 88, today = 12 WHERE id = ?").bind(pub.id).run();

      // 其他用户尝试清零他人发愿 -> 必须被拒且不改动对方 counters
      await expect(practices.reset('owner-b', pub.id)).rejects.toMatchObject({ status: 404 });
      const row = await db.prepare('SELECT total, today FROM counters WHERE id = ?').bind(pub.id).first<{ total: number; today: number }>();
      expect(row).toEqual({ total: 88, today: 12 });

      // owner-b 先建一条自有发愿，再复制两条 -> 新复制项排在末尾且可互相调整顺序
      const own = await practices.create('owner-b', { name: '自有发愿', description: '', prompts: [], target: 50 });
      const c1 = await practices.copy('owner-b', pub.id);
      const c2 = await practices.copy('owner-b', pub.id);
      expect((await practices.list('owner-b', '2026-12-14')).map((x) => x.id)).toEqual([own.id, c1.id, c2.id]);

      await practices.reorder('owner-b', c2.id, 'up');
      expect((await practices.list('owner-b', '2026-12-14')).map((x) => x.id)).toEqual([own.id, c2.id, c1.id]);
    } finally {
      sqlite.close();
    }
  });
});
