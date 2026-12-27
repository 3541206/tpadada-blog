import { getDefaultMediaCover, type MediaItem, type MediaStatus, type MediaType } from './media';

export interface BangumiSubjectImages {
  small?: string;
  grid?: string;
  large?: string;
  medium?: string;
  common?: string;
}

export interface BangumiSubject {
  id: number;
  type: number;
  name: string;
  name_cn?: string;
  eps?: number;
  volumes?: number;
  images?: BangumiSubjectImages;
  tags?: Array<{ name: string; count?: number }>;
}

export interface BangumiCollectionItem {
  subject_id: number;
  subject_type: number;
  type: number;
  rate?: number;
  ep_status?: number;
  vol_status?: number;
  comment?: string | null;
  tags?: string[];
  updated_at?: string;
  subject?: BangumiSubject;
}

interface BangumiCollectionsResponse {
  total?: number;
  limit?: number;
  offset?: number;
  data?: BangumiCollectionItem[];
}

export interface BangumiFetchResult {
  items: MediaItem[];
  truncated: boolean;
}

const MANGA_CJK_KEYWORDS = ['漫画', '漫畫', 'コミックス', '条漫', '條漫', '国漫', '韩漫', '美漫', '日漫'];
const NOVEL_CJK_KEYWORDS = ['轻小说', '輕小說', '小说', '小說', '文学', '文學', '随笔', '散文', '文库'];
const MANGA_LATIN_RE = /\b(manga|comics?)\b/i;
const NOVEL_LATIN_RE = /\b(novels?|light\s*novel|literature|fiction)\b/i;

function isMangaTag(raw: string): boolean {
  const t = raw.trim().toLowerCase();
  if (!t) return false;
  return MANGA_CJK_KEYWORDS.some((kw) => t.includes(kw)) || MANGA_LATIN_RE.test(t);
}

function isNovelTag(raw: string): boolean {
  const t = raw.trim().toLowerCase();
  if (!t) return false;
  return NOVEL_CJK_KEYWORDS.some((kw) => t.includes(kw)) || NOVEL_LATIN_RE.test(t);
}

export function classifyBangumiBookType(
  userTags: string[],
  subjectTags: string[],
): 'manga' | 'novel' {
  // User's own explicit tags take precedence over crowd tags
  const userNovel = userTags.some(isNovelTag);
  const userManga = userTags.some(isMangaTag);
  if (userNovel && !userManga) return 'novel';
  if (userManga && !userNovel) return 'manga';

  let mangaScore = 0;
  let novelScore = 0;
  for (const tag of subjectTags) {
    if (isNovelTag(tag)) novelScore++;
    else if (isMangaTag(tag)) mangaScore++;
  }

  return mangaScore > novelScore ? 'manga' : 'novel';
}

function mapStatus(collType: number): MediaStatus | null {
  if (collType === 1) return 'wish';
  if (collType === 2) return 'done';
  if (collType === 3) return 'doing';
  return null;
}

function mapSubjectType(
  subjectType: number,
  userTags: string[],
  subjectTags: string[],
): MediaType | null {
  if (subjectType === 2) return 'anime';
  if (subjectType === 6) return 'movie';
  if (subjectType === 1) return classifyBangumiBookType(userTags, subjectTags);
  return null;
}

