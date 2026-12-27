---
title: 用 Astro 搭一个安静的个人小窝
description: 记录从零搭建轻量静态博客的过程：内容集合、明暗主题切换、本地搜索，以及用 Cloudflare Workers 部署上线的完整配置。
pubDate: 2026-12-20
updatedDate: 2026-12-27
category: 笔记
tags:
  - Astro
  - Cloudflare
  - 设计
cover: /images/posts/cover-2.svg
---

想做一个能安心用上好几年的个人网站，最重要的其实不是堆砌炫酷功能，而是**维护成本越低越好**——写文章只需丢进一个 Markdown 文件，记番剧与书影只需改一段 JSON，推完代码几秒钟就能全球上线。

## 为什么选择纯静态 Astro

相比传统博客引擎或重型单页应用，纯静态预渲染的 Astro 有三个非常踏实的优点：

1. **默认零多余 JavaScript**：文章正文、归档和分类页在构建期就全部生成干净的 HTML，移动端和弱网环境下也能瞬间打开。
2. **原生 Content Collections**：用 Zod 校验每篇随笔的 `frontmatter`，漏写日期或拼错字段在构建时立刻暴露。
3. **极易扩展小模块**：除了文章，想加一个支持「番剧 / 电影 / 书籍」与「想看 / 在看 / 已看」双维度筛选的书影页，不需要迁就任何现成主题的框架限制。

## 明暗主题防闪烁的关键一步

做暗色模式最容易踩的坑，是页面先闪一下白底，等脚本加载完再切黑。解决办法是在 `<head>` 最前面放一小段阻塞的轻量内联脚本，在首次绘制前就把 `data-theme` 设好：

```ts
const saved = localStorage.getItem('theme');
const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
const theme = saved === 'dark' || saved === 'light' ? saved : prefersDark ? 'dark' : 'light';
document.documentElement.dataset.theme = theme;
```

再配合 CSS 变量（浅色底 `#F2F4F8` + 白卡 `#FFFFFF`，暗色底 `#11151E` + 深蓝灰卡 `#1A212E`），切换过程既干脆又护眼。

## 静态产物部署到 Cloudflare Workers

对于纯静态预渲染的 Astro 站点，甚至不需要安装服务端 Adapter，只要一份极简的 `wrangler.jsonc` 就能直接托管到 Cloudflare Workers Static Assets：

```json
{
  "name": "tpadada",
  "compatibility_date": "2026-12-27",
  "assets": {
    "directory": "./dist",
    "not_found_handling": "404-page"
  }
}
```

### 日常写作工作流

- 新增文章：在 `src/content/posts/` 下新建 `.md` 文件；
- 更新书影：编辑 `src/data/media.json`；
- 本地预览确认后运行 `npm run deploy`，几秒内完成更新。
