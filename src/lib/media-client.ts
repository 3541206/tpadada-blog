export type ClientMediaType = 'anime' | 'movie' | 'novel' | 'manga';
export type ClientMediaStatus = 'doing' | 'wish' | 'done';

export interface ClientMediaItem {
  id: string;
  title: string;
  originalTitle?: string;
  type: ClientMediaType;
  status: ClientMediaStatus;
  cover: string;
  rating?: number;
  date: string;
  progress?: string;
  comment: string;
  tags: string[];
  bangumiId?: number;
  source?: 'local' | 'bangumi';
  demo?: boolean;
}

export interface LiveMediaApiResponse {
  ok: boolean;
  username: string;
  syncedAt?: string;
  truncated?: boolean;
  items: ClientMediaItem[];
  error?: string;
}

export interface ClientMediaStats {
  total: number;
  anime: number;
  movie: number;
  novel: number;
  manga: number;
  doing: number;
  wish: number;
  done: number;
}

export interface ClientSearchRecord {
  kind: 'post' | 'media';
  title: string;
  subtitle: string;
  url: string;
  date: string;
  tags: string[];
  meta: string;
  isDemo?: boolean;
}

export function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeClientTitle(title: string): string {
  return title.replace(/\s+/g, '').trim().toLowerCase();
}

export function getClientTypeLabel(type: ClientMediaType): string {
  if (type === 'anime') return '追番';
  if (type === 'movie') return '影视';
  if (type === 'manga') return '漫画';
  return '小说';
}

export function getClientStatusLabel(type: ClientMediaType, status: ClientMediaStatus): string {
  if (type === 'novel' || type === 'manga') {
    if (status === 'doing') return '在读';
    if (status === 'wish') return '想读';
    return '已读';
  }
  if (status === 'doing') return '在看';
  if (status === 'wish') return '想看';
  return '已看';
}

function defaultClientCover(type: ClientMediaType): string {
  return `/images/media/default-${type}.svg`;
}

function safeCoverSrc(src: string, type: ClientMediaType): string {
  const trimmed = (src || '').trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
    return trimmed;
  }
  return defaultClientCover(type);
}

export function mergeClientMedia(
  localItems: ClientMediaItem[],
  remoteItems: ClientMediaItem[],
): ClientMediaItem[] {
  if (remoteItems.length === 0) {
    return [...localItems].sort((a, b) => b.date.localeCompare(a.date));
  }

  const realLocal = localItems.filter((item) => !item.demo);
  const localByBgm = new Map<number, ClientMediaItem>();
  const localByTitle = new Map<string, ClientMediaItem>();
  const consumedIds = new Set<string>();

  for (const item of realLocal) {
    if (item.bangumiId !== undefined) localByBgm.set(item.bangumiId, item);
    localByTitle.set(normalizeClientTitle(item.title), item);
  }

  const merged: ClientMediaItem[] = [];
  for (const remote of remoteItems) {
    const matched =
      (remote.bangumiId !== undefined ? localByBgm.get(remote.bangumiId) : undefined) ??
      localByTitle.get(normalizeClientTitle(remote.title));

    if (matched) {
      consumedIds.add(matched.id);
      merged.push({
        ...remote,
        id: matched.id || remote.id,
        comment: matched.comment.trim() ? matched.comment : remote.comment,
        tags: remote.tags.length > 0 ? remote.tags : matched.tags,
        originalTitle: remote.originalTitle || matched.originalTitle,
        rating: remote.rating ?? matched.rating,
      });
    } else {
      merged.push(remote);
    }
  }

  for (const local of realLocal) {
    if (!consumedIds.has(local.id)) merged.push(local);
  }

  return merged.sort((a, b) => b.date.localeCompare(a.date));
}

