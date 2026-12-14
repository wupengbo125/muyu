import { ulid } from 'ulid';
import type { D1Database, D1PreparedStatement, R2BucketLike } from './db';
import type { Practice } from './practice-types';
import { PracticeError } from './practice-http';
import {
  atomic,
  createPractice,
  deleteContent,
  editContent,
  listPractices,
  ownedContent,
  ownedRow,
  withdrawContent,
} from './practice-store';
import {
  getDefaultModerationAdapter,
  publicContent,
  reviewContent,
  type PracticeModerationAdapter,
} from './practice-moderation';
import { changeInteraction, discoverContent, discoverList, favoriteList } from './practice-discovery';

export interface PracticeModuleDeps {
  db: D1Database;
  images?: R2BucketLike;
  moderation?: PracticeModerationAdapter;
}

/**
 * 发愿领域深度模块：
 * 统一封装增删改查、排序、归零、再念一次、复制、送审/撤回、广场发现与互动。
 * 外部依赖（D1Database、R2BucketLike、审核 adapter）均在 seam 注入，路由仅作薄 HTTP 适配。
 */
export class PracticeModule {
  private readonly db: D1Database;
  private readonly images?: R2BucketLike;
  private readonly moderation: PracticeModerationAdapter;

  constructor(deps: PracticeModuleDeps) {
    this.db = deps.db;
    this.images = deps.images;
    this.moderation = deps.moderation ?? getDefaultModerationAdapter();
  }

  list(owner: string, date: string): Promise<Practice[]> {
    return listPractices(this.db, owner, date);
  }

  get(owner: string, id: string, date = ''): Promise<Practice> {
    return ownedContent(this.db, id, owner, date);
  }

  create(owner: string, body: unknown): Promise<Practice> {
    return createPractice(this.db, owner, body);
  }

  async update(owner: string, id: string, body: unknown, date = ''): Promise<Practice> {
    const previous = await ownedRow(this.db, id, owner);
    const edited = await editContent(this.db, id, owner, body, date);
    return previous.approved_snapshot || previous.visibility === 'pending'
      ? reviewContent(this.db, id, owner, this.moderation, date)
      : edited;
  }

  async remove(owner: string, id: string): Promise<void> {
    await deleteContent(this.db, id, owner, this.images);
  }

  publish(owner: string, id: string, date = ''): Promise<Practice> {
    return reviewContent(this.db, id, owner, this.moderation, date);
  }

  unpublish(owner: string, id: string, date = ''): Promise<Practice> {
    return withdrawContent(this.db, id, owner, date);
  }

  async copy(owner: string, sourceId: string): Promise<Practice> {
    const mine = await this.db
      .prepare('SELECT id FROM practices WHERE id = ? AND owner_id = ?')
      .bind(sourceId, owner)
      .first<{ id: string }>();
    const source = mine ? await ownedContent(this.db, sourceId, owner) : await publicContent(this.db, sourceId);
    const sourceText = JSON.stringify(source);
    const sourceGuard = mine
      ? 'EXISTS (SELECT 1 FROM practices WHERE id = ? AND owner_id = ?)'
      : 'EXISTS (SELECT 1 FROM practices WHERE id = ? AND approved_snapshot = ?)';
    const guardParams = mine ? [sourceId, owner] : [sourceId, sourceText];
    const now = new Date().toISOString();
    const id = ulid();
    const statements: D1PreparedStatement[] = [
      this.db
        .prepare(
          `INSERT INTO practices(id, owner_id, name, description, prompts, target, target_kind, target_seconds, idle_seconds, min_seconds, sort_order, source_id, source_name, source_owner_id, created_at, updated_at)
      SELECT ?, ?, json_extract(value, '$.name'), json_extract(value, '$.description'), json_extract(value, '$.prompts'), json_extract(value, '$.target'), COALESCE(json_extract(value, '$.targetKind'), 'count'), COALESCE(json_extract(value, '$.targetSeconds'), 0), COALESCE(json_extract(value, '$.idleSeconds'), 10), COALESCE(json_extract(value, '$.minSeconds'), 300), (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM practices WHERE owner_id = ?), json_extract(value, '$.id'), NULL, json_extract(value, '$.owner_id'), ?, ? FROM json_each(?) WHERE ${sourceGuard}`,
        )
        .bind(id, owner, owner, now, now, JSON.stringify([{ ...source, id: source.id }]), ...guardParams),
    ];
    await atomic(this.db, statements);
    const created = await this.db
      .prepare('SELECT id FROM practices WHERE id = ? AND owner_id = ?')
      .bind(id, owner)
      .first();
    if (!created) throw new PracticeError('来源已变化，请重新读取', 409);
    return ownedContent(this.db, id, owner);
  }

  async reset(owner: string, id: string): Promise<void> {
    await ownedRow(this.db, id, owner);
    const now = new Date().toISOString();
    await atomic(this.db, [
      this.db
        .prepare(
          'UPDATE counters SET total = 0, today = 0, taps_total = 0, taps_today = 0, seconds_total = 0, seconds_today = 0, updated_at = ? WHERE id = ?',
        )
        .bind(now, id),
      this.db
        .prepare('UPDATE practices SET round_done = 0, rounds_done = 0, updated_at = ? WHERE id = ? AND owner_id = ?')
        .bind(now, id, owner),
    ]);
  }

  async restart(owner: string, id: string): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .prepare(
        'UPDATE practices SET round_done = 0, rounds_done = rounds_done + 1, updated_at = ? WHERE id = ? AND owner_id = ?',
      )
      .bind(now, id, owner)
      .run();
  }

  async reorder(owner: string, id: string, direction: 'up' | 'down'): Promise<void> {
    const mine = await this.db
      .prepare('SELECT sort_order FROM practices WHERE id = ? AND owner_id = ?')
      .bind(id, owner)
      .first<{ sort_order: number }>();
    if (!mine) throw new PracticeError('发愿不存在', 404);
    const neighbor =
      direction === 'up'
        ? await this.db
            .prepare(
              'SELECT id, sort_order FROM practices WHERE owner_id = ? AND sort_order < ? ORDER BY sort_order DESC LIMIT 1',
            )
            .bind(owner, mine.sort_order)
            .first<{ id: string; sort_order: number }>()
        : await this.db
            .prepare(
              'SELECT id, sort_order FROM practices WHERE owner_id = ? AND sort_order > ? ORDER BY sort_order ASC LIMIT 1',
            )
            .bind(owner, mine.sort_order)
            .first<{ id: string; sort_order: number }>();
    if (!neighbor) return;
    const now = new Date().toISOString();
    await atomic(this.db, [
      this.db
        .prepare('UPDATE practices SET sort_order = ?, updated_at = ? WHERE id = ? AND owner_id = ?')
        .bind(neighbor.sort_order, now, id, owner),
      this.db
        .prepare('UPDATE practices SET sort_order = ?, updated_at = ? WHERE id = ? AND owner_id = ?')
        .bind(mine.sort_order, now, neighbor.id, owner),
    ]);
  }

  discover(owner: string | null, url: URL) {
    return discoverList(this.db, owner, url);
  }

  discoverOne(owner: string | null, id: string) {
    return discoverContent(this.db, id, owner);
  }

  favorites(owner: string, url: URL) {
    return favoriteList(this.db, owner, url);
  }

  setInteraction(owner: string, id: string, action: 'like' | 'favorite', enabled: boolean) {
    return changeInteraction(this.db, id, owner, action, enabled);
  }
}

export function createPracticeModule(deps: PracticeModuleDeps): PracticeModule {
  return new PracticeModule(deps);
}
