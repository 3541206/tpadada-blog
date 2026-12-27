import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');

function walkHtmlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkHtmlFiles(full));
    } else if (entry.name.endsWith('.html')) {
      out.push(full);
    }
  }
  return out;
}

describe('dist build integrity', () => {
  it('emits all required static routes, 404, search index, and RSS feed', () => {
    const required = [
      'index.html',
      'media/index.html',
      'archives/index.html',
      'categories/index.html',
      'tags/index.html',
      'about/index.html',
      '404.html',
      'search.json',
      'rss.xml',
      'posts/astro-quiet-nest/index.html',
      'posts/small-tools-workflow/index.html',
    ];
    for (const rel of required) {
      expect(fs.existsSync(path.join(distDir, rel)), `Missing dist/${rel}`).toBe(true);
    }
  });

  it('excludes draft posts from dist routes, search.json, and rss.xml', () => {
    expect(fs.existsSync(path.join(distDir, 'posts/_draft-example/index.html'))).toBe(false);

    const searchRaw = fs.readFileSync(path.join(distDir, 'search.json'), 'utf8');
    const searchRecords = JSON.parse(searchRaw) as Array<{ kind: string; title: string; url: string }>;
    expect(searchRecords.length).toBeGreaterThanOrEqual(10);
    expect(searchRecords.some((r) => r.kind === 'post')).toBe(true);
    expect(searchRecords.some((r) => r.kind === 'media')).toBe(true);
    expect(searchRaw.includes('_draft-example')).toBe(false);
    expect(searchRaw.includes('未公开草稿测试条目')).toBe(false);

    const rssRaw = fs.readFileSync(path.join(distDir, 'rss.xml'), 'utf8');
    expect(rssRaw).toContain('<title>可能是空白</title>');
    expect(rssRaw).toContain('<item>');
    expect(rssRaw).not.toContain('_draft-example');
    expect(rssRaw).not.toContain('未公开草稿测试条目');
  });

  it('contains zero external image hotlinks and zero broken local image references', () => {
    const htmlFiles = walkHtmlFiles(distDir);
    expect(htmlFiles.length).toBeGreaterThanOrEqual(10);

    const imgSrcRegex = /<img\b[^>]*\bsrc="([^"]+)"/g;
    let totalImgs = 0;

    for (const file of htmlFiles) {
      const html = fs.readFileSync(file, 'utf8');
      let match: RegExpExecArray | null;
      while ((match = imgSrcRegex.exec(html)) !== null) {
        totalImgs++;
        const src = match[1];
        expect(src.startsWith('http://') || src.startsWith('https://'), `External image hotlink ${src} in ${file}`).toBe(false);
        expect(src.startsWith('/'), `Expected root-relative local image path, got "${src}" in ${file}`).toBe(true);
        const resolved = path.join(distDir, src.replace(/^\//, ''));
        expect(fs.existsSync(resolved), `Broken local image ${src} referenced in ${file}`).toBe(true);
      }
    }

    expect(totalImgs).toBeGreaterThan(0);
  });

  it('renders heading-less essay without broken TOC markup and handles wishlist media without 0/5 stars', () => {
    const shortPostHtml = fs.readFileSync(path.join(distDir, 'posts/small-tools-workflow/index.html'), 'utf8');
    expect(shortPostHtml).not.toContain('id="post-toc"');
    expect(shortPostHtml).toContain('冬日下午的一小段空白');

    const mediaHtml = fs.readFileSync(path.join(distDir, 'media/index.html'), 'utf8');
    expect(mediaHtml).toContain('待记录评分');
    expect(mediaHtml).not.toContain('评分 0 / 5');
  });

  it('deduplicates RSS categories within each item', () => {
    const rssRaw = fs.readFileSync(path.join(distDir, 'rss.xml'), 'utf8');
    const items = rssRaw.match(/<item>[\s\S]*?<\/item>/g) ?? [];
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      const cats = Array.from(item.matchAll(/<category>([^<]+)<\/category>/g), (m) => m[1]);
      expect(new Set(cats).size, `Duplicate RSS categories in item: ${cats.join(', ')}`).toBe(cats.length);
    }
  });

  it('uses valid ARIA group/pressed controls, clickable strip links, scroll margins, 4 media categories, and expandable media comments', () => {
    const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    expect(indexHtml).not.toContain('role="tablist"');
    expect(indexHtml).toContain('aria-pressed="true"');
    expect(indexHtml).toMatch(/id="board"[^>]*scroll-mt-24/);
    expect(indexHtml).toContain('/media/?type=novel#baron-in-the-trees');

    const mediaHtml = fs.readFileSync(path.join(distDir, 'media/index.html'), 'utf8');
    expect(mediaHtml).toMatch(/id="frieren"[^>]*scroll-mt-24/);
    expect(mediaHtml).toContain('data-comment-toggle');
    expect(mediaHtml).toContain('data-filter-type="anime"');
    expect(mediaHtml).toContain('data-filter-type="movie"');
    expect(mediaHtml).toContain('data-filter-type="novel"');
    expect(mediaHtml).toContain('data-filter-type="manga"');
  });

  it('guards SearchModal against IME Enter, closes on same-page hash jump, traps/restores focus, and configures Worker KV + observability', () => {
    const searchModalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/SearchModal.astro'),
      'utf8',
    );
    expect(searchModalSrc).toContain('isComposing');
    expect(searchModalSrc).toContain('previousFocus');
    expect(searchModalSrc).toContain('loadError');
    expect(searchModalSrc).toMatch(/\.search-item[\s\S]*closeModal\(\)/);

    const wranglerRaw = fs.readFileSync(path.resolve(process.cwd(), 'wrangler.jsonc'), 'utf8');
    const wrangler = JSON.parse(wranglerRaw) as {
      main?: string;
      assets?: { run_worker_first?: string[] };
      kv_namespaces?: Array<{ binding: string; id: string }>;
      vars?: { BANGUMI_USERNAME?: string };
      observability?: { enabled?: boolean; traces?: { enabled?: boolean } };
    };
    expect(wrangler.main).toBe('worker/index.ts');
    expect(wrangler.assets?.run_worker_first).toEqual(['/api/*']);
    expect(wrangler.kv_namespaces?.some((ns) => ns.binding === 'MEDIA_CACHE' && ns.id.length > 0)).toBe(true);
    expect(wrangler.vars?.BANGUMI_USERNAME).toBe('1287062');
    expect(wrangler.observability?.enabled).toBe(true);
    expect(wrangler.observability?.traces?.enabled).toBe(true);
  });
});
