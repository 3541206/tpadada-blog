import { filterPublishedPosts, formatDateISO, sortPostsByDate, type PostEntry } from './posts';
import { getStatusLabel, getTypeLabel, type MediaItem } from './media';

export interface SearchRecord {
  kind: 'post' | 'media';
  title: string;
  subtitle: string;
  url: string;
  date: string;
  tags: string[];
  meta: string;
  isDemo?: boolean;
}

export function buildSearchIndex(posts: PostEntry[], media: MediaItem[]): SearchRecord[] {
  const published = sortPostsByDate(filterPublishedPosts(posts));
  const postRecords: SearchRecord[] = published.map((post) => ({
    kind: 'post',
    title: post.title,
    subtitle: post.description,
    url: `/posts/${post.slug}/`,
    date: formatDateISO(post.pubDate),
    tags: post.tags,
    meta: post.category,
  }));

  const mediaRecords: SearchRecord[] = [...media]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((item) => ({
      kind: 'media',
      title: item.title,
      subtitle: item.comment,
      url: `/media/?type=${item.type}#${encodeURIComponent(item.id)}`,
      date: item.date,
      tags: item.tags,
      meta: `${getTypeLabel(item.type)} · ${getStatusLabel(item.type, item.status)}`,
      ...(item.demo ? { isDemo: true } : {}),
    }));

  return [...postRecords, ...mediaRecords];
}

export function matchSearchQuery(index: SearchRecord[], query: string): SearchRecord[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];

  const tokens = normalized.split(/\s+/).filter(Boolean);
  return index.filter((record) => {
    const haystack = [
      record.title,
      record.subtitle,
      record.meta,
      record.tags.join(' '),
    ]
      .join(' ')
      .toLowerCase();

    return tokens.every((token) => haystack.includes(token));
  });
}
