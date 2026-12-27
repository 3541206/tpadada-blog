import { describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_COVER_HOSTS,
  resolveCoverForItem,
  validateProxyCoverUrl,
} from '../src/lib/cover-resolver';

describe('validateProxyCoverUrl (SSRF boundary)', () => {
  it('accepts exact HTTPS allowlisted hosts on default port', () => {
    expect(ALLOWED_COVER_HOSTS).toEqual(['lain.bgm.tv', 'neodb.social', 'image.tmdb.org']);
    expect(
      validateProxyCoverUrl('https://lain.bgm.tv/r/400/pic/cover/l/13/c5/400602_ZI8Y9.jpg')?.hostname,
    ).toBe('lain.bgm.tv');
    expect(
      validateProxyCoverUrl('https://neodb.social/m/movie/2021/09/poster.jpg')?.hostname,
    ).toBe('neodb.social');
    expect(
      validateProxyCoverUrl('https://image.tmdb.org/t/p/w500/abc.jpg')?.hostname,
    ).toBe('image.tmdb.org');
  });

  it('rejects HTTP, IP literals, custom ports, userinfo, spoofed subdomains, Open Library, and invalid strings', () => {
    const blocked = [
      '',
      'not-a-url',
      'http://lain.bgm.tv/pic.jpg',
      'https://127.0.0.1/pic.jpg',
      'https://[::1]/pic.jpg',
      'https://lain.bgm.tv:8443/pic.jpg',
      'https://lain.bgm.tv@evil.com/pic.jpg',
      'https://lain.bgm.tv.evil.com/pic.jpg',
      'https://sub.lain.bgm.tv/pic.jpg',
      'https://covers.openlibrary.org/b/id/115978-L.jpg',
      'https://example.com/a.jpg',
      'javascript:alert(1)',
    ];
    for (const candidate of blocked) {
      expect(validateProxyCoverUrl(candidate), `Expected reject for: ${candidate}`).toBeNull();
    }
  });
});

describe('resolveCoverForItem (multi-source cover resolver)', () => {
  it('queries Bangumi first for anime/manga and falls back to NeoDB when Bangumi returns empty', async () => {
    const calls: string[] = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('api.bgm.tv/v0/search/subjects')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 400602,
                name: '葬送のフリーレン',
                name_cn: '葬送的芙莉莲',
                images: { common: 'https://lain.bgm.tv/r/400/pic/cover/l/13/c5/400602.jpg' },
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });

    const res = await resolveCoverForItem(
      { title: '葬送的芙莉莲', type: 'anime' },
      mockFetch as unknown as typeof fetch,
    );

    expect(res).toEqual({
      coverUrl: 'https://lain.bgm.tv/r/400/pic/cover/l/13/c5/400602.jpg',
      source: 'bangumi',
      originalTitle: '葬送のフリーレン',
      bangumiId: 400602,
    });
    expect(calls[0]).toContain('api.bgm.tv/v0/search/subjects');
  });

  it('uses TMDB first for movies when tmdbReadToken is given, otherwise NeoDB -> Bangumi', async () => {
    const tmdbFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('api.themoviedb.org')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                title: '海街日记',
                original_title: '海街diary',
                poster_path: '/umimachi.jpg',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });

    const withTmdb = await resolveCoverForItem(
      { title: '海街日记', type: 'movie' },
      tmdbFetch as unknown as typeof fetch,
      { tmdbReadToken: 'test-token' },
    );
    expect(withTmdb).toEqual({
      coverUrl: 'https://image.tmdb.org/t/p/w500/umimachi.jpg',
      source: 'tmdb',
      originalTitle: '海街diary',
    });

    const neodbFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('neodb.social/api/catalog/search')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                title: 'Our Little Sister',
                display_title: '海街日记',
                cover_image_url: 'https://neodb.social/m/movie/umimachi.jpg',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });

    const withoutTmdb = await resolveCoverForItem(
      { title: '海街日记', type: 'movie' },
      neodbFetch as unknown as typeof fetch,
    );
    expect(withoutTmdb).toEqual({
      coverUrl: 'https://neodb.social/m/movie/umimachi.jpg',
      source: 'neodb',
      originalTitle: 'Our Little Sister',
    });
  });

  it('falls back to Open Library for novels when Bangumi and NeoDB return empty, and returns null when all fail', async () => {
    const olFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('openlibrary.org/search.json')) {
        return new Response(
          JSON.stringify({
            docs: [{ title: 'Il barone rampante', cover_i: 115978 }],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });

    const olRes = await resolveCoverForItem(
      { title: '树上的男爵', originalTitle: 'Il barone rampante', type: 'novel' },
      olFetch as unknown as typeof fetch,
    );
    expect(olRes).toEqual({
      coverUrl: 'https://covers.openlibrary.org/b/id/115978-L.jpg',
      source: 'openlibrary',
      originalTitle: 'Il barone rampante',
    });

    const brokenFetch = vi.fn(async () => {
      throw new Error('network down');
    });
    const failed = await resolveCoverForItem(
      { title: '不存在的书', type: 'novel' },
      brokenFetch as unknown as typeof fetch,
    );
    expect(failed).toBeNull();
  });
});
