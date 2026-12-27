import { describe, expect, it } from 'vitest';
import { siteConfig } from '../src/config/site';

describe('siteConfig', () => {
  it('uses the approved site name and default author handle', () => {
    expect(siteConfig.title).toBe('可能是空白');
    expect(siteConfig.author).toBe('tpa_dada');
    expect(siteConfig.heroQuotes.length).toBeGreaterThanOrEqual(2);
  });

  it('exposes the required primary navigation links', () => {
    const hrefs = siteConfig.nav.map((item) => item.href);
    expect(hrefs).toEqual(
      expect.arrayContaining(['/', '/archives', '/categories', '/media', '/about']),
    );
  });

  it('uses local default image paths and keeps optional Giscus disabled by default', () => {
    expect(siteConfig.defaultPostCover.startsWith('/images/')).toBe(true);
    expect(siteConfig.heroHomeImage.startsWith('/images/')).toBe(true);
    expect(siteConfig.heroInnerImage.startsWith('/images/')).toBe(true);
    expect(siteConfig.avatar.startsWith('/images/')).toBe(true);
    expect(siteConfig.giscus.enabled).toBe(false);
  });
});
