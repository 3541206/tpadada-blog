# 个人网站「可能是空白」Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy a bespoke, modern, calm personal website ("可能是空白" / `tpa_dada`) for essays/notes and an anime/movies/books log, matching the approved Option 1 aesthetic, synced to a public GitHub repo (`3541206/tpadada-blog`) and live on Cloudflare Workers Static Assets (`tpadada`).

**Architecture:** Fully static Astro site (`output: 'static'`) styled with Tailwind CSS v4 semantic light/dark tokens and zero heavy frontend framework runtime. Markdown essays live in Astro Content Collections (`src/content/posts/`), media records live in a validated `src/data/media.json`, and all identity/nav/friend links live in `src/config/site.ts`; lightweight vanilla TypeScript handles theme toggling, typewriter subtitle, `Ctrl/Cmd+K` search over build-time `/search.json`, dual-axis media filtering, and post TOC scroll-spy.

**Tech Stack:** Astro 5/6 (static output), Tailwind CSS v4 (`@tailwindcss/vite`), TypeScript, `@astrojs/rss`, Shiki dual-theme syntax highlighting, Vitest, Cloudflare Wrangler (`wrangler.jsonc` Workers Static Assets), GitHub CLI (`gh`).

**Spec:** `docs/superpowers/specs/2026-12-27-personal-site-design.md` (visual reference: `docs/superpowers/specs/assets/option1-mockup.jpg`)

## Global Constraints

- **Target workspace & runtime:** `d:\web` on Windows PowerShell 5.1 with Node.js `v24.19.0`, npm `11.17.0`, Git `2.42.0`.
- **Site identity:** Site name `可能是空白`, default author handle `tpa_dada`, centralized in `src/config/site.ts`.
- **Visual tokens (Light):** canvas `#F2F4F8`, `#board` `#FFFFFF` (`16px` radius), text `#1E293B` / `#0F172A`, muted `#64748B`, accent `#4A6FA5` (hover `#385886`).
- **Visual tokens (Dark):** canvas `#11151E`, `#board` `#1A212E`, text `#E2E8F0`, muted `#94A3B8`, accent `#7BA7DC`.
- **Zero external hotlinks & slow CDNs:** All imagery is local under `public/images/`; typography uses high-craft system CJK + Latin stacks (no blocking Google Fonts).
- **Cloudflare Workers Static Assets only:** Pure static Astro build (`output: 'static'`, no `@astrojs/cloudflare` SSR adapter, no legacy Cloudflare Pages templates); `wrangler.jsonc` sets `name: "tpadada"` and `assets: { directory: "./dist", not_found_handling: "404-page" }`.
- **GitHub sync:** Public repo `3541206/tpadada-blog`; use the plugin launcher `C:\Users\wang3\.gemini\config\plugins\github\skills\github\scripts\gh.cmd` on desktop Windows.

## Review Focus

1. **Draft leakage:** Posts with `draft: true` must never appear in homepage feeds, pagination, category trees, tags, archives, prev/next links, `/search.json`, or `/rss.xml` (pinned in Task 2 & Task 7).
2. **Optional rating/progress on wishlist media:** Media entries with `status: "wish"` validly omit `rating` and `progress`; parsing and `MediaCard` rendering must handle `undefined` cleanly without rendering broken `0/5` stars (pinned in Task 2 & Task 6).
3. **Adversarial search inputs:** Queries that are empty/whitespace, mixed-case Latin, Chinese substrings, or regex metacharacters (`C++`, `(2026)`, `[note]`) must match literally without throwing or crashing (pinned in Task 2).
4. **Missing post covers & heading-less essays:** A post omitting `cover` must resolve to a local fallback cover; a short note with zero H2/H3 headings must render gracefully without an empty broken TOC panel (pinned in Task 2 & Task 5).
5. **Broken local asset paths or external hotlinks in build output:** Every `<img src>` in built `dist/**/*.html` must point to an existing local asset in `dist/` (no 404s, no `http(s)://` hotlinks), and `404.html`, `rss.xml`, and `search.json` must be emitted cleanly (pinned in Task 7).

---

## File Structure

