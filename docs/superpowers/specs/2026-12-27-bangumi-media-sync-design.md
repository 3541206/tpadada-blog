# 升级设计文档：Bangumi 全品类实时同步与多源封面自动识别（方案 A）

- **日期**：2026-12-27
- **项目目录**：`d:\web`（现有 Astro 静态个人网站「可能是空白」`https://tpadada.tpadada.workers.dev/`）
- **工作规模**：中等完整功能升级（前端书影分类扩展 + Cloudflare Worker `/api/media` & `/api/cover` 实时同步层 + 本地多源自动补封面脚本 + 测试与线上部署）

---

## 1. 意图与背景（Why）

用户平时主要使用 **AniCh** 追番，并已拥有 **Bangumi (`bgm.tv`)** 账号（AniCh 会自动将追番进度同步至 Bangumi）。用户希望网站做到两件事：
1. **自动更新在看与已看记录**：只需绑定 Bangumi 用户名，就能把自己在 AniCh 追的番剧，以及在 Bangumi 标记的**漫画、小说、电影/电视剧**全部自动同步到网站，无需每次手动改代码或重发版；
2. **全品类封面自动识别**：对于用户手动记录在本地 `src/data/media.json` 里的电影、电视剧、小说、漫画，只要填写作品名和类型（封面留空），即可自动调用 Bangumi 及同类开放 API（NeoDB、Open Library、可选 TMDB）识别并补齐高清封面、原名与元数据。

域名暂时维持现状（`https://tpadada.tpadada.workers.dev/`），后续用户购入或申请域名后可随时独立绑定。

---

## 2. 目标、非目标与反目标

### 目标（Goals）
- **4 大品类清晰划分**：将站点「书影追番」品类升级为 **`追番 (anime)` · `影视 (movie，含电影与电视剧)` · `小说 (novel，含轻小说与书籍)` · `漫画 (manga)`**，兼容并平滑迁移现有 `media.json` 数据（保留 3 种进度状态：`在看·在读 doing` / `想看·想读 wish` / `已看·已读 done`）。
- **Cloudflare Worker 实时全同步（方案 A）**：
  - `GET /api/media`：拉取配置好的 Bangumi 公开收藏，全同步 `subject_type=2`（动画 → `anime`）、`subject_type=1`（书籍 → 自动按标签区分 `manga` 与 `novel`）、`subject_type=6`（三次元 → `movie`），自动转换进度（如 `9 / 13 集`、`4 / 12 卷`）、5 星评分（Bangumi 10 分制折算为 1–5 星，未评保持 `undefined`）、短评与更新时间；通过 **Cloudflare Workers KV (`MEDIA_CACHE`)** 缓存 **15 分钟**（在 `*.workers.dev` 子域名下同样真正生效，且不破坏静态资产零 Worker 计费优势），`?refresh=1` 带 60 秒冷却防滥用。
  - `GET /api/cover?url=...`：同源封面代理，**严格精确域名白名单校验**（仅允许 `lain.bgm.tv`、`neodb.social`、`image.tmdb.org`），去 Referer、流式透传，带 24 小时 `Cache-Control` 与 `caches.default`（在 `workers.dev` 享浏览器 24h 缓存，日后绑定自定义域名自动升级为边缘缓存），彻底解决防盗链 403；Open Library 封面仅由本地 `media:enrich` 下载落盘，不经由线上代理，杜绝 `*.archive.org` 重定向扩大 SSRF 攻击面。
- **静态优先 + 实时无感合并与占位替换**：
  - 首屏静态 HTML 依然立刻渲染本地 `src/data/media.json`（零白屏、不破坏首屏速度）；
  - 现有 9 条示例书影记录标记为 `"demo": true`（仅作离线/未同步成功时的演示占位）；
  - 浏览器打开首页（近期书影条）、`/media/` 页及 `Ctrl + K` 全站搜索时，异步拉取 `/api/media`（配置真实公开 UID **`1287062`**）：
    - 当成功拿到真实 Bangumi 条目时，自动丢弃 `"demo": true` 占位条目，仅合并展示**你的真实 Bangumi 收藏 + 你日后自己在 `media.json` 新增的非占位条目**（按 `bangumiId` 或归一化标题去重，保留本地手写短评并以 Bangumi 最新进度为准）；
    - 当网络异常或 Bangumi 暂不可用时，无缝回退展示本地条目（含占位演示），零白屏零报错；
    - `SearchModal.astro`（`Ctrl + K`）在打开时同样合并 `/api/media` 实时结果，确保可以搜到你刚在 AniCh 看完的番剧。
