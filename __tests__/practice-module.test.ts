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
});