function extractDateYMD(updatedAt?: string): string {
  if (updatedAt) {
    const match = updatedAt.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
  }
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatProgress(
  mediaType: MediaType,
  item: BangumiCollectionItem,
): string | undefined {
  const epStatus = item.ep_status ?? 0;
  const volStatus = item.vol_status ?? 0;
  const totalEps = item.subject?.eps ?? 0;
  const totalVols = item.subject?.volumes ?? 0;

  if (mediaType === 'novel' || mediaType === 'manga') {
    if (volStatus > 0) {
      return totalVols > 0 ? `${volStatus} / ${totalVols} 卷` : `第 ${volStatus} 卷`;
    }
    if (epStatus > 0) {
      return totalEps > 0 ? `${epStatus} / ${totalEps} 话` : `第 ${epStatus} 话`;
    }
    return undefined;
  }

  if (epStatus > 0) {
    return totalEps > 0 ? `${epStatus} / ${totalEps} 集` : `第 ${epStatus} 集`;
  }
  return undefined;
}

export function mapBangumiCollectionItem(
  raw: BangumiCollectionItem,
  coverProxyPrefix = '/api/cover?url=',
): MediaItem | null {
  const status = mapStatus(raw.type);
  if (!status || !raw.subject) return null;

  const userTags = Array.isArray(raw.tags) ? raw.tags.filter(Boolean) : [];
  const subjectTagNames = Array.isArray(raw.subject.tags)
    ? raw.subject.tags.map((t) => t.name).filter(Boolean)
    : [];

  const mediaType = mapSubjectType(raw.subject_type, userTags, subjectTagNames);
  if (!mediaType) return null;

  const cn = (raw.subject.name_cn ?? '').trim();
  const orig = (raw.subject.name ?? '').trim();
  const title = cn || orig;
  if (!title) return null;
  const originalTitle = cn && orig && cn !== orig ? orig : undefined;

  const rawCover =
    raw.subject.images?.common ||
    raw.subject.images?.medium ||
    raw.subject.images?.large ||
    raw.subject.images?.small ||
    '';

  const cover =
    rawCover && rawCover.startsWith('https://')
      ? `${coverProxyPrefix}${encodeURIComponent(rawCover)}`
      : getDefaultMediaCover(mediaType);

  const rating =
    typeof raw.rate === 'number' && raw.rate > 0
      ? Math.max(1, Math.min(5, Math.round(raw.rate / 2)))
      : undefined;

  const mergedTags = Array.from(
    new Set([...userTags, ...subjectTagNames.slice(0, 3)]),
  ).slice(0, 4);

  return {
    id: `bgm-${raw.subject_id}`,
    bangumiId: raw.subject_id,
    title,
    originalTitle,
    type: mediaType,
    status,
    cover,
    rating,
    date: extractDateYMD(raw.updated_at),
    progress: formatProgress(mediaType, raw),
    comment: (raw.comment ?? '').trim(),
    tags: mergedTags,
    source: 'bangumi',
    demo: false,
  };
}

const BGM_SUBJECT_TYPES = [2, 1, 6] as const;
const PAGE_LIMIT = 50;

export async function fetchBangumiUserMedia(
  username: string,
  userAgent: string,
  fetchImpl: typeof fetch = fetch,
  options: { maxPagesPerType?: number; timeoutMs?: number } = {},
): Promise<BangumiFetchResult> {
  const cleanUser = username.trim();
  if (!cleanUser) {
    throw new Error('Bangumi username is empty');
  }

  const maxPages = Math.max(1, options.maxPagesPerType ?? 3);
  const timeoutMs = options.timeoutMs ?? 8000;
  const headers: Record<string, string> = {
    'User-Agent': userAgent,
    Accept: 'application/json',
  };

  async function fetchJson(url: string): Promise<BangumiCollectionsResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { headers, signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Bangumi API HTTP ${res.status} for ${url}`);
      }
      return (await res.json()) as BangumiCollectionsResponse;
    } finally {
      clearTimeout(timer);
    }
  }

  const base = `https://api.bgm.tv/v0/users/${encodeURIComponent(cleanUser)}/collections`;
  const bySubjectId = new Map<number, MediaItem>();
  let truncated = false;

  await Promise.all(
    BGM_SUBJECT_TYPES.map(async (subjectType) => {
      // Prioritize doing (type=3) first + page 0 of all collections so AniCh watching never gets cut off
      const [doingRes, page0Res] = await Promise.all([
        fetchJson(`${base}?subject_type=${subjectType}&type=3&limit=${PAGE_LIMIT}&offset=0`),
        fetchJson(`${base}?subject_type=${subjectType}&limit=${PAGE_LIMIT}&offset=0`),
      ]);

      const rawPages: BangumiCollectionItem[][] = [
        doingRes.data ?? [],
        page0Res.data ?? [],
      ];

      const total = page0Res.total ?? (page0Res.data?.length ?? 0);
      const pagesNeeded = Math.min(maxPages, Math.ceil(total / PAGE_LIMIT));
      if (total > maxPages * PAGE_LIMIT) {
        truncated = true;
      }

      if (pagesNeeded > 1) {
        const extraOffsets = Array.from(
          { length: pagesNeeded - 1 },
          (_, i) => (i + 1) * PAGE_LIMIT,
        );
        const extraPages = await Promise.all(
          extraOffsets.map((offset) =>
            fetchJson(`${base}?subject_type=${subjectType}&limit=${PAGE_LIMIT}&offset=${offset}`),
          ),
        );
        for (const p of extraPages) {
          rawPages.push(p.data ?? []);
        }
      }

      for (const batch of rawPages) {
        for (const rawItem of batch) {
          if (bySubjectId.has(rawItem.subject_id)) continue;
          const mapped = mapBangumiCollectionItem(rawItem);
          if (mapped) bySubjectId.set(rawItem.subject_id, mapped);
        }
      }
    }),
  );

  const items = Array.from(bySubjectId.values()).sort((a, b) =>
    b.date.localeCompare(a.date),
  );

  return { items, truncated };
}