- **全品类一键自动识别封面 (`npm run media:enrich`)**：
  - 用户在 `src/data/media.json` 新增电影、电视剧、小说、漫画时，可将 `cover` 留空或设为 `"auto"`；
  - 运行 `npm run media:enrich`，脚本按品类智能调用免费公开 API（**Bangumi Search API v0** + **NeoDB Catalog Search API** + **Open Library Search API**，若配置了 `TMDB_READ_TOKEN` 环境变量则额外增强电影/电视剧），自动匹配最佳结果、补全 `originalTitle` / `bangumiId`，并将高清封面下载保存至本地 `public/images/media/auto-<id>.<ext>`，写回 `src/data/media.json`。

### 非目标（Non-Goals）
- 不实现 Bangumi OAuth 登录或双向写入（站点只读用户公开收藏，不存放任何 Bangumi 密码或私人 Access Token）。
- 不接入需要付费或易触发反爬风控的私有抓包接口（例如无官方 API 的豆瓣网页爬虫或 Kazumi 私人 WebDAV 同步）。
- 不改动现有域名（`https://tpadada.tpadada.workers.dev/` 保持原状）。

### 反目标（Anti-Goals）
- **不能引入 SSRF / 开放代理漏洞**：`/api/cover` 必须严格校验 `https:` 协议与精确允许域名白名单，拒绝任何内网 IP、非白名单域名或重定向跳转至非白名单域名的请求。
- **不能因 Bangumi 上游抖动导致页面白屏或报错**：当 `BANGUMI_USERNAME` 未设置或 Bangumi API 超时/返回 5xx 时，`/api/media` 返回结构化降级 JSON，页面无缝回退展示本地 `media.json` 数据并给出安静的提示，零未捕获异常。
- **不能破坏静态资源零 Worker 开销优势**：`wrangler.jsonc` 必须配置 `run_worker_first: ["/api/*"]`，确保所有 HTML / CSS / SVG / RSS 仍由 Cloudflare Static Assets 边缘直接返回。

---

## 3. 方案对比与选定理由（Approaches）

| 方案 | 概述 | 权衡 | 结果 |
| :--- | :--- | :--- | :--- |
| **方案 A：Cloudflare Worker 实时同步 + 本地一键补封面** | 同域 Worker 提供 `/api/media`（15 分钟边缘缓存）与 `/api/cover`（白名单封面代理），前端无感合并；本地 `npm run media:enrich` 自动识别补全手写条目封面。 | 需从纯静态资产升级为「Static Assets + 轻量 Worker 路由」（仍在免费额度内）；AniCh 更新后十几分钟自动刷新，无需重部署。 | **用户选定** |
| **方案 B：纯静态 + GitHub Actions 定时同步** | 无 Worker 代码，靠 CI 每 6 小时拉取 Bangumi 重建部署。 | 需托管 Cloudflare Token 至 GitHub Secrets，实时性差。 | 放弃 |

---

## 4. 技术架构与数据协议

### 4.1 扩展后的 `MediaItem` 数据模型（`src/lib/media.ts`）
- `MediaType`: `'anime' | 'movie' | 'novel' | 'manga'`（同时在 Zod schema 预处理层平滑兼容旧值 `'book'` → `'novel'`，保证已有数据与历史习惯不报错）。
- `MediaStatus`: `'doing' | 'wish' | 'done'`（文案映射：`anime`/`movie` 用「在看 / 想看 / 已看」，`novel`/`manga` 用「在读 / 想读 / 已读」）。
- 新增可选字段：
  - `bangumiId?: number`（用于与 Bangumi 实时条目精准去重，并可跳转 `https://bgm.tv/subject/{id}`）
  - `source?: 'local' | 'bangumi'`（默认 `'local'`）
  - `demo?: boolean`（默认 `false`；现有 9 条示例数据标记为 `true`，当远端 Bangumi 同步返回真实条目时自动剔除占位数据）
  - `cover`: 本地 `media.json` 允许留空或 `"auto"`（由 `media:enrich` 补全；渲染前若仍为空则回退至本地品类默认 SVG 占位图，绝不产生空 `src`）。
