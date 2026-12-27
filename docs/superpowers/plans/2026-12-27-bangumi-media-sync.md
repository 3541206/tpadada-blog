# Bangumi 全品类实时同步与多源封面自动识别 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade the live personal website ("可能是空白" / `https://tpadada.tpadada.workers.dev/`) with real-time Bangumi full-category sync (`anime`, `movie`, `novel`, `manga`) for public UID `1287062` via Cloudflare Workers + KV cache, SSRF-safe cover proxying, client-side live hydration (including `Ctrl+K` search and 24-card pagination), and a local multi-source cover auto-enrichment script (`npm run media:enrich`).

**Architecture:** Extend `src/lib/media.ts` to 4 categories with demo-placeholder replacement semantics and shared zero-dep client rendering (`src/lib/media-client.ts`). Add a Cloudflare Worker script (`worker/index.ts`) routed solely on `/api/*` (`run_worker_first: ["/api/*"]`, keeping static assets served directly from edge at zero Worker cost) backed by a free Workers KV namespace (`MEDIA_CACHE`, 15-min TTL + 60s `?refresh=1` cooldown) and a strict exact-host `/api/cover` streaming proxy. Add a local CLI tool (`scripts/enrich-media.mjs`) calling Bangumi Search, NeoDB, Open Library, and optional TMDB to download covers locally into `public/images/media/`.

**Tech Stack:** Astro 5 (static output), Tailwind CSS v4, TypeScript, Cloudflare Workers (`worker/index.ts` + Workers KV `MEDIA_CACHE` + Workers Static Assets), `wrangler types`, Vitest, Node 24 native `fetch`.

**Spec:** `docs/superpowers/specs/2026-12-27-bangumi-media-sync-design.md`

## Global Constraints

- **Bangumi public account:** UID `1287062` (`https://bangumi.tv/user/1287062`), read-only public API v0, zero credentials or OAuth tokens stored anywhere.
- **Domain:** Keep `https://tpadada.tpadada.workers.dev/` unchanged for this upgrade.
- **Categories & statuses:** 4 media types (`anime` 追番, `movie` 影视, `novel` 小说, `manga` 漫画; legacy `book` auto-mapped to `novel`) × 3 statuses (`doing`, `wish`, `done`; Bangumi statuses `4` 搁置 and `5` 抛弃 excluded).
- **Demo placeholder policy:** Existing 9 sample items in `src/data/media.json` carry `"demo": true`; when `/api/media` returns `items.length > 0`, drop demo items and merge only real Bangumi items + user's non-demo local entries across `/`, `/media/`, and `Ctrl+K` SearchModal.
- **Cloudflare Workers best practices:** `compatibility_date: "2026-12-27"`, `compatibility_flags: ["nodejs_compat"]`, `run_worker_first: ["/api/*"]`, `observability.enabled: true` AND `observability.traces.enabled: true` (`head_sampling_rate: 0.01`), structured JSON logging (`console.log(JSON.stringify(...))`), `wrangler types` generated `worker-configuration.d.ts` with `satisfies ExportedHandler<Env>`.
- **SSRF boundary:** `/api/cover` allows ONLY `https:` (default port, no userinfo) on exact hostnames `lain.bgm.tv`, `neodb.social`, `image.tmdb.org`, with `redirect: 'manual'` rejecting any redirect outside the allowlist, and rejects non-`image/*` responses.

## Review Focus

1. **SSRF via crafted URL or open redirect on `/api/cover`:** `http://`, IP literals, custom ports, userinfo (`lain.bgm.tv@evil.com`), subdomain spoofing (`lain.bgm.tv.evil.com`), or a 302 redirect to an external host must all fail with 400/403 (pinned in Task 3 & Task 4).
2. **Non-image MIME smuggling on `/api/cover`:** An allowlisted host returning `text/html` or `application/json` must be rejected with HTTP 502 and never served on our origin (pinned in Task 4).
3. **Sparse/edge Bangumi records:** Subjects missing `name_cn`, missing `images`, having `rate: 0`, having `eps: 0`, or having collection `type: 4 | 5` must map cleanly without NaN, broken `src`, or leaked dropped items (pinned in Task 2).
4. **Legacy `type: "book"` and empty/`"auto"` `cover` in `media.json`:** Zod schema must coerce `book` → `novel` and resolve blank/`"auto"` cover to a local fallback SVG so static HTML never emits broken images, while `mergeMediaItems` preserves hand-written local comments (pinned in Task 1 & Task 6).
5. **Bangumi outage & `?refresh=1` spam on `/api/media`:** Upstream timeout/5xx must return `{ ok: false, items: [] }` cleanly without crashing the client or overwriting valid cache; `?refresh=1` within 60 seconds of `syncedAt` must return cached KV data without re-hitting Bangumi (pinned in Task 4).

