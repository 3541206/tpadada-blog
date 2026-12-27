import { describe, expect, it } from 'vitest';
import {
  buildCategoryTree,
  buildTagCounts,
  estimateReadingTime,
  filterPublishedPosts,
  formatDateISO,
  getAdjacentPosts,
  groupPostsByYear,
  normalizePost,
  paginateItems,
  sortPostsByDate,
  type PostEntry,
} from '../src/lib/posts';

function makeRawPost(overrides: Partial<Parameters<typeof normalizePost>[0]> = {}) {
  return {
    slug: 'sample-post',
    title: '雨夜随笔',
    description: '一段安静的夜晚记录',
    pubDate: new Date('2026-12-20'),
    category: '随笔',
    tags: ['日常', '雨夜'],
    body: '这是一段用来测试字数与阅读时间计算的中文内容，包含 Astro 与 TypeScript 单词。',
    ...overrides,
  };
}

describe('posts utilities', () => {
  it('fills fallback cover when a post omits cover and defaults draft to false', () => {
    const post = normalizePost(makeRawPost({ cover: undefined }), '/images/posts/cover-1.jpg');
    expect(post.cover).toBe('/images/posts/cover-1.jpg');
    expect(post.draft).toBe(false);
  });

  it('excludes draft posts from published feeds', () => {
    const posts: PostEntry[] = [
      normalizePost(makeRawPost({ slug: 'live-1', draft: false }), '/images/posts/cover-1.jpg'),
      normalizePost(makeRawPost({ slug: 'secret-draft', draft: true }), '/images/posts/cover-1.jpg'),
      normalizePost(makeRawPost({ slug: 'live-2' }), '/images/posts/cover-1.jpg'),
    ];
    const published = filterPublishedPosts(posts);
    expect(published.map((p) => p.slug)).toEqual(['live-1', 'live-2']);
  });

  it('sorts posts by pubDate descending without mutating input', () => {
    const older = normalizePost(makeRawPost({ slug: 'older', pubDate: new Date('2025-11-01') }), '/images/posts/cover-1.jpg');
    const newer = normalizePost(makeRawPost({ slug: 'newer', pubDate: new Date('2026-12-25') }), '/images/posts/cover-1.jpg');
    const sorted = sortPostsByDate([older, newer]);
    expect(sorted.map((p) => p.slug)).toEqual(['newer', 'older']);
  });

  it('builds category tree, tag counts, and year groups accurately', () => {
    const posts = sortPostsByDate([
      normalizePost(makeRawPost({ slug: 'a', category: '随笔', tags: ['雨夜', '阅读'], pubDate: new Date('2026-12-10') }), '/images/posts/cover-1.jpg'),
      normalizePost(makeRawPost({ slug: 'b', category: '笔记', tags: ['Astro', '阅读'], pubDate: new Date('2026-08-05') }), '/images/posts/cover-1.jpg'),
      normalizePost(makeRawPost({ slug: 'c', category: '随笔', tags: ['生活'], pubDate: new Date('2025-10-01') }), '/images/posts/cover-1.jpg'),
    ]);

    const tree = buildCategoryTree(posts);
    expect(tree.find((n) => n.name === '随笔')?.count).toBe(2);
    expect(tree.find((n) => n.name === '笔记')?.count).toBe(1);

    const tags = buildTagCounts(posts);
    expect(tags[0]).toEqual({ name: '阅读', count: 2 });

    const years = groupPostsByYear(posts);
    expect(years.map((g) => [g.year, g.posts.length])).toEqual([
      [2026, 2],
      [2025, 1],
    ]);
  });

  it('computes CJK + Latin reading time with minimum of 1 minute', () => {
    const shortResult = estimateReadingTime('短句 hello world');
    expect(shortResult.words).toBe(4);
    expect(shortResult.minutes).toBe(1);

    const longBody = '字'.repeat(650);
    const longResult = estimateReadingTime(longBody);
    expect(longResult.words).toBe(650);
    expect(longResult.minutes).toBe(3);
  });

  it('returns adjacent prev/next posts and paginates safely', () => {
    const posts = sortPostsByDate([
      normalizePost(makeRawPost({ slug: 'p1', pubDate: new Date('2026-12-03') }), '/images/posts/cover-1.jpg'),
      normalizePost(makeRawPost({ slug: 'p2', pubDate: new Date('2026-12-02') }), '/images/posts/cover-1.jpg'),
      normalizePost(makeRawPost({ slug: 'p3', pubDate: new Date('2026-12-01') }), '/images/posts/cover-1.jpg'),
    ]);

    expect(getAdjacentPosts(posts, 'p1')).toEqual({ prev: null, next: posts[1] });
    expect(getAdjacentPosts(posts, 'p2')).toEqual({ prev: posts[0], next: posts[2] });
    expect(getAdjacentPosts(posts, 'p3')).toEqual({ prev: posts[1], next: null });

    const page2 = paginateItems(posts, 2, 2);
    expect(page2.totalPages).toBe(2);
    expect(page2.items.map((p) => p.slug)).toEqual(['p3']);
  });

  it('formats ISO dates and year groups in UTC so timezone offsets never shift dates', () => {
    const utcBoundary = new Date('2025-12-31T23:30:00.000Z');
    expect(formatDateISO(utcBoundary)).toBe('2025-12-31');

    const post = normalizePost(
      makeRawPost({ slug: 'utc-edge', pubDate: utcBoundary }),
      '/images/posts/cover-1.svg',
    );
    expect(groupPostsByYear([post]).map((g) => g.year)).toEqual([2025]);
  });
});