- 合并策略 `mergeMediaItems(localItems, remoteItems)`:
  - 当 `remoteItems.length > 0` 时，先过滤掉 `localItems` 中 `demo === true` 的占位条目，仅保留用户真实手写条目与 `remoteItems` 合并；当 `remoteItems.length === 0`（降级回退）时保留全部 `localItems`；
  - 优先按 `bangumiId` 匹配，其次按归一化 `title`（去空格转小写）匹配；
  - 命中同一作品时：以 Bangumi 的最新 `status`、`progress`、`date` 和封面为准，若本地手写了非空 `comment` 则保留本地短评，否则取 Bangumi 简评；
  - 未命中的本地真实条目与 Bangumi 条目全部保留，统一按 `date` 降序排列。

### 4.2 Bangumi 收藏映射与分页规则（`src/lib/bangumi.ts`）
- 请求接口：`GET https://api.bgm.tv/v0/users/{username}/collections?subject_type={type}&limit=50&offset={offset}`
- 分页拉取策略（我的建议）：针对 3 个 `subject_type`（`2` 动画、`1` 书籍、`6` 三次元），先拉第 1 页（`limit=50, offset=0`），若 `total > 50` 则继续分页拉取至最多每类 **3 页（150 条/类，总计上限 450 条、最多 9 次上游子请求，远低于 Cloudflare 单次 50 子请求上限）**；同时先保证「在看/在读 (`type=3`)」优先完整拉取，避免被历史已看挤出。返回元数据附带 `truncated` 标志，确保统计口径透明。
- 每次请求均附带合规 `User-Agent`（来自 `env.SITE_USER_AGENT`）和 `Accept: application/json`，并设置单请求超时 `8000ms`。
- `subject_type=1` 区分小说与漫画规则：
  - 检查 `item.tags` 与 `item.subject.tags`（名称列表）是否包含漫画关键词（`漫画`、`漫畫`、`manga`、`单行本`、`コミックス`、`条漫`、`国漫`、`韩漫`、`美漫`）；命中则为 `'manga'`，否则为 `'novel'`。
- 收藏状态映射（Bangumi `item.type`）：
  - `1` → `'wish'`，`2` → `'done'`，`3` → `'doing'`；
  - `4`（搁置）与 `5`（抛弃）默认过滤不展示在主书影清单中（保持三态整洁，可在未来按需放开）。
- 评分映射：`item.rate > 0 ? Math.max(1, Math.min(5, Math.round(item.rate / 2))) : undefined`。
- 进度映射：
  - `anime` / `movie`：若 `ep_status > 0`，显示 `subject.eps > 0 ? "${ep_status} / ${subject.eps} 集" : "第 ${ep_status} 集"`；
  - `novel` / `manga`：若 `vol_status > 0`，显示 `subject.volumes > 0 ? "${vol_status} / ${subject.volumes} 卷" : "第 ${vol_status} 卷"`；否则若 `ep_status > 0`，显示 `第 ${ep_status} 话`。
- 封面地址：取 `subject.images.common || subject.images.medium || subject.images.large`，转换为同源代理地址 `/api/cover?url=${encodeURIComponent(rawUrl)}`；若缺失则使用品类本地默认 SVG。

