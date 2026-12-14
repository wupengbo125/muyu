import { describe, expect, it, vi } from 'vitest';
import { createClientTransport, TransportError } from '@/lib/client-transport';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('ClientTransport · 显式 401 策略、错误解码与类型化 SWR 缓存', () => {
  it('authMode="redirect" 遇到 401 时触发 onUnauthorized 回调并抛出 401 TransportError', async () => {
    const onUnauthorized = vi.fn();
    const transport = createClientTransport({
      onUnauthorized,
      fetchImpl: async () => new Response(JSON.stringify({ error: '登录已过期' }), { status: 401 }),
    });

    await expect(transport.request('/api/counters', { authMode: 'redirect' })).rejects.toMatchObject({
      name: 'TransportError',
      message: '登录已过期',
      status: 401,
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('authMode="silent" 遇到 401 时不触发跳转，只抛出 401 TransportError', async () => {
    const onUnauthorized = vi.fn();
    const transport = createClientTransport({
      onUnauthorized,
      fetchImpl: async () => new Response(JSON.stringify({ error: '未登录' }), { status: 401 }),
    });

    await expect(transport.request('/api/journey', { authMode: 'silent' })).rejects.toThrow(TransportError);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('自动序列化 JSON 请求体并在非 2xx 时解析服务端 error 文案', async () => {
    let capturedInit: RequestInit | undefined;
    const transport = createClientTransport({
      fetchImpl: async (_input, init) => {
        capturedInit = init;
        return new Response(JSON.stringify({ error: '名称过长' }), { status: 400 });
      },
    });

    await expect(transport.request('/api/practices', { method: 'POST', body: { name: 'test' } })).rejects.toMatchObject({
      message: '名称过长',
      status: 400,
    });
    expect(capturedInit?.credentials).toBe('same-origin');
    expect((capturedInit?.headers as Record<string, string>)['content-type']).toBe('application/json');
    expect(capturedInit?.body).toBe('{"name":"test"}');
  });

  it('类型化缓存槽位支持注入式 storage 读写，无 storage 时安全降级', () => {
    const noStorage = createClientTransport({ storage: null });
    expect(noStorage.readCache('journey')).toBeNull();
    expect(() => noStorage.writeCache('journey', { seconds: 60, week: 60, today: 60, month: 60 })).not.toThrow();

    const transport = createClientTransport({ storage: memoryStorage() });
    const stats = { seconds: 1200, week: 600, today: 300, month: 1200, seed: 42 };
    transport.writeCache('journey', stats);
    expect(transport.readCache('journey')).toEqual(stats);
  });
});
