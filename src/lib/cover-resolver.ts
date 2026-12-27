export type ResolvableMediaType = 'anime' | 'movie' | 'novel' | 'manga';

export const ALLOWED_COVER_HOSTS = [
  'lain.bgm.tv',
  'neodb.social',
  'image.tmdb.org',
] as const;

const ALLOWED_HOST_SET = new Set<string>(ALLOWED_COVER_HOSTS);

export function validateProxyCoverUrl(rawUrl: string): URL | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.port !== '') return null;
  if (parsed.username !== '' || parsed.password !== '') return null;
  if (!ALLOWED_HOST_SET.has(parsed.hostname.toLowerCase())) return null;
  return parsed;
}

export interface CoverLookupInput {
  title: string;
  originalTitle?: string;
  type: ResolvableMediaType;
  bangumiId?: number;
}

export interface CoverLookupOptions {
  userAgent?: string;
  tmdbReadToken?: string;
  timeoutMs?: number;
}

export interface ResolvedCover {
  coverUrl: string;
  source: 'bangumi' | 'neodb' | 'openlibrary' | 'tmdb';
  originalTitle?: string;
  bangumiId?: number;
}

const DEFAULT_UA = 'tpadada-blog/1.0 (https://github.com/3541206/tpadada-blog)';

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { ...init, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchBangumi(
  input: CoverLookupInput,
  fetchImpl: typeof fetch,
  userAgent: string,
  timeoutMs: number,
): Promise<ResolvedCover | null> {
  const bgmType = input.type === 'anime' ? 2 : input.type === 'movie' ? 6 : 1;
  const payload = await fetchJsonWithTimeout(
    'https://api.bgm.tv/v0/search/subjects?limit=5',
    {
      method: 'POST',
      headers: {
        'User-Agent': userAgent,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        keyword: input.title,
        filter: { type: [bgmType] },
      }),
    },
    fetchImpl,
    timeoutMs,
  );

  const data = (payload as { data?: Array<{
    id?: number;
    name?: string;
    name_cn?: string;
    image?: string;
    images?: { common?: string; medium?: string; large?: string };
    tags?: Array<{ name?: string }>;
  }> } | null)?.data;

  if (!Array.isArray(data) || data.length === 0) return null;

  let chosen = data[0];
  if (input.type === 'manga') {
    const mangaHit = data.find((d) =>
      (d.tags ?? []).some((t) => /漫画|漫畫|manga|单行本/i.test(t.name ?? '')),
    );
    if (mangaHit) chosen = mangaHit;
  }

  const coverUrl =
    chosen.images?.common || chosen.images?.medium || chosen.images?.large || chosen.image || '';
  if (!coverUrl.startsWith('https://')) return null;

  const orig = (chosen.name ?? '').trim();
  const cn = (chosen.name_cn ?? '').trim();
  return {
    coverUrl,
    source: 'bangumi',
    ...(orig && orig !== (cn || input.title) ? { originalTitle: orig } : {}),
    ...(typeof chosen.id === 'number' ? { bangumiId: chosen.id } : {}),
  };
}

async function searchNeoDB(
  input: CoverLookupInput,
  fetchImpl: typeof fetch,
  userAgent: string,
  timeoutMs: number,
): Promise<ResolvedCover | null> {
  const category =
    input.type === 'novel' || input.type === 'manga'
      ? 'book'
      : input.type === 'movie'
        ? 'movie'
        : '';
  const params = new URLSearchParams({ query: input.title, page: '1' });
  if (category) params.set('category', category);

  const payload = await fetchJsonWithTimeout(
    `https://neodb.social/api/catalog/search?${params.toString()}`,
    {
      headers: {
        'User-Agent': userAgent,
        Accept: 'application/json',
      },
    },
    fetchImpl,
    timeoutMs,
  );

  const data = (payload as { data?: Array<{
    title?: string;
    display_title?: string;
    cover_image_url?: string;
  }> } | null)?.data;

  if (!Array.isArray(data) || data.length === 0) return null;
  const hit = data.find((d) => typeof d.cover_image_url === 'string' && d.cover_image_url.startsWith('https://'));
  if (!hit?.cover_image_url) return null;

  const orig = (hit.title ?? '').trim();
  return {
    coverUrl: hit.cover_image_url,
    source: 'neodb',
    ...(orig && orig !== input.title ? { originalTitle: orig } : {}),
  };
}

