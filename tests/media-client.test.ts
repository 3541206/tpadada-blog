import { describe, expect, it, vi } from 'vitest';
import {
  buildMediaCardHtml,
  computeClientStats,
  fetchLiveMediaApi,
  mediaItemToSearchRecord,
  mergeClientMedia,
  resetLiveMediaClientCache,
  type ClientMediaItem,
} from '../src/lib/media-client';

const sampleLocal: ClientMediaItem[] = [
  {
    id: 'demo-anime',
    title: '演示番剧',
    type: 'anime',
    status: 'done',
    cover: '/images/media/anime-1.svg',
    rating: 5,
    date: '2026-12-01',
    comment: '示例占位',
    tags: ['日常'],
    source: 'local',
    demo: true,
  },
  {
    id: 'real-novel',
    title: '自己手写的小说',
    type: 'novel',
    status: 'doing',
    cover: '/images/media/book-1.svg',
    date: '2026-12-20',
    comment: '非常喜欢这一段描写。',
    tags: ['文学'],
    source: 'local',
    demo: false,
  },
];

const sampleRemote: ClientMediaItem[] = [
  {
    id: 'bgm-123',
    bangumiId: 123,
    title: '<script>alert(1)</script>无头骑士异闻录',
    originalTitle: 'デュラララ!!',
    type: 'anime',
    status: 'doing',
    cover: '/api/cover?url=https%3A%2F%2Flain.bgm.tv%2Ftest.jpg',
    date: '2026-12-27',
    progress: '12 / 24 集',
    comment: '群像叙事非常精彩，每一条伏线最后都收得干脆利落，值得反复重温。',
    tags: ['群像', '都市'],
    source: 'bangumi',
    demo: false,
  },
];

describe('media-client browser utilities', () => {
  it('replaces demo placeholders with merged live + non-demo local entries and computes 4-type stats', () => {
    const merged = mergeClientMedia(sampleLocal, sampleRemote);
    expect(merged.map((i) => i.id)).toEqual(['bgm-123', 'real-novel']);
    expect(computeClientStats(merged)).toEqual({
      total: 2,
      anime: 1,
      movie: 0,
      novel: 1,
      manga: 0,
      doing: 2,
      wish: 0,
      done: 0,
    });
  });

  it('escapes HTML safely in rendered card markup, handles unrated wish/doing items, and links to bgm.tv', () => {
    const fullHtml = buildMediaCardHtml(sampleRemote[0], false);
    expect(fullHtml).not.toContain('<script>');
    expect(fullHtml).toContain('&lt;script&gt;');
    expect(fullHtml).toContain('待记录评分');
    expect(fullHtml).toContain('https://bgm.tv/subject/123');
    expect(fullHtml).toContain('scroll-mt-24');
    expect(fullHtml).toContain('loading="lazy"');
    expect(fullHtml).toContain('data-comment-toggle');

    const compactHtml = buildMediaCardHtml(sampleRemote[0], true);
    expect(compactHtml).toContain('/media/?type=anime#bgm-123');
    expect(compactHtml).not.toContain('<script>');
  });

  it('converts live Bangumi items into SearchModal records', () => {
    const rec = mediaItemToSearchRecord(sampleRemote[0]);
    expect(rec.kind).toBe('media');
    expect(rec.url).toBe('/media/?type=anime#bgm-123');
    expect(rec.meta).toBe('追番 · 在看');
  });

  it('rejects protocol-relative external cover URLs in buildMediaCardHtml', () => {
    const evilCard = buildMediaCardHtml(
      { ...sampleRemote[0], cover: '//evil.com/tracker.png' },
      true,
    );
    expect(evilCard).not.toContain('//evil.com');
    expect(evilCard).toContain('/images/media/default-anime.svg');
  });

  it('does not pin transient fetchLiveMediaApi errors and preserves last good result on failed force refresh', async () => {
    resetLiveMediaClientCache();
    const fetchSpy = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: true, username: '1287062', items: sampleRemote }),
          { status: 200 },
        ),
      )
      .mockRejectedValueOnce(new Error('refresh failed'));

    const origFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    try {
      const first = await fetchLiveMediaApi(false);
      expect(first.ok).toBe(false);

      // Retries cleanly after transient failure
      const second = await fetchLiveMediaApi(false);
      expect(second.ok).toBe(true);
      expect(second.items).toHaveLength(1);

      // Failed manual refresh does not clobber cached good result
      const failedRefresh = await fetchLiveMediaApi(true);
      expect(failedRefresh.ok).toBe(false);

      const subsequent = await fetchLiveMediaApi(false);
      expect(subsequent.ok).toBe(true);
      expect(subsequent.items).toHaveLength(1);
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    } finally {
      globalThis.fetch = origFetch;
      resetLiveMediaClientCache();
    }
  });
});
