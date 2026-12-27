import { fetchBangumiUserMedia } from '../src/lib/bangumi';
import { validateProxyCoverUrl } from '../src/lib/cover-resolver';
import type { MediaItem } from '../src/lib/media';

const CACHE_TTL_SECONDS = 900; // 15 minutes
const REFRESH_COOLDOWN_MS = 60_000; // 60 seconds
const DEFAULT_UA = 'tpadada-blog/1.0 (https://github.com/3541206/tpadada-blog)';
const MAX_COVER_REDIRECTS = 2;
const COVER_FETCH_TIMEOUT_MS = 8000;
const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);

export interface WorkerEnvLike {
  ASSETS: { fetch(req: Request): Promise<Response> };
  MEDIA_CACHE?: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  };
  BANGUMI_USERNAME?: string;
  SITE_USER_AGENT?: string;
}

interface MediaApiPayload {
  ok: boolean;
  username: string;
  syncedAt?: string;
  truncated: boolean;
  items: MediaItem[];
  error?: string;
}

function jsonResponse(payload: MediaApiPayload, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      ...headers,
    },
  });
}

async function handleApiMedia(
  request: Request,
  env: WorkerEnvLike,
  ctx: { waitUntil(p: Promise<unknown>): void },
  fetchImpl: typeof fetch,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const url = new URL(request.url);
  const username = (env.BANGUMI_USERNAME ?? '').trim();
  const userAgent = (env.SITE_USER_AGENT ?? DEFAULT_UA).trim() || DEFAULT_UA;
  const forceRefresh = url.searchParams.get('refresh') === '1';

  if (!username) {
    return jsonResponse(
      { ok: false, username: '', truncated: false, items: [], error: 'BANGUMI_USERNAME is not configured' },
      { 'Cache-Control': 'no-store' },
    );
  }

  const cacheKey = `bangumi:v1:${username}`;
  let cachedRaw: string | null = null;
  let cachedPayload: MediaApiPayload | null = null;

  if (env.MEDIA_CACHE) {
    try {
      cachedRaw = await env.MEDIA_CACHE.get(cacheKey);
      if (cachedRaw) {
        cachedPayload = JSON.parse(cachedRaw) as MediaApiPayload;
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'media_kv_read_error',
          cacheKey,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }

  if (cachedPayload && cachedPayload.ok) {
    if (!forceRefresh) {
      console.log(JSON.stringify({ event: 'media_cache_hit', username, count: cachedPayload.items.length }));
      return jsonResponse(cachedPayload, { 'X-Cache': 'HIT' });
    }

    const syncedMs = cachedPayload.syncedAt ? Date.parse(cachedPayload.syncedAt) : 0;
    if (Number.isFinite(syncedMs) && Date.now() - syncedMs < REFRESH_COOLDOWN_MS) {
      console.log(JSON.stringify({ event: 'media_refresh_cooldown', username }));
      return jsonResponse(cachedPayload, { 'X-Cache': 'COOLDOWN' });
    }
  }

  try {
    const result = await fetchBangumiUserMedia(username, userAgent, fetchImpl, {
      maxPagesPerType: 3,
      timeoutMs: 8000,
    });
    const payload: MediaApiPayload = {
      ok: true,
      username,
      syncedAt: new Date().toISOString(),
      truncated: result.truncated,
      items: result.items,
    };

    if (env.MEDIA_CACHE) {
      ctx.waitUntil(
        env.MEDIA_CACHE.put(cacheKey, JSON.stringify(payload), {
          expirationTtl: CACHE_TTL_SECONDS,
        }).catch((err) => {
          console.error(
            JSON.stringify({
              event: 'media_kv_write_error',
              cacheKey,
              error: err instanceof Error ? err.message : String(err),
            }),
          );
        }),
      );
    }

    console.log(
      JSON.stringify({
        event: 'media_sync_ok',
        username,
        count: payload.items.length,
        truncated: payload.truncated,
      }),
    );

    return jsonResponse(payload, { 'X-Cache': forceRefresh ? 'REFRESH' : 'MISS' });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(JSON.stringify({ event: 'media_sync_error', username, error: message }));

    // Serve stale cached payload if we have one, otherwise degrade cleanly
    if (cachedPayload && cachedPayload.ok) {
      return jsonResponse(cachedPayload, { 'X-Cache': 'STALE' });
    }

    return jsonResponse(
      { ok: false, username, truncated: false, items: [], error: 'Upstream Bangumi unavailable' },
      { 'Cache-Control': 'no-store', 'X-Cache': 'ERROR' },
    );
  }
}

async function handleApiCover(
  request: Request,
  env: WorkerEnvLike,
  ctx: { waitUntil(p: Promise<unknown>): void },
  fetchImpl: typeof fetch,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const reqUrl = new URL(request.url);
  const rawTarget = reqUrl.searchParams.get('url');
  if (!rawTarget) {
    return new Response('Missing url parameter', { status: 400 });
  }

  let target = validateProxyCoverUrl(rawTarget);
  if (!target) {
    console.error(JSON.stringify({ event: 'cover_blocked_url', rawTarget }));
    return new Response('Forbidden cover host', { status: 403 });
  }

  // Best-effort Cloudflare edge cache lookup (active on custom domains; safe no-op on workers.dev / Node)
  const edgeCache =
    typeof caches !== 'undefined' && 'default' in caches
      ? (caches as unknown as { default: Cache }).default
      : null;

  if (edgeCache) {
    try {
      const cached = await edgeCache.match(request);
      if (cached) return cached;
    } catch {
      // ignore non-Workers cache errors
    }
  }

  const userAgent = (env.SITE_USER_AGENT ?? DEFAULT_UA).trim() || DEFAULT_UA;
  let upstream: Response | null = null;

  try {
    for (let hop = 0; hop <= MAX_COVER_REDIRECTS; hop++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), COVER_FETCH_TIMEOUT_MS);
      let res: Response;
      try {
        res = await fetchImpl(target.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': userAgent,
            Accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
          },
        });
      } finally {
        clearTimeout(timer);
      }

      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel();
        const loc = res.headers.get('location');
        if (!loc) return new Response('Invalid redirect', { status: 502 });
        let nextResolved: URL;
        try {
          nextResolved = new URL(loc, target);
        } catch {
          return new Response('Forbidden redirect target', { status: 403 });
        }
        const validatedNext = validateProxyCoverUrl(nextResolved.toString());
        if (!validatedNext) {
          console.error(
            JSON.stringify({ event: 'cover_blocked_redirect', from: target.hostname, to: nextResolved.hostname }),
          );
          return new Response('Forbidden redirect host', { status: 403 });
        }
        target = validatedNext;
        continue;
      }

      upstream = res;
      break;
    }
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'cover_fetch_error',
        host: target.hostname,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return new Response('Upstream fetch failed', { status: 502 });
  }

  if (!upstream) {
    return new Response('Too many redirects', { status: 502 });
  }

  if (!upstream.ok) {
    await upstream.body?.cancel();
    return new Response('Upstream image error', { status: upstream.status === 404 ? 404 : 502 });
  }

  const rawContentType = upstream.headers.get('content-type') ?? '';
  const mime = rawContentType.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(mime)) {
    await upstream.body?.cancel();
    console.error(
      JSON.stringify({ event: 'cover_non_image_mime', host: target.hostname, contentType: rawContentType }),
    );
    return new Response('Upstream did not return an allowed raster image', { status: 502 });
  }

  const outHeaders = new Headers({
    'Content-Type': mime,
    'Cache-Control': 'public, max-age=86400, s-maxage=86400',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  const contentLength = upstream.headers.get('content-length');
  if (contentLength) outHeaders.set('Content-Length', contentLength);

  const response = new Response(upstream.body, {
    status: 200,
    headers: outHeaders,
  });

  if (edgeCache && request.method === 'GET') {
    ctx.waitUntil(edgeCache.put(request, response.clone()).catch(() => {}));
  }

  return response;
}

export async function handleWorkerRequest(
  request: Request,
  env: WorkerEnvLike,
  ctx: { waitUntil(p: Promise<unknown>): void },
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === '/api/media') {
    return handleApiMedia(request, env, ctx, fetchImpl);
  }
  if (url.pathname === '/api/cover') {
    return handleApiCover(request, env, ctx, fetchImpl);
  }
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return handleWorkerRequest(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