### 4.3 Cloudflare Worker 设计（`worker/index.ts` & `wrangler.jsonc`）
- **配置更新（遵循 Cloudflare Workers 最佳实践）**：
  - `wrangler.jsonc`：
    - `main: "worker/index.ts"`
    - `compatibility_date: "2026-12-27"`
    - `compatibility_flags: ["nodejs_compat"]`
    - `assets: { directory: "./dist", binding: "ASSETS", not_found_handling: "404-page", html_handling: "auto-trailing-slash", run_worker_first: ["/api/*"] }`
    - `kv_namespaces: [{ binding: "MEDIA_CACHE", id: "<部署时自动创建>" }]`（解决 `caches.default` 在 `*.workers.dev` 上为 no-op 的限制，使 15 分钟服务端缓存立即可用）
    - `observability: { enabled: true, logs: { enabled: true, head_sampling_rate: 1 }, traces: { enabled: true, head_sampling_rate: 0.01 } }`
    - `vars: { BANGUMI_USERNAME: "1287062", SITE_USER_AGENT: "tpadada-blog/1.0 (https://github.com/3541206/tpadada-blog)" }`
  - 运行 `npx wrangler types` 生成 `worker-configuration.d.ts`，Worker 入口使用 `satisfies ExportedHandler<Env>`，不手写重复 `Env`。
  - 日志全部使用结构化 JSON（`console.log(JSON.stringify({...}))` / `console.error(JSON.stringify({...}))`）。
- **路由表**：
  - `GET /api/media`：
    - 优先读取 `env.MEDIA_CACHE`（Key：`bangumi:v1:${username}`，TTL `900s`）；
    - 未命中时分页拉取 Bangumi 3 个 `subject_type`，返回 `{ ok: true, username, syncedAt, truncated, items }` 并通过 `ctx.waitUntil(env.MEDIA_CACHE.put(...))` 写入 15 分钟缓存；
    - 支持 `?refresh=1` 手动刷新，带 `60s` 冷却检查（距上次 `syncedAt` 不足 60 秒时直接返回缓存），防止反复刷爆 Bangumi 接口；
    - 未配置用户名或上游异常时返回 `{ ok: false, username, error, truncated: false, items: [] }`（HTTP 200 附带 `ok: false` 以便前端安静回退，并记录 `console.error` JSON 日志）。
  - `GET /api/cover?url=...`：
    - 校验 `url` 必须是 `https:`（无自定义端口）且 `hostname` 严格属于精确白名单 `['lain.bgm.tv', 'neodb.social', 'image.tmdb.org']`；拒绝非白名单 host（返回 403）；
    - `fetch(targetUrl, { redirect: 'manual', headers: { 'User-Agent': ... } })`（若返回 3xx 且 `Location` 不在精确白名单则直接拒绝返回 403，彻底阻断跳转 SSRF）；
    - 校验响应 `Content-Type` 以 `image/` 开头后直接流式返回 `upstream.body`，设 `Cache-Control: public, max-age=86400` 并通过 `ctx.waitUntil` 尝试写入 `caches.default`（在自定义域名生效边缘缓存，在 `workers.dev` 保持浏览器 24h 缓存）。
  - 其他路径：回退至 `env.ASSETS.fetch(request)`。

### 4.4 本地多源自动补封面脚本（`scripts/enrich-media.mjs` + `src/lib/cover-resolver.ts`）
- **触发方式**：`npm run media:enrich`（支持 `--dry-run` 预览与 `--force` 强制重新匹配）。
- **解析链路（按品类自动择优，零 API Key 即可跑通）**：
  - `anime`：Bangumi Search (`type: [2]`) → NeoDB (`category=tv,movie`)
  - `manga`：Bangumi Search (`type: [1]`，优先含漫画标签条目) → NeoDB (`category=book`)
  - `novel`：Bangumi Search (`type: [1]`) → NeoDB (`category=book`) → Open Library (`cover_i`)
  - `movie`：NeoDB (`category=movie,tv`) → Bangumi Search (`type: [6]`) → 可选 TMDB（检测到 `process.env.TMDB_READ_TOKEN` 时优先调用）
- **资产落盘**：匹配成功后自动校验图片合法性并下载到 `public/images/media/auto-<id>.<ext>`，更新 `src/data/media.json` 的 `cover`、`originalTitle`（若原缺失）与 `bangumiId`（若来自 Bangumi）；保留原有手写评分、状态与短评不覆盖。
- **实时阅读/搜索体验**：如果用户只改了 `media.json` 还没跑 `media:enrich`，构建时自动回退至对应品类的精美本地 SVG 默认封面，确保站内永不出现破图。

