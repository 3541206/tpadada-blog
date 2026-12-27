# 可能是空白

> `tpa_dada` 的个人随笔、笔记与书影追番小窝。基于 **Astro** 纯静态构建，部署于 **Cloudflare Workers Static Assets**。

## 本地开发与校验

```bash
npm install
npm run dev      # 本地开发预览（默认 http://localhost:4321）
npm run build    # 生成静态站点产物至 dist/
npm test         # 运行全部单元测试与 dist 构建完整性检查
npm run deploy   # 构建并部署到 Cloudflare Workers
```

## 日常内容维护

### 1. 写新随笔 / 笔记
在 `src/content/posts/` 下新建 `.md` 文件（文件名即文章链接 slug）：

```markdown
---
title: 文章标题
description: 一两句简介，会显示在首页卡片与搜索结果里
pubDate: 2026-12-27
updatedDate: 2026-12-28 # 可选，填写后正文顶部显示更新提示条
category: 随笔
tags:
  - 日常
  - 笔记
cover: /images/posts/cover-1.svg # 可选，留空自动使用默认封面
draft: false # 设为 true 时不会发布到线上、搜索或 RSS
---

正文内容，支持标准 Markdown 与代码块高亮。
```

### 2. 更新追番与书影清单
编辑 `src/data/media.json`，按如下格式新增或修改条目：

```json
{
  "id": "unique-id",
  "title": "作品名",
  "originalTitle": "原名（可选）",
  "type": "anime",      // "anime" | "movie" | "book"
  "status": "doing",    // "doing"（在看/在读） | "wish"（想看/想读） | "done"（已看/已读）
  "cover": "/images/media/anime-1.svg",
  "rating": 5,          // 可选，1~5 整数；想看/想读可不填
  "date": "2026-12-27",
  "progress": "6 / 12 集", // 可选
  "comment": "一句简短感受",
  "tags": ["治愈", "日常"]
}
```

### 3. 修改站名、昵称、头像、头图、友链与评论区
所有个人配置集中在一处：**`src/config/site.ts`**。
- 替换头像 / 头图：把你的图片放到 `public/images/`，并在 `src/config/site.ts` 修改对应路径即可。
- 开启免费评论区（Giscus）：在 GitHub 仓库 `3541206/tpadada-blog` 开启 **Discussions**，安装 Giscus App 获取 `repoId` 和 `categoryId`，填回 `siteConfig.giscus` 并将 `enabled` 设为 `true` 即可。

## 后续绑定自定义域名（例如 `www.tpadada.com`）

> 注：公网 DNS 规范不允许域名包含下划线 `_`，因此无法注册 `www.tpa_dada.com`，建议注册 `tpadada.com`（或 `tpa-dada.com`）。

购买域名并将域名 DNS 托管至 Cloudflare 后，只需两步：
1. 打开 **Cloudflare Dashboard → Workers & Pages → `tpadada` → Settings → Domains & Routes → Add → Custom Domain**，依次添加 `tpadada.com` 与 `www.tpadada.com`（Cloudflare 会自动签发 HTTPS 证书）。
2. 将 `astro.config.mjs` 和 `src/config/site.ts` 中的 `site` / `siteUrl` 改为 `https://www.tpadada.com`，运行 `npm run deploy` 即可同步更新 RSS 与规范链接。