- **Project & deploy config:** `package.json`, `astro.config.mjs`, `tsconfig.json`, `vitest.config.ts`, `wrangler.jsonc`, `.gitignore`, `README.md`
- **Config & data:** `src/config/site.ts`, `src/content.config.ts`, `src/content/posts/*.md` (5 essays/notes), `src/data/media.json` (9 anime/movie/book items)
- **Pure logic (unit-tested):** `src/lib/posts.ts`, `src/lib/media.ts`, `src/lib/search.ts`
- **Styling & visual assets:** `src/styles/global.css`, `public/favicon.svg`, `public/images/{hero-home.jpg,hero-inner.jpg,avatar.jpg}`, `public/images/posts/cover-{1..4}.jpg`, `public/images/media/*`, `public/images/friends/*.svg`
- **Layouts & components:** `src/layouts/BaseLayout.astro`, `src/components/{Navbar,HeroBanner,PostCard,MediaCard,RecentMediaStrip,CategorySidebar,TableOfContents,CopyrightCard,GiscusSlot,SearchModal,BackToTop,Footer}.astro`
- **Pages & static endpoints:** `src/pages/{index,media,archives,about,404}.astro`, `src/pages/page/[page].astro`, `src/pages/posts/[...slug].astro`, `src/pages/categories/index.astro`, `src/pages/tags/index.astro`, `src/pages/{search.json.ts,rss.xml.ts}`
- **Tests:** `tests/{posts,media,search,build-smoke}.test.ts`

---

### Task 1: Project Scaffold, Config, Design Tokens & Wrangler Setup

**Files:**
- Create: `package.json`, `astro.config.mjs`, `tsconfig.json`, `vitest.config.ts`, `wrangler.jsonc`, `.gitignore`
- Create: `src/styles/global.css`, `src/config/site.ts`, `public/favicon.svg`, `src/pages/index.astro` (temporary minimal placeholder for build smoke)
- Test: `tests/site-config.test.ts`

**Interfaces:**
- Consumes: None
- Produces:
  - `src/config/site.ts`: exports `SiteConfig`, `NavItem`, `SocialLink`, `FriendLink`, `GiscusConfig`, and `siteConfig: SiteConfig`
  - `src/styles/global.css`: defines semantic CSS custom properties (`--bg-canvas`, `--bg-board`, `--text-primary`, `--text-muted`, `--accent`, `--accent-hover`, `--border-subtle`, `--nav-glass`, `--shadow-board`) for `:root` (light) and `html[data-theme="dark"]`

- [ ] **Step 1: Initialize Git repo & install dependencies**

Run `git init -b main` in `d:\web`. Create `.gitignore` (`node_modules/`, `dist/`, `.astro/`, `.wrangler/`, `.env*`). Create `package.json` with scripts (`dev`, `build`, `preview`, `test`, `deploy`) and install `astro`, `tailwindcss`, `@tailwindcss/vite`, `@astrojs/rss`, `zod`, `vitest`, `wrangler`.

- [ ] **Step 2: Configure Astro, TypeScript, Vitest & Wrangler**

Create `astro.config.mjs` with `output: 'static'`, placeholder `site: 'https://tpadada.workers.dev'` (updated to exact live URL in Task 8), Tailwind v4 Vite plugin, and Shiki `themes: { light: 'github-light', dark: 'github-dark-dimmed' }`. Create `tsconfig.json` extending `astro/tsconfigs/strict`, `vitest.config.ts`, and `wrangler.jsonc` (`name: "tpadada"`, `compatibility_date: "2026-12-27"`, `assets: { directory: "./dist", not_found_handling: "404-page" }`).

- [ ] **Step 3: Write failing config test**

Create `tests/site-config.test.ts` asserting:
- `siteConfig.title === '可能是空白'`
- `siteConfig.author === 'tpa_dada'`
- `siteConfig.heroQuotes.length >= 2`
- `siteConfig.nav.map(n => n.href)` includes `'/'`, `'/archives'`, `'/categories'`, `'/media'`, `'/about'`
- `siteConfig.defaultPostCover` starts with `'/images/'`
- `siteConfig.giscus.enabled === false`

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run tests/site-config.test.ts`
Expected: FAIL because `src/config/site.ts` does not exist yet.

- [ ] **Step 5: Create `src/config/site.ts`, `src/styles/global.css`, `public/favicon.svg`, and minimal `src/pages/index.astro`**

Implement `siteConfig` with all spec defaults (`可能是空白`, `tpa_dada`, typewriter quotes, nav links, socials, 3 placeholder friend links, CC BY-NC-SA 4.0 license metadata, disabled Giscus stub). Write `src/styles/global.css` implementing all exact light/dark color tokens, system CJK+Latin font stacks, `#board` elevation, and prose/code styling. Add a clean slate-blue geometric `public/favicon.svg`.