export function computeClientStats(items: ClientMediaItem[]): ClientMediaStats {
  const stats: ClientMediaStats = {
    total: items.length,
    anime: 0,
    movie: 0,
    novel: 0,
    manga: 0,
    doing: 0,
    wish: 0,
    done: 0,
  };
  for (const item of items) {
    if (item.type === 'anime') stats.anime++;
    else if (item.type === 'movie') stats.movie++;
    else if (item.type === 'novel') stats.novel++;
    else if (item.type === 'manga') stats.manga++;

    if (item.status === 'doing') stats.doing++;
    else if (item.status === 'wish') stats.wish++;
    else if (item.status === 'done') stats.done++;
  }
  return stats;
}

export function mediaItemToSearchRecord(item: ClientMediaItem): ClientSearchRecord {
  return {
    kind: 'media',
    title: item.title,
    subtitle: item.comment || item.originalTitle || '',
    url: `/media/?type=${item.type}#${encodeURIComponent(item.id)}`,
    date: item.date,
    tags: item.tags,
    meta: `${getClientTypeLabel(item.type)} · ${getClientStatusLabel(item.type, item.status)}`,
    ...(item.demo ? { isDemo: true } : {}),
  };
}

function renderStarsHtml(rating?: number): string {
  if (rating === undefined) {
    return '<span class="text-[11px] text-[var(--text-muted)]">待记录评分</span>';
  }
  const stars = [1, 2, 3, 4, 5]
    .map(
      (n) =>
        `<svg class="h-3.5 w-3.5 ${n <= rating ? 'fill-current' : 'fill-none opacity-35'}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    )
    .join('');
  return `<div class="flex items-center gap-0.5 text-amber-500" aria-label="评分 ${rating} / 5">${stars}</div>`;
}

export function buildMediaCardHtml(item: ClientMediaItem, compact: boolean): string {
  const statusLabel = getClientStatusLabel(item.type, item.status);
  const typeLabel = getClientTypeLabel(item.type);
  const detailHref = `/media/?type=${encodeURIComponent(item.type)}#${encodeURIComponent(item.id)}`;
  const safeCover = escapeHtml(safeCoverSrc(item.cover, item.type));
  const safeTitle = escapeHtml(item.title);
  const safeOrig = item.originalTitle ? escapeHtml(item.originalTitle) : '';
  const safeProgress = item.progress ? escapeHtml(item.progress) : '';
  const safeComment = escapeHtml(item.comment || '');
  const safeDate = escapeHtml(item.date);
  const safeId = escapeHtml(item.id);
  const statusStyle =
    item.status === 'doing'
      ? 'bg-[#4A6FA5]/90 text-white'
      : item.status === 'done'
        ? 'bg-slate-800/80 text-white'
        : 'bg-amber-700/85 text-white';

  if (compact) {
    return `
      <article data-media-card data-type="${escapeHtml(item.type)}" data-status="${escapeHtml(item.status)}" class="group flex flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 transition-all duration-200 hover:-translate-y-0.5">
        <a href="${detailHref}" class="block">
          <div class="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-[var(--bg-pill)]">
            <img src="${safeCover}" alt="${safeTitle}" class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" loading="lazy" decoding="async" />
          </div>
        </a>
        <div class="mt-2.5 flex flex-1 flex-col gap-1">
          <div class="flex items-center justify-between gap-1.5">
            <h3 class="truncate text-sm font-semibold text-[var(--text-heading)]" title="${safeTitle}">
              <a href="${detailHref}" class="transition-colors hover:text-[var(--accent)]">${safeTitle}</a>
            </h3>
            <span class="shrink-0 rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]">${escapeHtml(statusLabel)}</span>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-1 text-xs">
            ${renderStarsHtml(item.rating)}
            ${safeProgress ? `<span class="rounded bg-[var(--bg-pill)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">${safeProgress}</span>` : ''}
          </div>
        </div>
      </article>
    `;
  }

  const hasLongComment = (item.comment || '').length > 24;
  const tagsHtml = (item.tags || [])
    .slice(0, 2)
    .map((t) => `<span class="rounded bg-[var(--bg-pill)] px-1.5 py-0.5">#${escapeHtml(t)}</span>`)
    .join('');

  const bgmLinkHtml =
    typeof item.bangumiId === 'number' && item.bangumiId > 0
      ? `<a href="https://bgm.tv/subject/${item.bangumiId}" target="_blank" rel="noopener noreferrer" class="shrink-0 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)] transition-opacity hover:opacity-80" title="在 Bangumi 查看词条">BGM ↗</a>`
      : '';

  return `
    <article id="${safeId}" data-media-card data-type="${escapeHtml(item.type)}" data-status="${escapeHtml(item.status)}" class="group flex scroll-mt-24 flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 transition-all duration-200 hover:-translate-y-0.5">
      <div class="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-[var(--bg-pill)]">
        <img src="${safeCover}" alt="${safeTitle}" class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" loading="lazy" decoding="async" />
        <span class="absolute left-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm ${statusStyle}">${escapeHtml(statusLabel)}</span>
        <span class="absolute right-2 top-2 rounded-full bg-black/45 px-2 py-0.5 text-[11px] text-white/95 backdrop-blur-sm">${escapeHtml(typeLabel)}</span>
      </div>
      <div class="mt-2.5 flex flex-1 flex-col gap-1">
        <div class="flex items-center justify-between gap-1.5">
          <h3 class="truncate text-[15px] font-semibold text-[var(--text-heading)]" title="${safeTitle}">${safeTitle}</h3>
          ${bgmLinkHtml}
        </div>
        ${safeOrig ? `<p class="truncate text-xs text-[var(--text-muted)]">${safeOrig}</p>` : ''}
        <div class="flex flex-wrap items-center justify-between gap-1 text-xs">
          ${renderStarsHtml(item.rating)}
          ${safeProgress ? `<span class="rounded bg-[var(--bg-pill)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">${safeProgress}</span>` : ''}
        </div>
        ${
          safeComment
            ? `<div class="mt-1.5">
                <p data-media-comment class="text-xs leading-relaxed text-[var(--text-primary)]/90 ${hasLongComment ? 'line-clamp-2' : ''}">${safeComment}</p>
                ${hasLongComment ? '<button type="button" data-comment-toggle aria-expanded="false" class="mt-1 text-[11px] font-medium text-[var(--accent)] transition-opacity hover:opacity-80">展开短评</button>' : ''}
              </div>`
            : ''
        }
        <div class="mt-auto flex flex-wrap items-center justify-between gap-1.5 pt-2.5 text-[11px] text-[var(--text-muted)]">
          <time datetime="${safeDate}" class="tabular-nums">${safeDate}</time>
          <div class="flex flex-wrap gap-1">${tagsHtml}</div>
        </div>
      </div>
    </article>
  `;
}

let cachedGoodResponse: LiveMediaApiResponse | null = null;
let inFlightPromise: Promise<LiveMediaApiResponse> | null = null;

export function resetLiveMediaClientCache(): void {
  cachedGoodResponse = null;
  inFlightPromise = null;
}

export async function fetchLiveMediaApi(forceRefresh = false): Promise<LiveMediaApiResponse> {
  if (!forceRefresh && cachedGoodResponse) {
    return cachedGoodResponse;
  }
  if (!forceRefresh && inFlightPromise) {
    return inFlightPromise;
  }

  const url = forceRefresh ? '/api/media?refresh=1' : '/api/media';
  const req = fetch(url, { headers: { Accept: 'application/json' } })
    .then(async (res): Promise<LiveMediaApiResponse> => {
      if (!res.ok) {
        return { ok: false, username: '', items: [], error: `HTTP ${res.status}` };
      }
      const data = (await res.json()) as LiveMediaApiResponse;
      if (!data || !Array.isArray(data.items)) {
        return { ok: false, username: '', items: [], error: 'Invalid payload' };
      }
      if (data.ok) {
        cachedGoodResponse = data;
      }
      return data;
    })
    .catch((err): LiveMediaApiResponse => ({
      ok: false,
      username: '',
      items: [],
      error: err instanceof Error ? err.message : 'Network error',
    }))
    .finally(() => {
      if (inFlightPromise === req) {
        inFlightPromise = null;
      }
    });

  if (!forceRefresh) {
    inFlightPromise = req;
  }
  return req;
}
