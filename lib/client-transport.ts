import { storageNamespace } from './brand';
import type { JourneyStats } from './chant-ledger';
import type { Practice } from './practice-types';
import type { ActiveSkinEventsPayload } from './skin-events';
import type { Counter } from './types';

export type AuthMode = 'redirect' | 'silent';

export interface ClientCacheSchema {
  counters: Counter[];
  journey: JourneyStats;
  practices: { practices: Practice[]; wishlists: unknown[] };
  'skin-events': ActiveSkinEventsPayload;
}

export type CacheSlot = keyof ClientCacheSchema;

export class TransportError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'TransportError';
  }
}

export interface TransportRequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  cache?: RequestCache;
  authMode?: AuthMode;
}

export interface ClientTransportDeps {
  fetchImpl?: typeof fetch;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  onUnauthorized?: () => void;
  cachePrefix?: string;
}

const DEFAULT_CACHE_PREFIX = `${storageNamespace}:cache:`;

/**
 * 客户端传输与类型化 SWR 缓存深度模块：
 * 统一封装同源 Cookie 请求、显式 401 策略（redirect / silent）、JSON 错误解码与类型化缓存槽位。
 */
export class ClientTransport {
  private readonly fetchImpl?: typeof fetch;
  private readonly storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  private readonly onUnauthorized?: () => void;
  private readonly cachePrefix: string;

  constructor(deps: ClientTransportDeps = {}) {
    this.fetchImpl = deps.fetchImpl;
    this.storage = deps.storage;
    this.onUnauthorized = deps.onUnauthorized;
    this.cachePrefix = deps.cachePrefix ?? DEFAULT_CACHE_PREFIX;
  }

  private resolveStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
    if (this.storage !== undefined) return this.storage;
    if (typeof window === 'undefined') return null;
    return window.localStorage ?? null;
  }

  private resolveFetch(): typeof fetch {
    return this.fetchImpl ?? globalThis.fetch;
  }

  async request<T>(path: string, options: TransportRequestOptions = {}): Promise<T> {
    const { method = 'GET', body, headers: extraHeaders, signal, cache, authMode = 'redirect' } = options;
    const headers: Record<string, string> = { ...(extraHeaders ?? {}) };
    let serializedBody: BodyInit | undefined;

    if (body !== undefined) {
      if (typeof FormData !== 'undefined' && body instanceof FormData) {
        serializedBody = body;
      } else if (typeof body === 'string') {
        serializedBody = body;
        if (!headers['content-type'] && !headers['Content-Type']) {
          headers['content-type'] = 'application/json';
        }
      } else {
        serializedBody = JSON.stringify(body);
        if (!headers['content-type'] && !headers['Content-Type']) {
          headers['content-type'] = 'application/json';
        }
      }
    }

    const res = await this.resolveFetch()(path, {
      method,
      credentials: 'same-origin',
      headers,
      ...(serializedBody === undefined ? {} : { body: serializedBody }),
      ...(signal === undefined ? {} : { signal }),
      ...(cache === undefined ? {} : { cache }),
    });

    if (res.status === 401) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (authMode === 'redirect') {
        if (this.onUnauthorized) {
          this.onUnauthorized();
        } else if (typeof window !== 'undefined') {
          window.location.href = '/login';
        }
      }
      throw new TransportError(data.error || '未登录', 401);
    }

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new TransportError((data.error as string) || `请求失败（${res.status}）`, res.status);
    }
    return data as unknown as T;
  }

  readCache<K extends CacheSlot>(slot: K): ClientCacheSchema[K] | null {
    const store = this.resolveStorage();
    if (!store) return null;
    try {
      const raw = store.getItem(this.cachePrefix + slot);
      return raw ? (JSON.parse(raw) as ClientCacheSchema[K]) : null;
    } catch {
      return null;
    }
  }

  writeCache<K extends CacheSlot>(slot: K, value: ClientCacheSchema[K]): void {
    const store = this.resolveStorage();
    if (!store) return;
    try {
      store.setItem(this.cachePrefix + slot, JSON.stringify(value));
    } catch {
      // 隐私模式 / 存储满：缓存写不进就算了，不影响功能。
    }
  }
}

export function createClientTransport(deps?: ClientTransportDeps): ClientTransport {
  return new ClientTransport(deps);
}

export const clientTransport = createClientTransport();
