import fs from 'node:fs';
import path from 'node:path';
import { resolveCoverForItem } from '../src/lib/cover-resolver.ts';

const USER_AGENT = 'tpadada-blog/1.0 (https://github.com/3541206/tpadada-blog)';
const MEDIA_JSON_PATH = path.resolve(process.cwd(), 'src/data/media.json');
const COVER_OUT_DIR = path.resolve(process.cwd(), 'public/images/media');

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const force = args.has('--force');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extFromContentType(ct) {
  const lower = (ct || '').toLowerCase();
  if (lower.includes('image/png')) return 'png';
  if (lower.includes('image/webp')) return 'webp';
  if (lower.includes('image/avif')) return 'avif';
  if (lower.includes('image/jpeg') || lower.includes('image/jpg')) return 'jpg';
  return null;
}

function needsEnrichment(item) {
  if (force) return true;
  const cover = (item.cover || '').trim();
  return cover === '' || cover.toLowerCase() === 'auto';
}

function sanitizeId(id) {
  return String(id).replace(/[^A-Za-z0-9_-]/g, '-');
}

async function main() {
  const raw = fs.readFileSync(MEDIA_JSON_PATH, 'utf8');
  const items = JSON.parse(raw);
  if (!Array.isArray(items)) {
    throw new Error('src/data/media.json must contain a JSON array');
  }

  const targets = items.filter(needsEnrichment);
  console.log(
    `[media:enrich] Found ${targets.length} item(s) needing cover enrichment (dryRun=${dryRun}, force=${force}).`,
  );

  if (targets.length === 0) return;

  fs.mkdirSync(COVER_OUT_DIR, { recursive: true });
  let updatedCount = 0;

  for (const item of targets) {
    const normalizedType = item.type === 'book' ? 'novel' : item.type;
    const resolved = await resolveCoverForItem(
      {
        title: item.title,
        originalTitle: item.originalTitle,
        type: normalizedType,
        bangumiId: item.bangumiId,
      },
      fetch,
      {
        userAgent: USER_AGENT,
        tmdbReadToken: process.env.TMDB_READ_TOKEN,
      },
    );

    if (!resolved) {
      console.warn(`[media:enrich] No cover match for "${item.title}" (${normalizedType})`);
      await sleep(300);
      continue;
    }

    if (dryRun) {
      console.log(
        `[media:enrich][dry-run] "${item.title}" -> ${resolved.source}: ${resolved.coverUrl}`,
      );
      await sleep(300);
      continue;
    }

    const res = await fetch(resolved.coverUrl, {
      headers: { 'User-Agent': USER_AGENT },
    });
    const contentType = res.headers.get('content-type') || '';
    const ext = extFromContentType(contentType);
    if (!res.ok || !ext) {
      console.warn(
        `[media:enrich] Failed downloading cover for "${item.title}" (HTTP ${res.status}, type=${contentType})`,
      );
      await sleep(300);
      continue;
    }

    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length < 512) {
      console.warn(`[media:enrich] Cover image too small for "${item.title}" (${bytes.length} bytes)`);
      await sleep(300);
      continue;
    }

    const filename = `auto-${sanitizeId(item.id)}.${ext}`;
    fs.writeFileSync(path.join(COVER_OUT_DIR, filename), bytes);
    item.cover = `/images/media/${filename}`;
    if (!item.originalTitle && resolved.originalTitle) {
      item.originalTitle = resolved.originalTitle;
    }
    if (!item.bangumiId && resolved.bangumiId) {
      item.bangumiId = resolved.bangumiId;
    }
    updatedCount++;
    console.log(`[media:enrich] Saved ${item.cover} from ${resolved.source} for "${item.title}"`);
    await sleep(300);
  }

  if (!dryRun && updatedCount > 0) {
    fs.writeFileSync(MEDIA_JSON_PATH, `${JSON.stringify(items, null, 2)}\n`, 'utf8');
    console.log(`[media:enrich] Updated ${updatedCount} entry(ies) in src/data/media.json.`);
  }
}

main().catch((err) => {
  console.error('[media:enrich] Error:', err);
  process.exit(1);
});
