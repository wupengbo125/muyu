import { clientTransport, type CacheSlot, type ClientCacheSchema } from './client-transport';

// 本地显示缓存：进页面先用本地画出来，后台再校对（stale-while-revalidate）。
// 底层统一由 ClientTransport 管理类型化槽位。
export function readCache<K extends CacheSlot>(key: K): ClientCacheSchema[K] | null;
export function readCache<T>(key: string): T | null;
export function readCache<T>(key: string): T | null {
  return clientTransport.readCache(key as CacheSlot) as T | null;
}

export function writeCache<K extends CacheSlot>(key: K, value: ClientCacheSchema[K]): void;
export function writeCache(key: string, value: unknown): void;
export function writeCache(key: string, value: unknown): void {
  clientTransport.writeCache(key as CacheSlot, value as ClientCacheSchema[CacheSlot]);
}