### 4.5 前端交互更新
- **首页「近期书影 · 追番」条（`RecentMediaStrip.astro`）**：
  - 筛选胶囊更新为：`全部` / `追番` / `影视` / `小说` / `漫画`；
  - 页面加载后静默请求 `/api/media`，将最新 Bangumi 在看/已看条目与本地合并并平滑刷新前 4 张海报（保留当前选中标签）。
- **独立「书影追番」页（`src/pages/media.astro`）**：
  - 媒介筛选升级为 5 项：`全部` · `追番` · `影视` · `小说` · `漫画`；
  - 进度筛选保持 4 项：`全部` · `在看·在读` · `想看·想读` · `已看·已读`（并在同步完成后自动重算顶部标题统计与各筛选按钮实时计数）；
  - 分批渲染（我的建议）：当同步记录较多时，每次展示 **24 张卡片** + 底部「加载更多」按钮，配合 `loading="lazy"`，避免一次涌入上百条记录导致并发封面请求过载；
  - 顶部右侧增加安静的同步状态小字（如 `已同步 Bangumi · @xxx` + 点击图标手动刷新按钮）；
  - 来自 Bangumi 的卡片附带小链接直达对应 `bgm.tv/subject/{id}` 词条页。

---

## 5. 决策归属明细

### 用户已确认的决策
- 选择 **方案 A（Cloudflare Worker 实时自动同步 + 本地一键补封面脚本）**。
- Bangumi **全同步**（动画 + 小说/漫画 + 电影/电视剧全部同步），公开账号 UID 绑定为 **`1287062`**（`https://bangumi.tv/user/1287062`）。
- 现有 9 条示例书影数据作为 **`demo: true` 演示占位**，成功同步真实 Bangumi 记录后自动替换，且 `Ctrl + K` 全站搜索同步纳入实时 Bangumi 条目。
- 域名 **先保持原状**（`https://tpadada.tpadada.workers.dev/`）。

### 我的建议项（请审阅时确认）
- **四品类划分**：将原先的 `书籍` 细分为 **`小说` (`novel`)** 与 **`漫画` (`manga`)**，与 **`追番` (`anime`)**、**`影视` (`movie`，含电影与电视剧)** 组成四类，完全贴合你提到的「动漫、电影电视剧、小说、漫画」，同时自动兼容旧 `book` 字段。
- **免费 Cloudflare Workers KV 缓存**：因为 `caches.default` 在 `*.workers.dev` 上不会生效，新建一个免费的 Cloudflare KV 命名空间 `MEDIA_CACHE` 缓存 `/api/media`（15 分钟 TTL + `?refresh=1` 60 秒冷却），既在现有免费子域真正提速防限流，又不影响静态页面零 Worker 开销。
- **分页拉取 + 客户端「加载更多」**：按 `subject_type` 分页拉取（每类最多 3 页 / 150 条，优先保证「在看/在读」全量出现），`/media/` 页每批展示 24 张卡片 + 懒加载，防止收藏多时瞬间触发大量封面请求；搁置（4）与抛弃（5）默认不显示在主三态清单。
- **严格收紧封面代理白名单**：`/api/cover` 仅允许精确域名 `lain.bgm.tv`、`neodb.social`、`image.tmdb.org` 且禁止跳出白名单的 3xx 重定向，零 SSRF 风险；Open Library 封面（常重定向到 `*.archive.org`）仅由本地 `npm run media:enrich` 下载落盘到 `public/images/media/`。

### 留给实现者（Builder）自行决定的细节
- Cloudflare Worker 部署方式（继续通过已授权 Cloudflare MCP 上传 ESM `worker.js` + `assets.jwt` 与 `vars`，或本地 `wrangler`）。
- 客户端动态卡片 DOM 渲染模板复用方式与骨架/淡入过渡细节。
- `media:enrich` 脚本中的请求节流间隔（如 300ms）与重名匹配打分启发式细节。