- [ ] **Step 6: Verify tests and Astro build pass**

Run: `npx vitest run tests/site-config.test.ts; npm run build`
Expected: PASS and `dist/index.html` generated with zero errors.

- [ ] **Step 7: Commit**

```powershell
git add .gitignore package.json package-lock.json astro.config.mjs tsconfig.json vitest.config.ts wrangler.jsonc public/favicon.svg src/ tests/site-config.test.ts docs/superpowers/
git commit -m "chore: scaffold Astro static site with design tokens and Wrangler config"
```

---

### Task 2: Content Schemas, Sample Content & Pure Data Libraries (TDD)

**Files:**
- Create: `src/content.config.ts`
- Create: `src/content/posts/{rainy-window-notes,astro-quiet-nest,winter-anime-reflections,books-that-slow-down-time,small-tools-workflow}.md`
- Create: `src/data/media.json`
- Create: `src/lib/posts.ts`, `src/lib/media.ts`, `src/lib/search.ts`
- Test: `tests/posts.test.ts`, `tests/media.test.ts`, `tests/search.test.ts`

**Interfaces:**
- Consumes: `siteConfig.defaultPostCover` from `src/config/site.ts`
- Produces:
  - `src/lib/posts.ts`:
    - `export interface PostEntry { slug: string; title: string; description: string; pubDate: Date; updatedDate?: Date; category: string; tags: string[]; cover: string; draft: boolean; body: string; }`
    - `export interface CategoryNode { name: string; count: number; posts: PostEntry[]; }`
    - `export interface TagCount { name: string; count: number; }`
    - `export interface YearGroup { year: number; posts: PostEntry[]; }`
    - `export function normalizePost(raw: RawPostInput, fallbackCover: string): PostEntry`
    - `export function filterPublishedPosts(posts: PostEntry[]): PostEntry[]`
    - `export function sortPostsByDate(posts: PostEntry[]): PostEntry[]`
    - `export function buildCategoryTree(posts: PostEntry[]): CategoryNode[]`
    - `export function buildTagCounts(posts: PostEntry[]): TagCount[]`
    - `export function groupPostsByYear(posts: PostEntry[]): YearGroup[]`
    - `export function estimateReadingTime(body: string): { words: number; minutes: number }`
    - `export function getAdjacentPosts(posts: PostEntry[], slug: string): { prev: PostEntry | null; next: PostEntry | null }`
    - `export function paginateItems<T>(items: T[], page: number, pageSize: number): { items: T[]; page: number; totalPages: number }`
  - `src/lib/media.ts`:
    - `export type MediaType = 'anime' | 'movie' | 'book'`
    - `export type MediaStatus = 'doing' | 'wish' | 'done'`
    - `export interface MediaItem { id: string; title: string; originalTitle?: string; type: MediaType; status: MediaStatus; cover: string; rating?: number; date: string; progress?: string; comment: string; tags: string[]; }`
    - `export function parseMediaList(raw: unknown): MediaItem[]`
    - `export function filterMedia(items: MediaItem[], type: MediaType | 'all', status: MediaStatus | 'all'): MediaItem[]`
    - `export function computeMediaStats(items: MediaItem[]): { total: number; anime: number; movie: number; book: number; doing: number; wish: number; done: number }`
    - `export function getRecentMedia(items: MediaItem[], limit?: number): MediaItem[]`
  - `src/lib/search.ts`:
    - `export interface SearchRecord { kind: 'post' | 'media'; title: string; subtitle: string; url: string; date: string; tags: string[]; meta: string; }`
    - `export function buildSearchIndex(posts: PostEntry[], media: MediaItem[]): SearchRecord[]`
    - `export function matchSearchQuery(index: SearchRecord[], query: string): SearchRecord[]`

- [ ] **Step 1: Write failing unit tests for `posts`, `media`, and `search`**