---

## File Structure

- **Domain & pure libs:** `src/lib/media.ts` (modify), `src/lib/bangumi.ts` (create), `src/lib/cover-resolver.ts` (create), `src/lib/media-client.ts` (create), `src/lib/search.ts` (modify)
- **Worker & Cloudflare config:** `wrangler.jsonc` (modify), `worker-configuration.d.ts` (generated via `wrangler types`), `worker/index.ts` (create)
- **Data, assets & CLI:** `public/images/media/manga-default.svg` (create), `src/data/media.json` (modify), `scripts/enrich-media.mjs` (create), `package.json` (modify)
- **Frontend UI:** `src/components/MediaCard.astro` (modify), `src/components/RecentMediaStrip.astro` (modify), `src/pages/media.astro` (modify), `src/components/SearchModal.astro` (modify), `README.md` (modify)
- **Tests:** `tests/media.test.ts` (modify), `tests/bangumi.test.ts` (create), `tests/cover-resolver.test.ts` (create), `tests/worker.test.ts` (create), `tests/build-smoke.test.ts` (modify)

---

### Task 1: Upgrade Media Domain Model (`4` Categories, Demo Replacement & Merge) (TDD)

**Files:**
- Modify: `src/lib/media.ts`, `src/lib/search.ts`, `src/data/media.json`
- Create: `public/images/media/manga-default.svg`
- Modify: `tests/media.test.ts`, `tests/search.test.ts`

**Interfaces:**
- Consumes: Existing `src/lib/media.ts` and `src/lib/search.ts`
- Produces:
  - `src/lib/media.ts`:
    - `export type MediaType = 'anime' | 'movie' | 'novel' | 'manga'`
    - `export type MediaStatus = 'doing' | 'wish' | 'done'`
    - `export interface MediaItem { id: string; title: string; originalTitle?: string; type: MediaType; status: MediaStatus; cover: string; rating?: number; date: string; progress?: string; comment: string; tags: string[]; bangumiId?: number; source: 'local' | 'bangumi'; demo: boolean; }`
    - `export function getDefaultMediaCover(type: MediaType): string`
    - `export function normalizeTitleKey(title: string): string`
    - `export function mergeMediaItems(localItems: MediaItem[], remoteItems: MediaItem[]): MediaItem[]`
    - `export function computeMediaStats(items: MediaItem[]): { total: number; anime: number; movie: number; novel: number; manga: number; doing: number; wish: number; done: number }`
  - `src/lib/search.ts`: `SearchRecord` adds optional `isDemo?: boolean` on media records.

- [ ] **Step 1: Write failing tests in `tests/media.test.ts` and `tests/search.test.ts`**

