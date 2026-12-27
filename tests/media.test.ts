import { describe, expect, it } from 'vitest';
import mediaData from '../src/data/media.json';
import {
  computeMediaStats,
  filterMedia,
  getRecentMedia,
  parseMediaList,
  type MediaItem,
} from '../src/lib/media';

const rawSample = [
  {
    id: 'frieren',
    title: '葬送的芙莉莲',
    type: 'anime',
    status: 'done',
    cover: '/images/media/anime-1.jpg',
    rating: 5,
    date: '2026-11-18',
    progress: '28 / 28 集',
    comment: '温柔又克制的旅途，像把时间拉长后重新看一遍告别。',
    tags: ['奇幻', '治愈'],
  },
  {
    id: 'wish-film',
    title: '海街日记',
    type: 'movie',
    status: 'wish',
    cover: '/images/media/movie-1.jpg',
    date: '2026-12-20',
    comment: '留到下一个下雨的周末再看。',
    tags: ['日常', '是枝裕和'],
  },
  {
    id: 'book-reading',
    title: '树上的男爵',
    type: 'book',
    status: 'doing',
    cover: '/images/media/book-1.svg',
    rating: 4,
    date: '2026-12-24',
    progress: '62%',
    comment: '轻盈得不像一部历史寓言。',
    tags: ['文学', '卡尔维诺'],
  },
];

describe('media utilities', () => {
  it('parses valid media items including wish items without rating or progress', () => {
    const items = parseMediaList(rawSample);
    expect(items).toHaveLength(3);
    expect(items[1].status).toBe('wish');
    expect(items[1].rating).toBeUndefined();
    expect(items[1].progress).toBeUndefined();
  });

  it('rejects out-of-range ratings', () => {
    expect(() =>
      parseMediaList([{ ...rawSample[0], rating: 6 }]),
    ).toThrow();
    expect(() =>
      parseMediaList([{ ...rawSample[0], rating: 0 }]),
    ).toThrow();
  });

  it('filters across both type and status axes', () => {
    const items: MediaItem[] = parseMediaList(rawSample);
    expect(filterMedia(items, 'all', 'all')).toHaveLength(3);
    expect(filterMedia(items, 'anime', 'all').map((i) => i.id)).toEqual(['frieren']);
    expect(filterMedia(items, 'all', 'wish').map((i) => i.id)).toEqual(['wish-film']);
    expect(filterMedia(items, 'book', 'doing').map((i) => i.id)).toEqual(['book-reading']);
    expect(filterMedia(items, 'anime', 'wish')).toEqual([]);
  });

  it('computes summary stats and recent media sorted by date descending', () => {
    const items = parseMediaList(rawSample);
    expect(computeMediaStats(items)).toEqual({
      total: 3,
      anime: 1,
      movie: 1,
      book: 1,
      doing: 1,
      wish: 1,
      done: 1,
    });

    const recent = getRecentMedia(items, 2);
    expect(recent.map((i) => i.id)).toEqual(['book-reading', 'wish-film']);
  });

  it('validates the project media.json dataset across all three media types and statuses', () => {
    const parsed = parseMediaList(mediaData);
    const stats = computeMediaStats(parsed);
    expect(stats.anime).toBeGreaterThanOrEqual(2);
    expect(stats.movie).toBeGreaterThanOrEqual(2);
    expect(stats.book).toBeGreaterThanOrEqual(2);
    expect(stats.doing).toBeGreaterThanOrEqual(1);
    expect(stats.wish).toBeGreaterThanOrEqual(1);
    expect(stats.done).toBeGreaterThanOrEqual(1);
  });
});