async function searchTMDB(
  input: CoverLookupInput,
  fetchImpl: typeof fetch,
  token: string,
  timeoutMs: number,
): Promise<ResolvedCover | null> {
  const params = new URLSearchParams({
    query: input.title,
    language: 'zh-CN',
    include_adult: 'false',
  });
  const payload = await fetchJsonWithTimeout(
    `https://api.themoviedb.org/3/search/multi?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    },
    fetchImpl,
    timeoutMs,
  );

  const results = (payload as { results?: Array<{
    poster_path?: string | null;
    original_title?: string;
    original_name?: string;
  }> } | null)?.results;

  if (!Array.isArray(results) || results.length === 0) return null;
  const hit = results.find((r) => typeof r.poster_path === 'string' && r.poster_path.startsWith('/'));
  if (!hit?.poster_path) return null;

  const orig = (hit.original_title || hit.original_name || '').trim();
  return {
    coverUrl: `https://image.tmdb.org/t/p/w500${hit.poster_path}`,
    source: 'tmdb',
    ...(orig && orig !== input.title ? { originalTitle: orig } : {}),
  };
}

async function searchOpenLibrary(
  input: CoverLookupInput,
  fetchImpl: typeof fetch,
  userAgent: string,
  timeoutMs: number,
): Promise<ResolvedCover | null> {
  const q = (input.originalTitle || input.title).trim();
  const params = new URLSearchParams({
    q,
    limit: '3',
    fields: 'title,cover_i',
  });
  const payload = await fetchJsonWithTimeout(
    `https://openlibrary.org/search.json?${params.toString()}`,
    {
      headers: {
        'User-Agent': userAgent,
        Accept: 'application/json',
      },
    },
    fetchImpl,
    timeoutMs,
  );

  const docs = (payload as { docs?: Array<{ title?: string; cover_i?: number }> } | null)?.docs;
  if (!Array.isArray(docs) || docs.length === 0) return null;
  const hit = docs.find((d) => typeof d.cover_i === 'number' && d.cover_i > 0);
  if (!hit?.cover_i) return null;

  return {
    coverUrl: `https://covers.openlibrary.org/b/id/${hit.cover_i}-L.jpg`,
    source: 'openlibrary',
    ...(hit.title && hit.title !== input.title ? { originalTitle: hit.title } : {}),
  };
}

export async function resolveCoverForItem(
  input: CoverLookupInput,
  fetchImpl: typeof fetch = fetch,
  options: CoverLookupOptions = {},
): Promise<ResolvedCover | null> {
  const ua = options.userAgent || DEFAULT_UA;
  const timeoutMs = options.timeoutMs ?? 8000;

  if (input.type === 'movie') {
    if (options.tmdbReadToken) {
      const tmdb = await searchTMDB(input, fetchImpl, options.tmdbReadToken, timeoutMs);
      if (tmdb) return tmdb;
    }
    const neo = await searchNeoDB(input, fetchImpl, ua, timeoutMs);
    if (neo) return neo;
    return await searchBangumi(input, fetchImpl, ua, timeoutMs);
  }

  if (input.type === 'novel') {
    const bgm = await searchBangumi(input, fetchImpl, ua, timeoutMs);
    if (bgm) return bgm;
    const neo = await searchNeoDB(input, fetchImpl, ua, timeoutMs);
    if (neo) return neo;
    return await searchOpenLibrary(input, fetchImpl, ua, timeoutMs);
  }

  // anime or manga: Bangumi first, NeoDB fallback
  const bgm = await searchBangumi(input, fetchImpl, ua, timeoutMs);
  if (bgm) return bgm;
  return await searchNeoDB(input, fetchImpl, ua, timeoutMs);
}
