import { describe, expect, it, vi } from 'vitest';
import { handleWorkerRequest, type WorkerEnvLike } from '../worker/index';

function createMemoryKV() {
  const store = new Map<string, { value: string; ttl?: number }>();
  return {
    store,
    get: vi.fn(async (key: string) => store.get(key)?.value ?? null),
    put: vi.fn(async (key: string, value: string, opts?: { expirationTtl?: number }) => {
      store.set(key, { value, ttl: opts?.expirationTtl });
    }),
  };
}

function createEnv(overrides: Partial<WorkerEnvLike> = {}): {
  env: WorkerEnvLike;
  kv: ReturnType<typeof createMemoryKV>;
  assetsFetch: ReturnType<typeof vi.fn>;
  waitUntilPromises: Promise<unknown>[];
  ctx: { waitUntil(p: Promise<unknown>): void };
} {
  const kv = createMemoryKV();
  const assetsFetch = vi.fn(async (req: Request) => new Response(`static:${new URL(req.url).pathname}`, { status: 200 }));
  const waitUntilPromises: Promise<unknown>[] = [];
  const ctx = {
    waitUntil: (p: Promise<unknown>) => {
      waitUntilPromises.push(p);
    },
  };
  const env: WorkerEnvLike = {
    ASSETS: { fetch: assetsFetch },
    MEDIA_CACHE: kv,
    BANGUMI_USERNAME: '1287062',
    SITE_USER_AGENT: 'tpadada-blog/1.0',
    ...overrides,
  };
  return { env, kv, assetsFetch, waitUntilPromises, ctx };
}

