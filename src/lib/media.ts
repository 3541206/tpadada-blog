import { z } from 'zod';

export const mediaTypeSchema = z.enum(['anime', 'movie', 'book']);
export const mediaStatusSchema = z.enum(['doing', 'wish', 'done']);

export type MediaType = z.infer<typeof mediaTypeSchema>;
export type MediaStatus = z.infer<typeof mediaStatusSchema>;

export const mediaItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  originalTitle: z.string().optional(),
  type: mediaTypeSchema,
  status: mediaStatusSchema,
  cover: z.string().min(1),
  rating: z.number().int().min(1).max(5).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  progress: z.string().optional(),
  comment: z.string(),
  tags: z.array(z.string()).default([]),
});

export type MediaItem = z.infer<typeof mediaItemSchema>;

const mediaListSchema = z.array(mediaItemSchema);

export function parseMediaList(raw: unknown): MediaItem[] {
  return mediaListSchema.parse(raw);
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
  book: number;
  doing: number;
  wish: number;
  done: number;
} {
  let anime = 0;
  let movie = 0;
  let book = 0;
  let doing = 0;
  let wish = 0;
  let done = 0;

  for (const item of items) {
    if (item.type === 'anime') anime++;
    else if (item.type === 'movie') movie++;
    else if (item.type === 'book') book++;

    if (item.status === 'doing') doing++;
    else if (item.status === 'wish') wish++;
    else if (item.status === 'done') done++;
  }

  return { total: items.length, anime, movie, book, doing, wish, done };
}

export function getRecentMedia(items: MediaItem[], limit = 4): MediaItem[] {
  return [...items]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, Math.max(0, limit));
}

export function getStatusLabel(type: MediaType, status: MediaStatus): string {
  if (type === 'book') {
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
  if (type === 'movie') return '电影';
  return '书籍';
}