Test:
- Legacy `type: 'book'` coerces to `'novel'`; `cover: ''` or `cover: 'auto'` resolves to `getDefaultMediaCover(type)` (Review Focus #4).
- `computeMediaStats` counts `anime`, `movie`, `novel`, `manga`, `doing`, `wish`, `done`, `total`.
- `mergeMediaItems(local, remote)`:
  - When `remote.length > 0`, drops local items with `demo: true` while keeping non-demo local items.
  - When `remote.length === 0`, keeps all local items (including `demo: true`) as graceful fallback.
  - Deduplicates matching items by `bangumiId` first, then `normalizeTitleKey(title)`, taking Bangumi's latest `status`/`progress`/`date`/`cover` while preserving non-empty local hand-written `comment`.
- `buildSearchIndex` marks `demo: true` media items with `isDemo: true`.

- [ ] **Step 2: Run tests to verify RED**

Run: `npx vitest run tests/media.test.ts tests/search.test.ts`
Expected: FAIL on missing exports / new `novel` & `manga` stats.

- [ ] **Step 3: Implement `src/lib/media.ts`, `src/lib/search.ts`, `public/images/media/manga-default.svg`, and update `src/data/media.json`**

Update `mediaTypeSchema` with `z.preprocess((v) => (v === 'book' ? 'novel' : v), z.enum(['anime', 'movie', 'novel', 'manga']))`; resolve blank/`'auto'` covers via `getDefaultMediaCover`; implement `mergeMediaItems` and updated labels (`追番`, `影视`, `小说`, `漫画`; `novel`/`manga` use `在读`/`想读`/`已读`). Add clean local SVG `public/images/media/manga-default.svg`. Migrate `src/data/media.json` entries (`book` → `novel`, add 1 `manga` demo item, set `"demo": true` on all placeholder entries).

- [ ] **Step 4: Run full unit test suite**

Run: `npx vitest run tests/media.test.ts tests/search.test.ts tests/posts.test.ts tests/site-config.test.ts`
Expected: All PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/media.ts src/lib/search.ts src/data/media.json public/images/media/manga-default.svg tests/media.test.ts tests/search.test.ts
git commit -m "feat: expand media domain to anime/movie/novel/manga with demo merge semantics"
```

---

### Task 2: Bangumi v0 Mapper & Paginated Collection Fetcher (TDD)

**Files:**
- Create: `src/lib/bangumi.ts`
- Test: `tests/bangumi.test.ts`

**Interfaces:**
- Consumes: `MediaItem`, `MediaStatus`, `MediaType`, `getDefaultMediaCover` from `src/lib/media.ts`
- Produces:
  - `export interface BangumiFetchResult { items: MediaItem[]; truncated: boolean; }`
  - `export function classifyBangumiBookType(userTags: string[], subjectTags: string[]): 'manga' | 'novel'`
  - `export function mapBangumiCollectionItem(raw: BangumiCollectionItem, coverProxyPrefix?: string): MediaItem | null`
  - `export function fetchBangumiUserMedia(username: string, userAgent: string, fetchImpl?: typeof fetch, options?: { maxPagesPerType?: number; timeoutMs?: number }): Promise<BangumiFetchResult>`

- [ ] **Step 1: Write failing tests in `tests/bangumi.test.ts`**

Test:
- `classifyBangumiBookType` detects `漫画` / `漫畫` / `manga` / `单行本` / `コミックス` → `'manga'`, defaults to `'novel'`.
- `mapBangumiCollectionItem`:
  - Maps `subject_type` `2` → `anime`, `6` → `movie`, `1` → `manga`/`novel`.
  - Maps collection `type` `1` → `wish`, `2` → `done`, `3` → `doing`; returns `null` for `4` (搁置) and `5` (抛弃) (Review Focus #3).
  - Maps `rate` (`0` → `undefined`, `9` → `5`, `7` → `4`, `1` → `1`).
  - Formats progress: anime `ep_status: 9, eps: 13` → `'9 / 13 集'`; anime `ep_status: 5, eps: 0` → `'第 5 集'`; manga `vol_status: 4, volumes: 12` → `'4 / 12 卷'`.
  - Falls back to `subject.name` when `name_cn` is empty, and `getDefaultMediaCover` when `images` is empty (Review Focus #3).
  - Wraps Bangumi cover URLs as `/api/cover?url=<encoded>`.
- `fetchBangumiUserMedia`:
  - Fetches `subject_type` `2`, `1`, `6` with doing (`type=3`) prioritized, paginates when `total > 50` up to `maxPagesPerType` (default 3), sets `truncated: true` when `total > maxPagesPerType * 50`, deduplicates by `bangumiId`, and throws a structured error on non-2xx upstream response.

- [ ] **Step 2: Run test to verify RED**

Run: `npx vitest run tests/bangumi.test.ts`
Expected: FAIL because `src/lib/bangumi.ts` does not exist yet.

- [ ] **Step 3: Implement `src/lib/bangumi.ts`**

Implement pure mapper functions and paginated `fetchBangumiUserMedia` with `AbortSignal.timeout(timeoutMs)` (default `8000ms`), polite `User-Agent` header, and `type=3` first ordering so currently-watching anime from AniCh are never truncated.

- [ ] **Step 4: Run tests to verify GREEN**

Run: `npx vitest run tests/bangumi.test.ts`
Expected: All PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/bangumi.ts tests/bangumi.test.ts
git commit -m "feat: add Bangumi API v0 full-category mapper and paginated fetcher"
```

---

### Task 3: Multi-Source Cover Auto-Resolver, SSRF Validator & Local Enrich CLI (TDD)

**Files:**
- Create: `src/lib/cover-resolver.ts`, `scripts/enrich-media.mjs`
- Modify: `package.json`
- Test: `tests/cover-resolver.test.ts`

**Interfaces:**
- Consumes: `MediaItem`, `MediaType` from `src/lib/media.ts`
- Produces:
  - `src/lib/cover-resolver.ts`:
    - `export const ALLOWED_COVER_HOSTS: readonly string[]` (`['lain.bgm.tv', 'neodb.social', 'image.tmdb.org']`)
    - `export function validateProxyCoverUrl(rawUrl: string): URL | null`
    - `export interface ResolvedCover { coverUrl: string; source: 'bangumi' | 'neodb' | 'openlibrary' | 'tmdb'; originalTitle?: string; bangumiId?: number; }`
    - `export function resolveCoverForItem(input: { title: string; originalTitle?: string; type: MediaType; bangumiId?: number }, fetchImpl?: typeof fetch, options?: { userAgent?: string; tmdbReadToken?: string }): Promise<ResolvedCover | null>`
  - `package.json`: scripts `"media:enrich": "node scripts/enrich-media.mjs"` and `"cf-typegen": "wrangler types"`

- [ ] **Step 1: Write failing tests in `tests/cover-resolver.test.ts`**

Test:
- `validateProxyCoverUrl` accepts `https://lain.bgm.tv/r/400/...`, `https://neodb.social/m/...`, `https://image.tmdb.org/t/p/...`, and rejects `http://lain.bgm.tv/...`, `https://127.0.0.1/...`, `https://lain.bgm.tv:8443/...`, `https://lain.bgm.tv@evil.com/...`, `https://lain.bgm.tv.evil.com/...`, `https://covers.openlibrary.org/...`, and invalid strings (Review Focus #1).
- `resolveCoverForItem`:
  - For `anime` and `manga`: queries Bangumi Search first, falls back to NeoDB when Bangumi returns empty.
  - For `movie`: queries TMDB first if `tmdbReadToken` supplied, otherwise NeoDB → Bangumi Search (`type: [6]`).
  - For `novel`: queries Bangumi Search (`type: [1]`) → NeoDB (`category=book`) → Open Library (`cover_i` → `https://covers.openlibrary.org/b/id/{cover_i}-L.jpg`).
  - Returns `null` cleanly without throwing when every upstream errors or returns empty.

- [ ] **Step 2: Run test to verify RED**

Run: `npx vitest run tests/cover-resolver.test.ts`
Expected: FAIL because `src/lib/cover-resolver.ts` does not exist yet.

- [ ] **Step 3: Implement `src/lib/cover-resolver.ts`, `scripts/enrich-media.mjs`, and update `package.json`**

Implement strict URL parser validation and multi-source resolver in `src/lib/cover-resolver.ts`. Build `scripts/enrich-media.mjs` (runs directly via Node 24 TypeScript stripping or imports compiled/pure JS logic — keep shared resolver importable or write clean ESM JS using native `fetch` with `--dry-run` and `--force` flags, 300ms throttle, `Content-Type: image/*` validation, writing `public/images/media/auto-<id>.<ext>` and updating `src/data/media.json` atomically).

- [ ] **Step 4: Run tests and dry-run CLI smoke check**

Run: `npx vitest run tests/cover-resolver.test.ts; npm run media:enrich -- --dry-run`
Expected: All tests PASS and `--dry-run` exits 0 cleanly.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/cover-resolver.ts scripts/enrich-media.mjs package.json tests/cover-resolver.test.ts
git commit -m "feat: add multi-source cover resolver, SSRF URL validator, and media:enrich CLI"
```

---

### Task 4: Cloudflare Worker (`/api/media`, `/api/cover`, KV Cache & Observability) (TDD)

**Files:**
- Modify: `wrangler.jsonc`, `tsconfig.json`
- Create: `worker-configuration.d.ts` (generated via `npx wrangler types`), `worker/index.ts`
- Test: `tests/worker.test.ts`

**Interfaces:**
- Consumes: `fetchBangumiUserMedia` (`src/lib/bangumi.ts`), `validateProxyCoverUrl` (`src/lib/cover-resolver.ts`), Wrangler-generated `Env` (`worker-configuration.d.ts`)
- Produces:
  - `worker/index.ts`:
    - `export interface WorkerEnvLike { ASSETS: { fetch(req: Request): Promise<Response> }; MEDIA_CACHE?: { get(k: string): Promise<string | null>; put(k: string, v: string, opts?: { expirationTtl?: number }): Promise<void> }; BANGUMI_USERNAME?: string; SITE_USER_AGENT?: string; }`
    - `export function handleWorkerRequest(request: Request, env: WorkerEnvLike, ctx: { waitUntil(p: Promise<unknown>): void }, fetchImpl?: typeof fetch): Promise<Response>`
    - `export default { async fetch(request, env, ctx) { return handleWorkerRequest(request, env, ctx); } } satisfies ExportedHandler<Env>`

- [ ] **Step 1: Provision Cloudflare Workers KV namespace `MEDIA_CACHE` & update `wrangler.jsonc` + run `npx wrangler types`**

Create KV namespace `tpadada-media-cache` in Cloudflare account `2cac1f1f31d08838e681d9b6669d6c72` via Cloudflare MCP (reuse if already exists). Update `wrangler.jsonc` with `main: "worker/index.ts"`, `compatibility_date: "2026-12-27"`, `compatibility_flags: ["nodejs_compat"]`, `assets: { directory: "./dist", binding: "ASSETS", not_found_handling: "404-page", html_handling: "auto-trailing-slash", run_worker_first: ["/api/*"] }`, `kv_namespaces: [{ binding: "MEDIA_CACHE", id: "<actual-id>" }]`, `observability: { enabled: true, logs: { enabled: true, head_sampling_rate: 1 }, traces: { enabled: true, head_sampling_rate: 0.01 } }`, `vars: { BANGUMI_USERNAME: "1287062", SITE_USER_AGENT: "tpadada-blog/1.0 (https://github.com/3541206/tpadada-blog)" }`. Run `npx wrangler types` to generate `worker-configuration.d.ts`.

- [ ] **Step 2: Write failing tests in `tests/worker.test.ts`**

Test:
- `GET /api/media`:
  - Returns KV cached payload on cache hit without calling `fetchImpl`.
  - On cache miss, fetches Bangumi collections, returns `{ ok: true, username: '1287062', syncedAt, truncated, items }`, and schedules `MEDIA_CACHE.put` via `ctx.waitUntil` with `expirationTtl: 900`.
  - `?refresh=1` within 60s of cached `syncedAt` returns cached payload without re-fetching; `?refresh=1` older than 60s re-fetches Bangumi (Review Focus #5).
  - Upstream Bangumi 500 or missing `BANGUMI_USERNAME` returns HTTP 200 with `{ ok: false, items: [], error }` without throwing or overwriting KV cache (Review Focus #5).
- `GET /api/cover`:
  - Missing/invalid/non-allowlisted `url` returns 400/403 (Review Focus #1).
  - Upstream `302` redirect to non-allowlisted `Location` returns 403 (Review Focus #1).
  - Upstream `302` redirect to allowlisted `Location` follows cleanly (max 2 hops).
  - Upstream returning `Content-Type: text/html` returns 502 (Review Focus #2).
  - Valid `image/jpeg` response streams body with `Cache-Control: public, max-age=86400` and `X-Content-Type-Options: nosniff`.
- Non-`/api/*` requests delegate directly to `env.ASSETS.fetch(request)`.

- [ ] **Step 3: Run test to verify RED**

Run: `npx vitest run tests/worker.test.ts`
Expected: FAIL because `worker/index.ts` does not exist yet.

- [ ] **Step 4: Implement `worker/index.ts`**

Implement `handleWorkerRequest` and default `ExportedHandler<Env>` with structured JSON `console.log` / `console.error`, streaming cover body (no `await res.arrayBuffer()`), strict redirect allowlist checking, KV 15-min TTL + 60s refresh cooldown, and `caches.default` best-effort cover caching.

- [ ] **Step 5: Run tests & verify TypeScript types**

Run: `npx vitest run tests/worker.test.ts`
Expected: All PASS.

- [ ] **Step 6: Commit**

```powershell
git add wrangler.jsonc worker-configuration.d.ts worker/index.ts tests/worker.test.ts tsconfig.json
git commit -m "feat: add Cloudflare Worker for Bangumi /api/media KV sync and SSRF-safe /api/cover proxy"
```

---

### Task 5: Frontend Live Hydration, 4-Category UI, 24-Card Pagination & Search Sync

**Files:**
- Create: `src/lib/media-client.ts`
- Modify: `src/components/MediaCard.astro`, `src/components/RecentMediaStrip.astro`, `src/pages/media.astro`, `src/components/SearchModal.astro`
- Test: `tests/media-client.test.ts`

**Interfaces:**
- Consumes: `MediaItem`, `MediaType`, `MediaStatus` types, `/api/media` JSON contract (`{ ok, username, syncedAt, truncated, items }`), `/search.json`
- Produces:
  - `src/lib/media-client.ts` (zero external deps, browser-safe):
    - `export function mergeClientMedia(localItems: MediaItem[], remoteItems: MediaItem[]): MediaItem[]`
    - `export function fetchLiveMediaApi(forceRefresh?: boolean): Promise<{ ok: boolean; username: string; syncedAt?: string; truncated?: boolean; items: MediaItem[]; error?: string }>`
    - `export function buildMediaCardHtml(item: MediaItem, compact: boolean): string`
    - `export function mediaItemToSearchRecord(item: MediaItem): { kind: 'media'; title: string; subtitle: string; url: string; date: string; tags: string[]; meta: string }`

- [ ] **Step 1: Write failing tests in `tests/media-client.test.ts`**

Test:
- `mergeClientMedia` mirrors `mergeMediaItems` semantics (drops `demo: true` once remote items arrive, deduplicates by `bangumiId` / title, preserves local comments).
- `buildMediaCardHtml` escapes HTML entities in titles/comments (XSS safety!), renders `待记录评分` when `rating === undefined`, renders `bgm.tv/subject/{id}` external link when `bangumiId` exists, and sets `loading="lazy"` + `scroll-mt-24`.
- `mediaItemToSearchRecord` produces valid `/media/?type=...#...` search records for live Bangumi entries.

- [ ] **Step 2: Run test to verify RED**

Run: `npx vitest run tests/media-client.test.ts`
Expected: FAIL because `src/lib/media-client.ts` does not exist yet.

- [ ] **Step 3: Implement `src/lib/media-client.ts` and upgrade `MediaCard.astro`, `RecentMediaStrip.astro`, `media.astro`, and `SearchModal.astro`**

- `MediaCard.astro`: support 4 categories (`追番`/`影视`/`小说`/`漫画`), optional `bgm.tv/subject/{bangumiId}` subtle link badge.
- `RecentMediaStrip.astro`: 5 filter pills (`全部`/`追番`/`影视`/`小说`/`漫画`), serialize initial local items cleanly in a `<script type="application/json">` tag, hydrate live from `/api/media` and re-render top 4 cards for the active filter cleanly.
- `media.astro`: 5 media pills + 4 status pills, quiet sync badge (`已同步 Bangumi · @1287062`) + manual refresh button (`?refresh=1`), dynamic hero subtitle & pill count updates after sync, 24-card batch rendering with `加载更多` button, preserving URL `?type=` & `?status=` query params and `#id` anchor jumping.
- `SearchModal.astro`: fetch `/search.json` and `/api/media` in parallel when opened; if `/api/media` returns live items, replace `isDemo: true` media records with merged live + real local media records so `Ctrl+K` searches live AniCh anime instantly.

- [ ] **Step 4: Run tests & build**

Run: `npm run build; npx vitest run`
Expected: Build exits 0 and all unit tests PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/media-client.ts src/components/MediaCard.astro src/components/RecentMediaStrip.astro src/pages/media.astro src/components/SearchModal.astro tests/media-client.test.ts
git commit -m "feat: hydrate homepage, 4-category media shelf, and SearchModal with live Bangumi sync"
```

---

### Task 6: Build Integrity Tests, Documentation, Bundle & Live Cloudflare + GitHub Deploy

**Files:**
- Modify: `tests/build-smoke.test.ts`, `README.md`

**Interfaces:**
- Consumes: `dist/`, `worker/index.ts`, `wrangler.jsonc`, Cloudflare KV `MEDIA_CACHE`
- Produces: Live deployed `tpadada` Worker (bundled ESM `worker.js` + Static Assets + `MEDIA_CACHE` KV binding + `vars` + `observability`) at `https://tpadada.tpadada.workers.dev/`, synced to `https://github.com/3541206/tpadada-blog`

- [ ] **Step 1: Update `tests/build-smoke.test.ts` and `README.md`**

Extend `tests/build-smoke.test.ts` to assert:
- `dist/media/index.html` renders all 4 category filters (`追番`, `影视`, `小说`, `漫画`).
- `wrangler.jsonc` specifies `main: "worker/index.ts"`, `run_worker_first: ["/api/*"]`, `observability.enabled: true`, `observability.traces.enabled: true`, `kv_namespaces` binding `MEDIA_CACHE`, and `vars.BANGUMI_USERNAME: "1287062"`.
Update `README.md` with clear Chinese instructions for Bangumi UID sync, `npm run media:enrich` (`--dry-run` / `--force` / optional `TMDB_READ_TOKEN`), and updating KV/Worker config.

- [ ] **Step 2: Run full build & full Vitest suite**

Run: `npm run build; npx vitest run`
Expected: Zero build errors, 100% test suite PASS.

- [ ] **Step 3: Bundle `worker/index.ts` and deploy Worker + Static Assets + KV binding to Cloudflare**

Bundle `worker/index.ts` into a self-contained ESM module via local `esbuild` (`npx esbuild worker/index.ts --bundle --format=esm --target=es2022 --outfile=<scratch>/worker.js`). Upload `dist/` static assets via Cloudflare Workers Assets upload session and `PUT /accounts/2cac1f1f31d08838e681d9b6669d6c72/workers/scripts/tpadada` with `main_module: "worker.js"`, `bindings: [{ type: "assets", name: "ASSETS" }, { type: "kv_namespace", name: "MEDIA_CACHE", namespace_id: "<id>" }, { type: "plain_text", name: "BANGUMI_USERNAME", text: "1287062" }, { type: "plain_text", name: "SITE_USER_AGENT", text: "tpadada-blog/1.0 (https://github.com/3541206/tpadada-blog)" }]`, `assets: { jwt, config: { not_found_handling: "404-page", html_handling: "auto-trailing-slash", run_worker_first: ["/api/*"] } }`, `compatibility_date: "2026-12-27"`, `compatibility_flags: ["nodejs_compat"]`, and `observability: { enabled: true, logs: { enabled: true, head_sampling_rate: 1 }, traces: { enabled: true, head_sampling_rate: 0.01 } }`.

- [ ] **Step 4: Commit & push to GitHub `3541206/tpadada-blog`**

Commit updated tests & `README.md`, then `git push origin main`.

- [ ] **Step 5: Live production verification in browser**

Use the `browser` subagent on `https://tpadada.tpadada.workers.dev/` to verify:
- `/api/media` returns HTTP 200 with `ok: true`, `username: "1287062"`, and real Bangumi anime (`为美好的世界献上祝福！`, `无头骑士异闻录`, `死神`).
- Homepage `/` and `/media/` hydrate live showing the user's real Bangumi anime with real proxied `/api/cover?url=...` posters loaded (HTTP 200, zero broken images, zero console errors) and the 9 demo items hidden.
- `Ctrl+K` SearchModal finds live Bangumi anime (`无头骑士异闻录` / `死神`).
- `/api/cover?url=https://example.com/a.jpg` returns HTTP 403 (SSRF block verified live).
- Static pages (`/`, `/about/`, `/posts/astro-quiet-nest/`, `/rss.xml`, custom `/404`) continue returning cleanly.
