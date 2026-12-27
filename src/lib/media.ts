import { z } from 'zod';

export const mediaTypeSchema = z.preprocess(
  (val) => (val === 'book' ? 'novel' : val),
  z.enum(['anime', 'movie', 'novel', 'manga']),
);

export const mediaStatusSchema = z.enum(['doing', 'wish', 'done']);
export const mediaSourceSchema = z.enum(['local', 'bangumi']);

export type MediaType = z.infer<typeof mediaTypeSchema>;
export type MediaStatus = z.infer<typeof mediaStatusSchema>;
export type MediaSource = z.infer<typeof mediaSourceSchema>;

export function getDefaultMediaCover(type: MediaType): string {
  switch (type) {
    case 'anime':
      return '/images/media/default-anime.svg';
    case 'movie':
      return '/images/media/default-movie.svg';
    case 'manga':
      return '/images/media/default-manga.svg';
    case 'novel':
    default:
      return '/images/media/default-novel.svg';
  }
}

export const mediaItemSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    originalTitle: z.string().optional(),
    type: mediaTypeSchema,
    status: mediaStatusSchema,
    cover: z.string().optional().default(''),
    rating: z.number().int().min(1).max(5).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    progress: z.string().optional(),
    comment: z.string().default(''),
    tags: z.array(z.string()).default([]),
    bangumiId: z.number().int().positive().optional(),
    source: mediaSourceSchema.default('local'),
    demo: z.boolean().default(false),
  })
  .transform((item) => {
    const trimmedCover = (item.cover ?? '').trim();
    const resolvedCover =
      trimmedCover.length === 0 || trimmedCover.toLowerCase() === 'auto'
        ? getDefaultMediaCover(item.type)
        : trimmedCover;
    return {
      ...item,
      cover: resolvedCover,
    };
  });

export type MediaItem = z.infer<typeof mediaItemSchema>;

const mediaListSchema = z.array(mediaItemSchema);

export function parseMediaList(raw: unknown): MediaItem[] {
  return mediaListSchema.parse(raw);
}

export function normalizeTitleKey(title: string): string {
  return title.replace(/\s+/g, '').trim().toLowerCase();
}

export function filterMedia(
  items: MediaItem[],
  type: MediaType | 'all',
  status: MediaStatus | 'all',
): MediaItem[] {
  return items.filter((item) => {
    const matchType = type === 'all' || item.type === type;
    const matchStatus = status === 'all' || item.status === status;
    return matchType && matchStatus;
  });
}

export function computeMediaStats(items: MediaItem[]): {
  total: number;
  anime: number;
  movie: number;
  novel: number;
  manga: number;
  doing: number;
  wish: number;
  done: number;
} {
  let anime = 0;
  let movie = 0;
  let novel = 0;
  let manga = 0;
  let doing = 0;
  let wish = 0;
  let done = 0;

  for (const item of items) {
    if (item.type === 'anime') anime++;
    else if (item.type === 'movie') movie++;
    else if (item.type === 'novel') novel++;
    else if (item.type === 'manga') manga++;

    if (item.status === 'doing') doing++;
    else if (item.status === 'wish') wish++;
    else if (item.status === 'done') done++;
  }

  return { total: items.length, anime, movie, novel, manga, doing, wish, done };
}

export function getRecentMedia(items: MediaItem[], limit = 4): MediaItem[] {
  return [...items]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, Math.max(0, limit));
}

export function mergeMediaItems(localItems: MediaItem[], remoteItems: MediaItem[]): MediaItem[] {
  if (remoteItems.length === 0) {
    return [...localItems].sort((a, b) => b.date.localeCompare(a.date));
  }

  const realLocal = localItems.filter((item) => !item.demo);
  const localByBgm = new Map<number, MediaItem>();
  const localByTitle = new Map<string, MediaItem>();
  const consumedLocalIds = new Set<string>();

  for (const item of realLocal) {
    if (item.bangumiId !== undefined) localByBgm.set(item.bangumiId, item);
    localByTitle.set(normalizeTitleKey(item.title), item);
  }

  const merged: MediaItem[] = [];
  for (const remote of remoteItems) {
    const matched =
      (remote.bangumiId !== undefined ? localByBgm.get(remote.bangumiId) : undefined) ??
      localByTitle.get(normalizeTitleKey(remote.title));

    if (matched) {
      consumedLocalIds.add(matched.id);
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
    if (!consumedLocalIds.has(local.id)) {
      merged.push(local);
    }
  }

  return merged.sort((a, b) => b.date.localeCompare(a.date));
}

export function getStatusLabel(type: MediaType, status: MediaStatus): string {
  if (type === 'novel' || type === 'manga') {
    if (status === 'doing') return '在读';
    if (status === 'wish') return '想读';
    return '已读';
  }
  if (status === 'doing') return '在看';
  if (status === 'wish') return '想看';
  return '已看';
}

export function getTypeLabel(type: MediaType): string {
  if (type === 'anime') return '追番';
  if (type === 'movie') return '影视';
  if (type === 'manga') return '漫画';
  return '小说';
}
