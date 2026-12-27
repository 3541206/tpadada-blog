import { describe, expect, it } from 'vitest';
import mediaData from '../src/data/media.json';
import {
  computeMediaStats,
  filterMedia,
  getDefaultMediaCover,
  getRecentMedia,
  getStatusLabel,
  getTypeLabel,
  mergeMediaItems,
  normalizeTitleKey,
  parseMediaList,
  type MediaItem,
} from '../src/lib/media';

const rawSample = [
  {
    id: 'frieren',
    title: '葬送的芙莉莲',
    type: 'anime',
    status: 'done',
    cover: '/images/media/anime-1.svg',
    rating: 5,
    date: '2026-11-18',
    progress: '28 / 28 集',
    comment: '温柔又克制的旅途，像把时间拉长后重新看一遍告别。',
    tags: ['奇幻', '治愈'],
    bangumiId: 400602,
    demo: false,
  },
  {
    id: 'wish-film',
    title: '海街日记',
    type: 'movie',
    status: 'wish',
    cover: 'auto',
    date: '2026-12-20',
    comment: '留到下一个下雨的周末再看。',
    tags: ['日常', '是枝裕和'],
    demo: true,
  },
  {
    id: 'legacy-book',
    title: '树上的男爵',
    type: 'book',
    status: 'doing',
    cover: '',
    rating: 4,
    date: '2026-12-24',
    progress: '62%',
    comment: '轻盈得不像一部历史寓言。',
    tags: ['文学', '卡尔维诺'],
    demo: true,
  },
  {
    id: 'yotsuba',
    title: '四叶妹妹！',
    type: 'manga',
    status: 'doing',
    cover: '',
    rating: 5,
    date: '2026-12-26',
    progress: '10 / 15 卷',
    comment: '翻两页心情就能晴朗起来的日常漫画。',
    tags: ['日常', '漫画'],
    demo: false,
  },
];

describe('media utilities', () => {
  it('coerces legacy book type to novel and fills default local covers when cover is empty or auto', () => {
    const items = parseMediaList(rawSample);
    expect(items).toHaveLength(4);
    expect(items[1].status).toBe('wish');
    expect(items[1].rating).toBeUndefined();
    expect(items[1].cover).toBe(getDefaultMediaCover('movie'));
    expect(items[2].type).toBe('novel');
    expect(items[2].cover).toBe(getDefaultMediaCover('novel'));
    expect(items[3].type).toBe('manga');
    expect(items[3].cover).toBe(getDefaultMediaCover('manga'));
    expect(items[3].source).toBe('local');
  });

  it('rejects out-of-range ratings', () => {
    expect(() => parseMediaList([{ ...rawSample[0], rating: 6 }])).toThrow();
    expect(() => parseMediaList([{ ...rawSample[0], rating: 0 }])).toThrow();
  });

  it('filters across all 4 types and 3 statuses and exposes Chinese labels', () => {
    const items: MediaItem[] = parseMediaList(rawSample);
    expect(filterMedia(items, 'all', 'all')).toHaveLength(4);
    expect(filterMedia(items, 'anime', 'all').map((i) => i.id)).toEqual(['frieren']);
    expect(filterMedia(items, 'novel', 'doing').map((i) => i.id)).toEqual(['legacy-book']);
    expect(filterMedia(items, 'manga', 'doing').map((i) => i.id)).toEqual(['yotsuba']);
    expect(getTypeLabel('movie')).toBe('影视');
    expect(getTypeLabel('novel')).toBe('小说');
    expect(getTypeLabel('manga')).toBe('漫画');
    expect(getStatusLabel('manga', 'doing')).toBe('在读');
    expect(getStatusLabel('novel', 'wish')).toBe('想读');
    expect(getStatusLabel('movie', 'done')).toBe('已看');
  });

  it('computes 4-category stats and recent media sorted by date descending', () => {
    const items = parseMediaList(rawSample);
    expect(computeMediaStats(items)).toEqual({
      total: 4,
      anime: 1,
      movie: 1,
      novel: 1,
      manga: 1,
      doing: 2,
      wish: 1,
      done: 1,
    });

    const recent = getRecentMedia(items, 2);
    expect(recent.map((i) => i.id)).toEqual(['yotsuba', 'legacy-book']);
  });

  it('merges remote Bangumi items by dropping demo placeholders, deduping by bangumiId/title, and preserving local comments', () => {
    const local = parseMediaList(rawSample);

    // Fallback when remote is empty keeps demo items intact
    expect(mergeMediaItems(local, []).map((i) => i.id)).toEqual([
      'yotsuba',
      'legacy-book',
      'wish-film',
      'frieren',
    ]);

    const remote: MediaItem[] = parseMediaList([
      {
        id: 'bgm-400602',
        bangumiId: 400602,
        title: '葬送的芙莉莲',
        type: 'anime',
        status: 'doing',
        cover: '/api/cover?url=https%3A%2F%2Flain.bgm.tv%2Fr%2F400%2Fpic%2Fcover%2Fl%2F13%2Fc5%2F400602_ZI8Y9.jpg',
        rating: 5,
        date: '2026-12-27',
        progress: '20 / 28 集',
        comment: '',
        tags: ['奇幻'],
        source: 'bangumi',
        demo: false,
      },
      {
        id: 'bgm-2000',
        bangumiId: 2000,
        title: '无头骑士异闻录',
        type: 'anime',
        status: 'done',
        cover: '/api/cover?url=https%3A%2F%2Flain.bgm.tv%2Ftest.jpg',
        date: '2026-12-25',
        comment: '群像剧神作',
        tags: ['群像'],
        source: 'bangumi',
        demo: false,
      },
    ]);

    const merged = mergeMediaItems(local, remote);
    // Demo items ('wish-film', 'legacy-book') dropped; real local ('yotsuba') kept; 'frieren' deduped
    expect(merged.map((i) => i.title)).toEqual(['葬送的芙莉莲', '四叶妹妹！', '无头骑士异闻录']);
    const frieren = merged.find((i) => i.bangumiId === 400602)!;
    expect(frieren.status).toBe('doing');
    expect(frieren.progress).toBe('20 / 28 集');
    expect(frieren.comment).toBe('温柔又克制的旅途，像把时间拉长后重新看一遍告别。');
    expect(normalizeTitleKey('  葬送的 芙莉莲 ')).toBe('葬送的芙莉莲');
  });

  it('uses generic untitled fallback SVGs (no hardcoded demo titles) for getDefaultMediaCover', () => {
    expect(getDefaultMediaCover('anime')).toBe('/images/media/default-anime.svg');
    expect(getDefaultMediaCover('movie')).toBe('/images/media/default-movie.svg');
    expect(getDefaultMediaCover('novel')).toBe('/images/media/default-novel.svg');
    expect(getDefaultMediaCover('manga')).toBe('/images/media/default-manga.svg');
  });

  it('validates the project media.json dataset across all 4 categories and marks demo placeholders', () => {
    const parsed = parseMediaList(mediaData);
    const stats = computeMediaStats(parsed);
    expect(stats.anime).toBeGreaterThanOrEqual(2);
    expect(stats.movie).toBeGreaterThanOrEqual(2);
    expect(stats.novel).toBeGreaterThanOrEqual(2);
    expect(stats.manga).toBeGreaterThanOrEqual(1);
    expect(parsed.every((item) => item.demo === true)).toBe(true);
  });
});
