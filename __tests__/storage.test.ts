import { describe, expect, it } from 'vitest';
import { PendingQueue } from '@/lib/storage';

interface QueuedTap {
  counterId: string;
  eventId: string;
  date: string;
}

function makeMemoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() { return data.size; },
  };
}

describe('PendingQueue · 失败重试沿用同一 event_id', () => {
  it('保留未确认事件供页面重新打开后重试', () => {
    const storage = makeMemoryStorage();
    const first = new PendingQueue<QueuedTap>(storage, 'pending');
    first.add({ counterId: 'c1', eventId: 'E1', date: '2026-01-01' });
    const restored = new PendingQueue<QueuedTap>(storage, 'pending');
    expect(restored.values()).toEqual([{ counterId: 'c1', eventId: 'E1', date: '2026-01-01' }]);
    restored.remove('E1');
    expect(new PendingQueue<QueuedTap>(storage, 'pending').size).toBe(0);
  });

  it('多个页面各自保存和确认事件不会覆盖其他页面的事件', () => {
    const storage = makeMemoryStorage();
    const first = new PendingQueue<QueuedTap>(storage, 'pending');
    const second = new PendingQueue<QueuedTap>(storage, 'pending');
    first.add({ counterId: 'c1', eventId: 'E1', date: '2026-01-01' });
    second.add({ counterId: 'c1', eventId: 'E2', date: '2026-01-01' });
    first.remove('E1');
    expect(new PendingQueue<QueuedTap>(storage, 'pending').values()).toEqual([{ counterId: 'c1', eventId: 'E2', date: '2026-01-01' }]);
  });

  it('保留无法同步的事件，同时让后续事件继续处理', () => {
    const storage = makeMemoryStorage();
    const queue = new PendingQueue<QueuedTap>(storage, 'pending');
    queue.add({ counterId: 'c1', eventId: 'E1', date: '2026-01-01' });
    queue.add({ counterId: 'c1', eventId: 'E2', date: '2026-01-01' });
    queue.reject(queue.values()[0]);
    const restored = new PendingQueue<QueuedTap>(storage, 'pending');
    expect(restored.values().map((item) => item.eventId)).toEqual(['E2']);
    expect(restored.rejectedSize).toBe(1);
    expect(new PendingQueue<QueuedTap>(storage, 'pending-rejected').values().map((item) => item.eventId)).toEqual(['E1']);
  });

  it('失败请求原样入队，drain 出来仍是同一个 eventId/date/counterId', () => {
    const q = new PendingQueue<QueuedTap>();
    q.add({ counterId: 'c1', eventId: 'E1', date: '2026-01-01' });
    expect(q.size).toBe(1);
    expect(q.drain()).toEqual([{ counterId: 'c1', eventId: 'E1', date: '2026-01-01' }]);
    expect(q.size).toBe(0);
  });

  it('drain 清空队列；重试再失败可再次入队，仍沿用原 event_id', () => {
    const q = new PendingQueue<QueuedTap>();
    q.add({ counterId: 'c1', eventId: 'E1', date: '2026-01-01' });
    const [first] = q.drain();
    expect(q.size).toBe(0);
    q.add(first);
    expect(q.drain()[0].eventId).toBe('E1');
  });

  it('多个失败请求各自保留独立 event_id，不合并成批次', () => {
    const q = new PendingQueue<QueuedTap>();
    q.add({ counterId: 'c1', eventId: 'E1', date: '2026-01-01' });
    q.add({ counterId: 'c1', eventId: 'E2', date: '2026-01-01' });
    q.add({ counterId: 'c2', eventId: 'E3', date: '2026-01-01' });
    expect(q.size).toBe(3);
    expect(q.drain().map((i) => i.eventId)).toEqual(['E1', 'E2', 'E3']);
  });

  it('跨零点失败请求保留自己的 date，重发不洗日期', () => {
    const q = new PendingQueue<QueuedTap>();
    q.add({ counterId: 'c1', eventId: 'OLD', date: '2026-01-01' });
    q.add({ counterId: 'c1', eventId: 'NEW', date: '2026-01-02' });
    expect(q.drain().map((i) => [i.eventId, i.date])).toEqual([
      ['OLD', '2026-01-01'],
      ['NEW', '2026-01-02'],
    ]);
  });

  it('空队列 drain 返回空、size 为 0', () => {
    const q = new PendingQueue<QueuedTap>();
    expect(q.size).toBe(0);
    expect(q.drain()).toEqual([]);
  });
});
