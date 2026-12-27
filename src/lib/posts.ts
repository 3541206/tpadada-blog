export interface RawPostInput {
  slug: string;
  title: string;
  description: string;
  pubDate: Date;
  updatedDate?: Date;
  category: string;
  tags?: string[];
  cover?: string;
  draft?: boolean;
  body: string;
}

export interface PostEntry {
  slug: string;
  title: string;
  description: string;
  pubDate: Date;
  updatedDate?: Date;
  category: string;
  tags: string[];
  cover: string;
  draft: boolean;
  body: string;
}

export interface CategoryNode {
  name: string;
  count: number;
  posts: PostEntry[];
}

export interface TagCount {
  name: string;
  count: number;
}

export interface YearGroup {
  year: number;
  posts: PostEntry[];
}

export function normalizePost(raw: RawPostInput, fallbackCover: string): PostEntry {
  const cover = raw.cover && raw.cover.trim().length > 0 ? raw.cover.trim() : fallbackCover;
  return {
    slug: raw.slug,
    title: raw.title,
    description: raw.description,
    pubDate: raw.pubDate instanceof Date ? raw.pubDate : new Date(raw.pubDate),
    updatedDate: raw.updatedDate
      ? raw.updatedDate instanceof Date
        ? raw.updatedDate
        : new Date(raw.updatedDate)
      : undefined,
    category: raw.category,
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    cover,
    draft: Boolean(raw.draft),
    body: raw.body ?? '',
  };
}

export function filterPublishedPosts(posts: PostEntry[]): PostEntry[] {
  return posts.filter((post) => !post.draft);
}

export function sortPostsByDate(posts: PostEntry[]): PostEntry[] {
  return [...posts].sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime());
}

export function buildCategoryTree(posts: PostEntry[]): CategoryNode[] {
  const map = new Map<string, PostEntry[]>();
  for (const post of sortPostsByDate(posts)) {
    const list = map.get(post.category) ?? [];
    list.push(post);
    map.set(post.category, list);
  }
  return Array.from(map.entries())
    .map(([name, group]) => ({ name, count: group.length, posts: group }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
}

export function buildTagCounts(posts: PostEntry[]): TagCount[] {
  const counts = new Map<string, number>();
  for (const post of posts) {
    for (const tag of post.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
}

export function groupPostsByYear(posts: PostEntry[]): YearGroup[] {
  const map = new Map<number, PostEntry[]>();
  for (const post of sortPostsByDate(posts)) {
    const year = post.pubDate.getUTCFullYear();
    const list = map.get(year) ?? [];
    list.push(post);
    map.set(year, list);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([year, group]) => ({ year, posts: group }));
}

export function estimateReadingTime(body: string): { words: number; minutes: number } {
  const plain = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~\-]/g, ' ');

  const cjkChars = (plain.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g) ?? []).length;
  const nonCjk = plain.replace(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g, ' ');
  const latinWords = (nonCjk.match(/[A-Za-z0-9]+/g) ?? []).length;
  const words = cjkChars + latinWords;
  const minutes = Math.max(1, Math.ceil(words / 300));
  return { words, minutes };
}

export function getAdjacentPosts(
  sortedPosts: PostEntry[],
  slug: string,
): { prev: PostEntry | null; next: PostEntry | null } {
  const idx = sortedPosts.findIndex((p) => p.slug === slug);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? sortedPosts[idx - 1] : null,
    next: idx < sortedPosts.length - 1 ? sortedPosts[idx + 1] : null,
  };
}

export function paginateItems<T>(
  items: T[],
  page: number,
  pageSize: number,
): { items: T[]; page: number; totalPages: number } {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / safeSize));
  const clampedPage = Math.min(Math.max(1, Math.floor(page)), totalPages);
  const start = (clampedPage - 1) * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    page: clampedPage,
    totalPages,
  };
}

export function formatDateISO(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
