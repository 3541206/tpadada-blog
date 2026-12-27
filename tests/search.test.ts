import { describe, expect, it } from 'vitest';
import { buildSearchIndex, matchSearchQuery } from '../src/lib/search';
import { normalizePost } from '../src/lib/posts';
import { parseMediaList } from '../src/lib/media';

describe('search utilities', () => {
  const posts = [
    normalizePost(
      {
        slug: 'cpp-notes',
        title: 'C++ 与 (2026) 工具箱笔记',
        description: '记录 [note] 里的零碎心得',
        pubDate: new Date('2026-12-10'),
        category: '笔记',
        tags: ['C++', '工具'],
        body: '正文内容',
      },
      '/images/posts/cover-1.jpg',
    ),
    normalizePost(
      {
        slug: 'hidden-draft',
        title: '绝密草稿',
        description: '不应该出现在搜索结果里',
        pubDate: new Date('2026-12-12'),
        category: '随笔',
        tags: ['草稿'],
        draft: true,
        body: 'draft body',
      },
      '/images/posts/cover-1.jpg',
    ),
  ];

  const media = parseMediaList([
    {
      id: 'frieren',
      title: '葬送的芙莉莲',
      type: 'anime',
      status: 'done',
      cover: '/images/media/anime-1.svg',
      rating: 5,
      date: '2026-11-18',
      comment: '慢节奏治愈番剧。',
      tags: ['治愈', 'Anime'],
      demo: true,
    },
  ]);

  it('excludes draft posts when building search index and flags demo media records', () => {
    const index = buildSearchIndex(posts, media);
    expect(index.some((r) => r.url.includes('hidden-draft'))).toBe(false);
    expect(index).toHaveLength(2);
    const mediaRec = index.find((r) => r.kind === 'media');
    expect(mediaRec?.isDemo).toBe(true);
  });

  it('returns empty results on blank queries and safely handles regex metacharacters', () => {
    const index = buildSearchIndex(posts, media);
    expect(matchSearchQuery(index, '')).toEqual([]);
    expect(matchSearchQuery(index, '   \t\n  ')).toEqual([]);

    expect(matchSearchQuery(index, 'c++').map((r) => r.title)).toEqual(['C++ 与 (2026) 工具箱笔记']);
    expect(matchSearchQuery(index, '(2026)').map((r) => r.title)).toEqual(['C++ 与 (2026) 工具箱笔记']);
    expect(matchSearchQuery(index, '[note]').map((r) => r.title)).toEqual(['C++ 与 (2026) 工具箱笔记']);
  });

  it('matches Chinese substrings and mixed-case tags across posts and media', () => {
    const index = buildSearchIndex(posts, media);
    expect(matchSearchQuery(index, '芙莉莲').map((r) => r.kind)).toEqual(['media']);
    expect(matchSearchQuery(index, 'anime').map((r) => r.title)).toEqual(['葬送的芙莉莲']);
  });
});