- `tests/posts.test.ts`: test draft exclusion (Review Focus #1), descending date sort, missing `cover` fallback to `fallbackCover` (Review Focus #4), Chinese + Latin word/minute calculation, category tree counts, tag counts, year grouping, adjacent prev/next boundaries, and pagination clamping.
- `tests/media.test.ts`: test Zod parsing of valid `media.json` including `status: "wish"` items with omitted `rating` and `progress` (Review Focus #2), rejection of out-of-range rating (`6` or `0`), dual-axis `filterMedia` (`all` + specific type/status), `computeMediaStats`, and `getRecentMedia` ordering.
- `tests/search.test.ts`: test `buildSearchIndex` excludes `draft: true` posts (Review Focus #1), `matchSearchQuery` handles blank/whitespace queries, Chinese substrings, mixed-case Latin, and regex metacharacters like `C++`, `(2026)`, `[tag]` without throwing (Review Focus #3).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/posts.test.ts tests/media.test.ts tests/search.test.ts`
Expected: FAIL with missing module errors.

- [ ] **Step 3: Implement `src/lib/posts.ts`, `src/lib/media.ts`, and `src/lib/search.ts`**

Implement pure TypeScript functions using `zod` for `media.ts` schema validation and literal `toLowerCase().includes(...)` token matching in `search.ts`. For `estimateReadingTime`, count CJK characters individually plus Latin whitespace-delimited words at ~300 units/min (minimum 1 min).

- [ ] **Step 4: Run unit tests to verify they pass**

Run: `npx vitest run tests/posts.test.ts tests/media.test.ts tests/search.test.ts`
Expected: All unit tests PASS.

- [ ] **Step 5: Create `src/content.config.ts`, 5 sample Chinese posts, and `src/data/media.json`**

Define Astro `posts` collection using `glob({ pattern: '**/*.md', base: './src/content/posts' })` with matching Zod schema. Author 5 thoughtful Chinese sample posts across 3 categories (`随笔`, `笔记`, `书影`): at least 1 rich technical note with H2/H3 headings, TypeScript/JSON code blocks, blockquotes, and `updatedDate`; at least 1 short heading-less note to exercise Review Focus #4; and 1 post omitting `cover` to exercise fallback cover. Author `src/data/media.json` with 9 cohesive entries covering all 3 types (`anime`, `movie`, `book`) and all 3 statuses (`doing`, `wish` without `rating`, `done` with `rating`). Validate `src/data/media.json` directly in `tests/media.test.ts`.

- [ ] **Step 6: Re-run full test suite & commit**

Run: `npx vitest run`
Expected: All tests PASS.

```powershell
git add src/content.config.ts src/content/posts/ src/data/media.json src/lib/ tests/
git commit -m "feat: add content schemas, sample posts/media, and tested data libraries"
```

---

### Task 3: Custom Watercolor Illustrations & Local SVG Media/Friend Assets

**Files:**
- Create: `public/images/hero-home.jpg`, `public/images/hero-inner.jpg`, `public/images/avatar.jpg`
- Create: `public/images/posts/cover-1.jpg` .. `cover-4.jpg`
- Create: `public/images/media/*` (watercolor posters for anime/movies + bespoke editorial Japanese book-jacket SVGs for books, falling back cleanly to cohesive local SVG posters if image generation hits capacity)
- Create: `public/images/friends/friend-1.svg` .. `friend-3.svg`

**Interfaces:**
- Consumes: Exact relative paths referenced in `src/config/site.ts`, `src/content/posts/*.md`, and `src/data/media.json`
- Produces: Verified local non-empty image assets matching every path under `public/images/`

- [ ] **Step 1: Generate core raster watercolor artwork via `image-generator` in small batches (max 2 parallel to avoid 429)**

Batch A: `hero-home.jpg` (16:9 serene Japanese watercolor coastal twilight village & pastel clouds, no text) + `hero-inner.jpg` (16:9 quiet rainy window desk & misty dusk hills in matching watercolor palette, no text).
Batch B: `avatar.jpg` (1:1 soft healing anime/watercolor portrait with calm sky palette, centered face for circular crop) + `posts/cover-1.jpg` (16:10 rainy study desk with warm lamp and notebook).
Batch C: `posts/cover-2.jpg` (16:10 open book and warm tea cup on sunlit wooden desk) + `posts/cover-3.jpg` (16:10 quiet coastal railway and summer twilight sky).
Batch D: `posts/cover-4.jpg` (16:10 cozy wooden bookshelf with soft evening shadows).
Copy generated outputs into `public/images/...` and visually inspect key heroes/avatar with `read_file`.

- [ ] **Step 2: Generate/author media posters & friend monogram SVGs**

Generate 4–6 clean vertical (2:3) watercolor posters for sample anime & movies (in batches of 2; if rate-limited, craft matching local editorial SVG posters with paper-grain gradients and crisp typography). Author 3 minimalist Japanese book-jacket SVGs (`public/images/media/book-1.svg` .. `book-3.svg`) and 3 calm geometric monogram friend avatars (`public/images/friends/friend-1.svg` .. `friend-3.svg`).

- [ ] **Step 3: Verify every referenced image exists locally**

Run a PowerShell check verifying every `/images/...` path referenced in `src/config/site.ts`, `src/content/posts/*.md`, and `src/data/media.json` resolves to a non-empty file under `public/`.
Expected: Zero missing files.

- [ ] **Step 4: Commit**

```powershell
git add public/images/
git commit -m "assets: add bespoke watercolor illustrations and local SVG covers"
```

---

### Task 4: Global Shell, Theme Switcher, Floating Capsule Navbar, Hero, Search & RSS

**Files:**
- Create: `src/layouts/BaseLayout.astro`
- Create: `src/components/{Navbar,HeroBanner,SearchModal,BackToTop,Footer}.astro`
- Create: `src/pages/search.json.ts`, `src/pages/rss.xml.ts`

**Interfaces:**
- Consumes: `siteConfig` (`src/config/site.ts`), `buildSearchIndex` (`src/lib/search.ts`), `filterPublishedPosts`, `sortPostsByDate` (`src/lib/posts.ts`), `parseMediaList` (`src/lib/media.ts`)
- Produces:
  - `BaseLayout.astro` props: `{ title?: string; description?: string; hasHero?: boolean }`
  - `HeroBanner.astro` props: `{ variant: 'home' | 'inner'; image: string; title?: string; quotes?: string[]; subtitle?: string; metaSlot?: boolean }`
  - Static endpoints: `/search.json` (`SearchRecord[]`) and `/rss.xml` (RSS 2.0)

- [ ] **Step 1: Build `BaseLayout.astro` with zero-flash theme boot script**

Inline an early `<head>` `<script is:inline>` reading `localStorage.getItem('theme')` with fallback to `window.matchMedia('(prefers-color-scheme: dark)')` and setting `document.documentElement.dataset.theme = 'dark' | 'light'` before first paint. Include semantic meta tags, canonical URL, RSS autodiscovery link, `Navbar`, `<slot />`, `Footer`, `BackToTop`, and `SearchModal`.

- [ ] **Step 2: Build `Navbar.astro`, `HeroBanner.astro`, `BackToTop.astro`, and `Footer.astro`**

- `Navbar.astro`: centered floating frosted capsule over hero (`max-w-5xl rounded-full` on desktop, subtle glass blur + crisp white text over hero), transitioning via scroll listener to a sticky translucent frosted bar (`data-scrolled="true"`) with dark/light theme readability; includes site title `可能是空白`, nav links with active-route highlight, search trigger (`Ctrl/Cmd+K`), theme toggle button (`sun`/`moon` icon swap), and responsive mobile menu drawer (`< 768px`).
- `HeroBanner.astro`: `'home'` variant (`h-[76vh] min-h-[460px] max-h-[760px]`) with smooth image framing, subtle dark-mode vignette, centered white typewriter subtitle cycling `siteConfig.heroQuotes` with blinking `_` cursor, and clickable smooth-scroll chevron; `'inner'` variant (`h-[38vh] min-h-[280px] max-h-[380px]`) for posts/subpages.
- `BackToTop.astro`: rounded floating button at bottom-right fading in once scrolled `> 360px`.
- `Footer.astro`: quiet minimal footer outside `#board` showing `可能是空白 · tpa_dada`, RSS link, and clean copyright line.

- [ ] **Step 3: Build `SearchModal.astro`, `src/pages/search.json.ts`, and `src/pages/rss.xml.ts`**

- `search.json.ts`: emits JSON array from `buildSearchIndex(publishedPosts, mediaItems)`.
- `rss.xml.ts`: uses `@astrojs/rss` to emit published posts sorted newest-first using `context.site`.
- `SearchModal.astro`: opens via navbar button or `Ctrl/Cmd + K`, closes via `Esc` or backdrop click, lazily fetches `/search.json` once, filters using normalized literal substring matching across title/subtitle/tags/meta, groups or badges results (`随笔` / `书影追番`), and supports `↑`/`↓`/`Enter` keyboard navigation.

- [ ] **Step 4: Build check**

Run: `npm run build`
Expected: `dist/search.json` and `dist/rss.xml` exist and parse cleanly.

- [ ] **Step 5: Commit**

```powershell
git add src/layouts/ src/components/Navbar.astro src/components/HeroBanner.astro src/components/SearchModal.astro src/components/BackToTop.astro src/components/Footer.astro src/pages/search.json.ts src/pages/rss.xml.ts
git commit -m "feat: add global layout, frosted navbar, hero banner, local search, and RSS"
```

---

### Task 5: Homepage & 3-Column Post Reading Experience

**Files:**
- Create: `src/components/{PostCard,MediaCard,RecentMediaStrip,CategorySidebar,TableOfContents,CopyrightCard,GiscusSlot}.astro`
- Modify: `src/pages/index.astro`
- Create: `src/pages/page/[page].astro`, `src/pages/posts/[...slug].astro`

**Interfaces:**
- Consumes: `BaseLayout`, `HeroBanner`, `src/lib/posts.ts`, `src/lib/media.ts`, `siteConfig`
- Produces:
  - `PostCard.astro` props: `{ post: PostEntry }`
  - `MediaCard.astro` props: `{ item: MediaItem; compact?: boolean }`
  - Homepage (`/`, `/page/[page]`) and full 3-column post pages (`/posts/[...slug]`)

- [ ] **Step 1: Build `PostCard.astro`, `MediaCard.astro`, and `RecentMediaStrip.astro`**

- `PostCard.astro`: desktop horizontal split (`16:10` rounded cover on left with gentle zoom on hover; bold title, 2-line muted excerpt, date, category link, soft pill tags on right); vertical stack on mobile; subtle hairline divider between rows matching Option 1 mockup.
- `MediaCard.astro`: 2:3 vertical poster card with frosted top-left status badge (`在看`/`在读`/`想看`/`想读`/`已看`/`已读`), title, subtle star rating row ONLY when `item.rating !== undefined` (Review Focus #2), optional progress badge, and full comment reveal on non-compact mode.
- `RecentMediaStrip.astro`: sits inside the lower section of homepage `#board` with a subtle top divider, title `近期书影 · 追番`, pill tabs (`全部` / `追番` / `书影`), `查看全部 →` link to `/media`, and 4-column desktop / 2-column mobile grid filtered instantaneously client-side.

- [ ] **Step 2: Implement `src/pages/index.astro` and `src/pages/page/[page].astro`**

Render `HeroBanner` (`variant="home"`), overlapping `#board` (`-mt-16 relative z-10 max-w-5xl mx-auto rounded-2xl`), paginated post list (6 posts per page) with clean pill pagination or archive CTA, followed by `RecentMediaStrip`.

- [ ] **Step 3: Build post-page components (`CategorySidebar`, `TableOfContents`, `CopyrightCard`, `GiscusSlot`) and `src/pages/posts/[...slug].astro`**

- `CategorySidebar.astro`: sticky left sidebar (`hidden xl:block`) showing collapsible category groups with post counts and current-post highlight.
- `TableOfContents.astro`: sticky right sidebar (`hidden xl:block`) built from Astro `headings` (depth 2–3) with `IntersectionObserver` active highlight + `#4A6FA5` left indicator bar; renders nothing/graceful placeholder when a short essay has zero H2/H3 headings (Review Focus #4).
- `CopyrightCard.astro`: calm tinted card displaying author `tpa_dada`, canonical post link, CC BY-NC-SA 4.0 license notice, and subtle `CC` watermark.
- `GiscusSlot.astro`: renders Giscus container/script only when `siteConfig.giscus.enabled === true`.
- `posts/[...slug].astro`: compact inner hero with title + date + word count + reading time; 3-column desktop grid (`xl:grid-cols-[220px_minmax(0,1fr)_220px]`); optional soft blue "last updated" callout when `updatedDate` exists; prose body with code-block copy buttons injected cleanly; tags row; `CopyrightCard`; Prev/Next navigation; `GiscusSlot`.

- [ ] **Step 4: Build & check rendered routes**

Run: `npm run build`
Expected: `dist/index.html` and `dist/posts/*/index.html` for every published post build with zero warnings/errors.

- [ ] **Step 5: Commit**

```powershell
git add src/components/PostCard.astro src/components/MediaCard.astro src/components/RecentMediaStrip.astro src/components/CategorySidebar.astro src/components/TableOfContents.astro src/components/CopyrightCard.astro src/components/GiscusSlot.astro src/pages/index.astro src/pages/page/ src/pages/posts/
git commit -m "feat: implement homepage feed, recent media strip, and 3-column post pages"
```

---

### Task 6: Media Shelf (`书影追番`), Archives, Categories, Tags, About/Friends & 404

**Files:**
- Create: `src/pages/media.astro`, `src/pages/archives.astro`, `src/pages/categories/index.astro`, `src/pages/tags/index.astro`, `src/pages/about.astro`, `src/pages/404.astro`

**Interfaces:**
- Consumes: `BaseLayout`, `HeroBanner`, `MediaCard`, `PostCard`, `src/lib/posts.ts`, `src/lib/media.ts`, `siteConfig`
- Produces: Complete static routes `/media`, `/archives`, `/categories`, `/tags`, `/about`, `/404`

- [ ] **Step 1: Implement `src/pages/media.astro` (书影追番清单页)**

Compact inner hero displaying `computeMediaStats` summary (`记录了 X 部番剧 · Y 部电影 · Z 本书`). Inside `#board`, two crisp filter rows (媒介：`全部 / 追番 / 电影 / 书籍`; 状态：`全部 / 在看·在读 / 想看·想读 / 已看·已读`) + live result count + empty-state message when a combination has 0 matches + responsive poster grid using `MediaCard` (`compact={false}`, showing comment, date, progress, and optional rating). Support URL query params (`?type=anime`) so homepage links can pre-filter seamlessly.

- [ ] **Step 2: Implement `src/pages/archives.astro`, `src/pages/categories/index.astro`, and `src/pages/tags/index.astro`**

- `archives.astro`: year-grouped calm timeline (`groupPostsByYear`) inside `#board` with date, post title, and subtle category pill.
- `categories/index.astro` & `tags/index.astro`: summary pill bar with counts + client-side instant filter (also respecting `?c=` / `?t=` query params) showing matching post rows cleanly without full-page reloads.

- [ ] **Step 3: Implement `src/pages/about.astro` and `src/pages/404.astro`**

- `about.astro`: compact inner hero (`hero-inner.jpg`) + centered circular avatar (`128px`, subtle ring & shadow) straddling the hero/`#board` seam + display name `tpa_dada` + signature + monochrome social icons (GitHub, RSS, Email, etc., driven by `siteConfig.socials`) + quiet personal intro + `友链` card grid (`siteConfig.friends`).
- `404.astro`: calm centered 404 inside `#board` with subtle illustration/typography and return-home / search links.

- [ ] **Step 4: Build check**

Run: `npm run build`
Expected: `dist/media/index.html`, `dist/archives/index.html`, `dist/categories/index.html`, `dist/tags/index.html`, `dist/about/index.html`, and `dist/404.html` all generated cleanly.

- [ ] **Step 5: Commit**

```powershell
git add src/pages/media.astro src/pages/archives.astro src/pages/categories/ src/pages/tags/ src/pages/about.astro src/pages/404.astro
git commit -m "feat: add media shelf, archives, categories, tags, about/friends, and 404 pages"
```

---

### Task 7: End-to-End Build Verification, Browser Visual QA & README

**Files:**
- Create: `tests/build-smoke.test.ts`
- Create: `README.md`

**Interfaces:**
- Consumes: Built `dist/` directory produced by `npm run build`
- Produces: Automated dist integrity test suite + clear Chinese maintenance & custom-domain (`www.tpadada.com`) guide in `README.md`

- [ ] **Step 1: Write `tests/build-smoke.test.ts` pinning Review Focus #1 and #5**

Assert against built `dist/`:
- Required files exist: `index.html`, `media/index.html`, `archives/index.html`, `categories/index.html`, `tags/index.html`, `about/index.html`, `404.html`, `search.json`, `rss.xml`.
- `search.json` parses as non-empty JSON array containing both `'post'` and `'media'` records, and excludes any `draft: true` slug.
- `rss.xml` contains `<title>可能是空白</title>` and valid `<item>` entries.
- Scan every `<img ... src="...">` across all `dist/**/*.html`: assert zero external `http://`/`https://` hotlinks and assert every local `/images/...` path exists on disk inside `dist/`.

- [ ] **Step 2: Run full build and Vitest suite**

Run: `npm run build; npx vitest run`
Expected: Every test file (unit + build-smoke) PASSES with 0 failures.

- [ ] **Step 3: Run local preview & visual inspection via `browser` subagent**

Start `npm run preview` locally (daemon), delegate visual QA to the `browser` subagent checking:
- Desktop (`1280px`) Light & Dark modes on `/`, `/posts/<slug>` (verify 3-column layout, TOC highlight, code copy), `/media` (test type × status filter buttons), `/about` (verify straddling circular avatar + friend cards), and `Ctrl+K` SearchModal.
- Mobile (`390px`) layout on `/` and `/media` (verify zero horizontal overflow, clean hamburger menu, readable stacked cards).
- Zero console errors and zero HTTP 404 image/script requests.
Stop the local preview server once done and fix any visual polish issues discovered.

- [ ] **Step 4: Write `README.md`**

Document in crisp Chinese:
1. Local development (`npm run dev`, `npm run build`, `npm test`).
2. How to add a new essay/note in `src/content/posts/` (with frontmatter template).
3. How to update anime/movies/books in `src/data/media.json`.
4. How to customize site name, nickname, avatar, hero, friend links, and optional Giscus in `src/config/site.ts`.
5. How to deploy updates (`npm run deploy`) and how to bind `tpadada.com` & `www.tpadada.com` once purchased (Cloudflare Workers -> Settings -> Domains & Routes -> Add Custom Domain, then update `site` in `astro.config.mjs`).

- [ ] **Step 5: Commit**

```powershell
git add tests/build-smoke.test.ts README.md
git commit -m "test: add dist integrity verification and maintenance documentation"
```

---

### Task 8: GitHub Public Repo Sync & Live Cloudflare Workers Deployment

**Files:**
- Modify (if needed): `astro.config.mjs` (set exact live `site` URL once Cloudflare `workers.dev` subdomain is confirmed)

**Interfaces:**
- Consumes: Clean verified `main` branch + `wrangler.jsonc` + `dist/`
- Produces: Live public Cloudflare Workers URL (`https://tpadada.<subdomain>.workers.dev`) and public GitHub repository (`https://github.com/3541206/tpadada-blog`)

- [ ] **Step 1: Verify Cloudflare `workers.dev` subdomain & deploy via Wrangler**

Check Cloudflare `workers/subdomain` via Cloudflare MCP (initialize subdomain if unset), run `npx wrangler deploy` (or deploy via Wrangler CLI with verified auth) to publish `tpadada` Static Assets, and capture the exact live URL `https://tpadada.<subdomain>.workers.dev`.

- [ ] **Step 2: Align `site` URL in `astro.config.mjs`, rebuild, re-verify & redeploy if changed**

If `astro.config.mjs`'s `site` differs from the actual live `https://tpadada.<subdomain>.workers.dev`, update `astro.config.mjs`, run `npm run build; npx vitest run`, commit `chore: set live Cloudflare Workers site URL`, and redeploy so `/rss.xml` and canonical links point to the exact live origin.

- [ ] **Step 3: Create public GitHub repo `3541206/tpadada-blog` and push `main`**

Run plugin `gh.cmd repo create 3541206/tpadada-blog --public --description "可能是空白 — 个人随笔、笔记与书影追番小窝" --source=. --remote=origin` and push `main` (`git push -u origin main`).

- [ ] **Step 4: Live deployment verification**

Open the live `https://tpadada.<subdomain>.workers.dev` URL via the `browser` subagent to verify HTTP 200 on `/`, `/media`, `/about`, `/rss.xml`, and custom `/404` behavior, with zero console errors or broken images. Report both the live website URL and the GitHub repository URL to the user.