function makeBgmResponse(subjectId: number, title: string) {
  return new Response(
    JSON.stringify({
      total: 1,
      data: [
        {
          subject_id: subjectId,
          subject_type: 2,
          type: 3,
          rate: 8,
          ep_status: 4,
          updated_at: '2026-12-27T10:00:00+08:00',
          subject: {
            id: subjectId,
            type: 2,
            name: title,
            name_cn: title,
            eps: 12,
            images: { common: `https://lain.bgm.tv/r/400/pic/cover/l/00/00/${subjectId}.jpg` },
            tags: [],
          },
        },
      ],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('Cloudflare Worker (/api/media, /api/cover, ASSETS)', () => {
  it('fetches Bangumi on KV cache miss, caches for 900s, and serves KV hit without hitting upstream', async () => {
    const { env, kv, waitUntilPromises, ctx } = createEnv();
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('subject_type=2')) return makeBgmResponse(101, '无头骑士异闻录');
      return new Response(JSON.stringify({ total: 0, data: [] }), { status: 200 });
    });

    const res1 = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/api/media'),
      env,
      ctx,
      mockFetch as unknown as typeof fetch,
    );
    await Promise.all(waitUntilPromises);

    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as { ok: boolean; username: string; items: Array<{ title: string }> };
    expect(body1.ok).toBe(true);
    expect(body1.username).toBe('1287062');
    expect(body1.items.map((i) => i.title)).toEqual(['无头骑士异闻录']);
    expect(kv.put).toHaveBeenCalledTimes(1);
    expect(kv.store.get('bangumi:v1:1287062')?.ttl).toBe(900);

    // Second request hits KV without calling mockFetch again
    mockFetch.mockClear();
    const res2 = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/api/media'),
      env,
      ctx,
      mockFetch as unknown as typeof fetch,
    );
    expect(res2.headers.get('X-Cache')).toBe('HIT');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('enforces 60s cooldown on ?refresh=1 and refreshes after cooldown expires', async () => {
    const { env, kv, ctx, waitUntilPromises } = createEnv();
    const recentPayload = JSON.stringify({
      ok: true,
      username: '1287062',
      syncedAt: new Date(Date.now() - 10_000).toISOString(),
      truncated: false,
      items: [{ id: 'bgm-1', title: '缓存番剧' }],
    });
    kv.store.set('bangumi:v1:1287062', { value: recentPayload, ttl: 900 });

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('subject_type=2')) return makeBgmResponse(202, '最新番剧');
      return new Response(JSON.stringify({ total: 0, data: [] }), { status: 200 });
    });

    const cooldownRes = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/api/media?refresh=1'),
      env,
      ctx,
      mockFetch as unknown as typeof fetch,
    );
    expect(mockFetch).not.toHaveBeenCalled();
    expect(cooldownRes.headers.get('X-Cache')).toBe('COOLDOWN');

    // Now simulate cache entry older than 60s
    const stalePayload = JSON.stringify({
      ok: true,
      username: '1287062',
      syncedAt: new Date(Date.now() - 120_000).toISOString(),
      truncated: false,
      items: [{ id: 'bgm-1', title: '旧缓存' }],
    });
    kv.store.set('bangumi:v1:1287062', { value: stalePayload, ttl: 900 });

    const freshRes = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/api/media?refresh=1'),
      env,
      ctx,
      mockFetch as unknown as typeof fetch,
    );
    await Promise.all(waitUntilPromises);
    const freshBody = (await freshRes.json()) as { items: Array<{ title: string }> };
    expect(mockFetch).toHaveBeenCalled();
    expect(freshBody.items.map((i) => i.title)).toEqual(['最新番剧']);
  });

  it('degrades gracefully when Bangumi is down or username is missing without wiping cache', async () => {
    const { env, kv, ctx } = createEnv({ BANGUMI_USERNAME: '' });
    const missingRes = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/api/media'),
      env,
      ctx,
    );
    expect(missingRes.status).toBe(200);
    const missingBody = (await missingRes.json()) as { ok: boolean; items: unknown[] };
    expect(missingBody.ok).toBe(false);
    expect(missingBody.items).toEqual([]);

    const env2 = createEnv();
    const downFetch = vi.fn(async () => new Response('Bad Gateway', { status: 502 }));
    const errRes = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/api/media'),
      env2.env,
      env2.ctx,
      downFetch as unknown as typeof fetch,
    );
    expect(errRes.status).toBe(200);
    const errBody = (await errRes.json()) as { ok: boolean; items: unknown[]; error?: string };
    expect(errBody.ok).toBe(false);
    expect(errBody.items).toEqual([]);
    expect(errBody.error).toBeTruthy();
    expect(env2.kv.put).not.toHaveBeenCalled();
    expect(kv.put).not.toHaveBeenCalled();
  });

  it('enforces strict SSRF allowlist, blocks external redirects and non-image MIME on /api/cover, and streams valid images', async () => {
    const { env, ctx } = createEnv();

    // Missing url -> 400
    const badReq = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/api/cover'),
      env,
      ctx,
    );
    expect(badReq.status).toBe(400);

    // Non-allowlisted host -> 403
    const evilReq = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/api/cover?url=' + encodeURIComponent('https://example.com/a.jpg')),
      env,
      ctx,
    );
    expect(evilReq.status).toBe(403);

    // Allowlisted host redirecting to evil host -> 403
    const redirectEvilFetch = vi.fn(
      async () => new Response(null, { status: 302, headers: { Location: 'https://evil.com/leak.jpg' } }),
    );
    const redirBlocked = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/api/cover?url=' + encodeURIComponent('https://lain.bgm.tv/test.jpg')),
      env,
      ctx,
      redirectEvilFetch as unknown as typeof fetch,
    );
    expect(redirBlocked.status).toBe(403);

    // Allowlisted host returning text/html -> 502 (prevent XSS smuggling)
    const htmlSmuggleFetch = vi.fn(
      async () => new Response('<html><script>alert(1)</script></html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    );
    const htmlRejected = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/api/cover?url=' + encodeURIComponent('https://lain.bgm.tv/test.jpg')),
      env,
      ctx,
      htmlSmuggleFetch as unknown as typeof fetch,
    );
    expect(htmlRejected.status).toBe(502);

    // Allowlisted host returning image/svg+xml -> 502 (prevent same-origin SVG XSS) and cancels body
    const svgCancel = vi.fn(async () => {});
    const svgBody = new ReadableStream({
      start() {},
      cancel: svgCancel,
    });
    const svgSmuggleFetch = vi.fn(
      async () => new Response(svgBody, { status: 200, headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } }),
    );
    const svgRejected = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/api/cover?url=' + encodeURIComponent('https://lain.bgm.tv/evil.svg')),
      env,
      ctx,
      svgSmuggleFetch as unknown as typeof fetch,
    );
    expect(svgRejected.status).toBe(502);
    expect(svgCancel).toHaveBeenCalledTimes(1);

    // Valid allowlisted image streams through with 24h Cache-Control, nosniff, and sandbox CSP
    let receivedSignal: AbortSignal | undefined;
    const validImageFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      receivedSignal = init?.signal ?? undefined;
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg; charset=binary' },
      });
    });
    const okImg = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/api/cover?url=' + encodeURIComponent('https://lain.bgm.tv/r/400/pic/cover/l/test.jpg')),
      env,
      ctx,
      validImageFetch as unknown as typeof fetch,
    );
    expect(okImg.status).toBe(200);
    expect(okImg.headers.get('Content-Type')).toBe('image/jpeg');
    expect(okImg.headers.get('Cache-Control')).toContain('max-age=86400');
    expect(okImg.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(okImg.headers.get('Content-Security-Policy')).toContain('sandbox');
    expect(receivedSignal).toBeDefined();
  });

  it('delegates non-API requests directly to env.ASSETS.fetch', async () => {
    const { env, assetsFetch, ctx } = createEnv();
    const res = await handleWorkerRequest(
      new Request('https://tpadada.tpadada.workers.dev/media/'),
      env,
      ctx,
    );
    expect(assetsFetch).toHaveBeenCalledTimes(1);
    expect(await res.text()).toBe('static:/media/');
  });
});
