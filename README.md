# 可能是空白

> `tpa_dada` 的个人随笔、笔记与书影追番小窝。基于 **Astro** 纯静态构建，搭配 **Cloudflare Workers Static Assets + KV 边缘缓存** 实现 Bangumi 全品类实时同步。

## 本地开发与校验

```bash
npm install
npm run dev           # 本地开发预览（默认 http://localhost:4321）
npm run build         # 生成静态站点产物至 dist/
npm test              # 运行全部单元测试与构建完整性检查
npm run media:enrich  # 为 media.json 中未填封面的电影/电视剧/小说/漫画自动识别并下载封面
npm run cf-typegen    # 修改 wrangler.jsonc 绑定后同步生成 Worker 类型定义
npm run deploy        # 构建并部署到 Cloudflare Workers
```

## 日常内容维护

### 1. 写新随笔 / 笔记
在 `src/content/posts/` 下新建 `.md` 文件（文件名即文章链接 slug）：

```markdown
---
title: 文章标题
description: 一两句简介，会显示在首页卡片与搜索结果里
pubDate: 2026-12-27
updatedDate: 2026-12-28
category: 随笔
tags:
  - 日常
  - 笔记
cover: /images/posts/cover-1.svg
draft: false
---

正文内容，支持标准 Markdown 与代码块高亮。
```

### 2. Bangumi / AniCh 自动追番与全品类同步
* 在 `wrangler.jsonc` 的 `vars.BANGUMI_USERNAME` 中已绑定你的公开 Bangumi UID（`1287062`，仅读取公开收藏，无需密码或 Token）。
* 在 **AniCh** 追番点格子，或在 **Bangumi** 标记动画、漫画、小说、电影/电视剧后，线上 Worker 接口 `/api/media` 会自动同步全品类收藏并写入 Cloudflare KV（15 分钟自动更新；在 `/media/` 页可点击刷新图标手动触发，带 60 秒冷却）。
* 实时同步的封面通过同域白名单代理 `/api/cover` 流式加载，杜绝防盗链破图。

### 3. 手动添加书影 & 自动识别封面
如果你想手动记录未在 Bangumi 标记的电影、电视剧、小说或漫画，在 `src/data/media.json` 追加一条记录，**将 `cover` 留空或写 `"auto"`**：

```json
{
  "id": "my-novel-1",
  "title": "作品名称",
  "type": "novel",
  "status": "doing",
  "cover": "",
  "rating": 5,
  "date": "2026-12-27",
  "progress": "第 3 章",
  "comment": "一句简短感受",
  "tags": ["随笔"]
}
```

字段说明：
* `type`：`"anime"`（追番）｜ `"movie"`（电影/电视剧）｜ `"novel"`（小说/书籍）｜ `"manga"`（漫画）
* `status`：`"doing"`（在看/在读）｜ `"wish"`（想看/想读）｜ `"done"`（已看/已读）
* `rating`：可选（1~5 整数，想看/想读可不填）

写完后运行：

```bash
npm run media:enrich
```

脚本会自动按品类依次检索 **Bangumi → NeoDB → Open Library**（若配置环境变量 `TMDB_READ_TOKEN` 还会优先用 TMDB 检索电影/电视剧），自动识别并下载高清封面到 `public/images/media/`，同时补全原名与 `bangumiId`。支持 `--dry-run` 预览和 `--force` 强制重新匹配。

### 4. 修改站名、昵称、头像、头图、友链与评论区
所有个人配置集中在一处：**`src/config/site.ts`**。
* 替换头像 / 头图：把图片放入 `public/images/`，并在 `src/config/site.ts` 修改对应路径即可。
* 开启免费评论区（Giscus）：在 GitHub 仓库 `3541206/tpadada-blog` 开启 **Discussions**，安装 Giscus App 获取 `repoId` 和 `categoryId`，填回 `siteConfig.giscus` 并将 `enabled` 设为 `true`。

## 后续绑定自定义域名（例如 `www.tpadada.com` 或免费二级域）

> 注：公网 DNS 规范不允许域名包含下划线 `_`，因此不能使用 `www.tpa_dada.com`，可使用 `www.tpadada.com` 或 `tpadada.dpdns.org` / `tpadada.is-a.dev`。

域名 DNS 托管至 Cloudflare 后：
1. 打开 **Cloudflare Dashboard → Workers & Pages → `tpadada` → Settings → Domains & Routes → Add → Custom Domain**，绑定目标域名（自动签发 HTTPS 证书，同时 `/api/cover` 自动获得 Cloudflare 边缘缓存）。
2. 将 `astro.config.mjs` 和 `src/config/site.ts` 中的 `site` / `siteUrl` 改为新域名，重新部署即可。
