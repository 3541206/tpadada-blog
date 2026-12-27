import { describe, expect, it, vi } from 'vitest';
import {
  classifyBangumiBookType,
  fetchBangumiUserMedia,
  mapBangumiCollectionItem,
  type BangumiCollectionItem,
} from '../src/lib/bangumi';
import { getDefaultMediaCover } from '../src/lib/media';

function makeBgmItem(overrides: Partial<BangumiCollectionItem> = {}): BangumiCollectionItem {
  return {
    subject_id: 1001,
    subject_type: 2,
    type: 3,
    rate: 9,
    ep_status: 9,
    vol_status: 0,
    comment: '太好看了',
    tags: ['奇幻', '治愈'],
    updated_at: '2026-12-26T22:10:00+08:00',
    subject: {
      id: 1001,
      type: 2,
      name: 'KonoSuba',
      name_cn: '为美好的世界献上祝福！',
      eps: 10,
      volumes: 0,
      images: {
        common: 'https://lain.bgm.tv/r/400/pic/cover/l/aa/bb/1001.jpg',
        medium: 'https://lain.bgm.tv/r/800/pic/cover/l/aa/bb/1001.jpg',
        large: 'https://lain.bgm.tv/pic/cover/l/aa/bb/1001.jpg',
      },
      tags: [{ name: '搞笑', count: 500 }],
    },
    ...overrides,
  };
}

describe('bangumi mapper & paginated fetcher', () => {
  it('classifies Bangumi book entries into manga vs novel accurately without false positives on novels or comical', () => {
    expect(classifyBangumiBookType(['漫画'], [])).toBe('manga');
    expect(classifyBangumiBookType([], ['Manga', 'Slice of Life'])).toBe('manga');
    expect(classifyBangumiBookType(['轻小说'], ['漫画', '奇幻'])).toBe('novel');
    expect(classifyBangumiBookType([], ['单行本', '文学'])).toBe('novel');
    expect(classifyBangumiBookType([], ['comical', 'tragicomic'])).toBe('novel');
    expect(classifyBangumiBookType([], ['轻小说', '小说', '漫画'])).toBe('novel');
    expect(classifyBangumiBookType([], ['漫画', '日漫', '搞笑'])).toBe('manga');
    expect(classifyBangumiBookType([], [])).toBe('novel');
  });

  it('maps anime, movie, novel, and manga items and excludes dropped/on-hold statuses (4 & 5)', () => {
    const anime = mapBangumiCollectionItem(makeBgmItem())!;
    expect(anime).toMatchObject({
      id: 'bgm-1001',
      bangumiId: 1001,
      title: '为美好的世界献上祝福！',
      originalTitle: 'KonoSuba',
      type: 'anime',
      status: 'doing',
      rating: 5,
      progress: '9 / 10 集',
      date: '2026-12-26',
      source: 'bangumi',
      demo: false,
    });
    expect(anime.cover).toBe(
      `/api/cover?url=${encodeURIComponent('https://lain.bgm.tv/r/400/pic/cover/l/aa/bb/1001.jpg')}`,
    );

    const movie = mapBangumiCollectionItem(
      makeBgmItem({ subject_id: 2002, subject_type: 6, type: 2, rate: 7, ep_status: 1 }),
    )!;
    expect(movie.type).toBe('movie');
    expect(movie.status).toBe('done');
    expect(movie.rating).toBe(4);

    const manga = mapBangumiCollectionItem(
      makeBgmItem({
        subject_id: 3003,
        subject_type: 1,
        type: 3,
        vol_status: 4,
        ep_status: 0,
        subject: {
          id: 3003,
          type: 1,
          name: 'Yotsubato!',
          name_cn: '四叶妹妹！',
          eps: 0,
          volumes: 15,
          tags: [{ name: '漫画', count: 1000 }],
        },
      }),
    )!;
    expect(manga.type).toBe('manga');
    expect(manga.progress).toBe('4 / 15 卷');
    expect(manga.cover).toBe(getDefaultMediaCover('manga'));

    expect(mapBangumiCollectionItem(makeBgmItem({ type: 4 }))).toBeNull();
    expect(mapBangumiCollectionItem(makeBgmItem({ type: 5 }))).toBeNull();
  });

  it('handles sparse records: missing name_cn, missing images, rate 0, eps 0', () => {
    const sparse = mapBangumiCollectionItem(
      makeBgmItem({
        subject_id: 4004,
        type: 1,
        rate: 0,
        ep_status: 5,
        subject: {
          id: 4004,
          type: 2,
          name: 'Bleach',
          name_cn: '',
          eps: 0,
          volumes: 0,
          images: {},
          tags: [],
        },
      }),
    )!;

    expect(sparse.title).toBe('Bleach');
    expect(sparse.originalTitle).toBeUndefined();
    expect(sparse.rating).toBeUndefined();
    expect(sparse.progress).toBe('第 5 集');
    expect(sparse.cover).toBe(getDefaultMediaCover('anime'));
  });

  it('paginates collections prioritizing doing items, respects maxPagesPerType cap, and flags truncation', async () => {
    const calls: string[] = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      const parsed = new URL(url);
      const st = Number(parsed.searchParams.get('subject_type'));
      const collType = parsed.searchParams.get('type');
      const offset = Number(parsed.searchParams.get('offset') ?? '0');

      if (st === 2 && collType === '3') {
        return new Response(
          JSON.stringify({ total: 1, data: [makeBgmItem({ subject_id: 99, type: 3 })] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (st === 2 && !collType) {
        if (offset === 0) {
          return new Response(
            JSON.stringify({
              total: 120,
              data: [
                makeBgmItem({ subject_id: 99, type: 3 }),
                makeBgmItem({ subject_id: 100, type: 2 }),
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ total: 120, data: [makeBgmItem({ subject_id: 101 + offset, type: 2 })] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ total: 0, data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const result = await fetchBangumiUserMedia('1287062', 'test-agent/1.0', mockFetch as unknown as typeof fetch, {
      maxPagesPerType: 2,
    });

    expect(result.truncated).toBe(true);
    // Deduplicated subject_id 99 + 100 + offset 50 item (151)
    expect(result.items.map((i) => i.bangumiId)).toEqual(expect.arrayContaining([99, 100, 151]));
    expect(new Set(result.items.map((i) => i.bangumiId)).size).toBe(result.items.length);
    expect(calls.some((u) => u.includes('subject_type=2') && u.includes('type=3'))).toBe(true);
  });

  it('throws on upstream non-2xx responses', async () => {
    const failingFetch = vi.fn(async () => new Response('Server error', { status: 502 }));
    await expect(
      fetchBangumiUserMedia('1287062', 'test-agent/1.0', failingFetch as unknown as typeof fetch),
    ).rejects.toThrow(/502/);
  });
});
