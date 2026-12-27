export interface NavItem {
  label: string;
  href: string;
}

export interface SocialLink {
  label: string;
  href: string;
  icon: 'github' | 'rss' | 'mail' | 'bilibili' | 'x';
}

export interface FriendLink {
  name: string;
  url: string;
  avatar: string;
  description: string;
}

export interface GiscusConfig {
  enabled: boolean;
  repo: string;
  repoId: string;
  category: string;
  categoryId: string;
  mapping: 'pathname' | 'url' | 'title';
  lang: string;
}

export interface SiteConfig {
  title: string;
  subtitle: string;
  description: string;
  author: string;
  signature: string;
  location: string;
  siteUrl: string;
  heroHomeImage: string;
  heroInnerImage: string;
  avatar: string;
  defaultPostCover: string;
  heroQuotes: string[];
  postsPerPage: number;
  license: {
    name: string;
    url: string;
  };
  nav: NavItem[];
  socials: SocialLink[];
  friends: FriendLink[];
  giscus: GiscusConfig;
}

export const siteConfig: SiteConfig = {
  title: '可能是空白',
  subtitle: '安静记录随笔、笔记，以及路过的番剧与书影',
  description: '可能是空白 — tpa_dada 的个人随笔、笔记、追番与书影小窝。',
  author: 'tpa_dada',
  signature: '在缓慢的日子里，留一点空白给文字、番剧和书影。',
  location: '此时此地',
  siteUrl: 'https://tpadada.tpadada.workers.dev',
  heroHomeImage: '/images/hero-home.svg',
  heroInnerImage: '/images/hero-inner.svg',
  avatar: '/images/avatar.svg',
  defaultPostCover: '/images/posts/cover-1.svg',
  heroQuotes: [
    '慢下来，记录喜欢的世界',
    '留一点空白，安放随笔、番剧与书影',
    '雨停之后，云层会透出柔和的光',
  ],
  postsPerPage: 6,
  license: {
    name: 'CC BY-NC-SA 4.0',
    url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans',
  },
  nav: [
    { label: '首页', href: '/' },
    { label: '归档', href: '/archives' },
    { label: '分类', href: '/categories' },
    { label: '书影追番', href: '/media' },
    { label: '关于', href: '/about' },
  ],
  socials: [
    { label: 'GitHub', href: 'https://github.com/3541206', icon: 'github' },
    { label: 'RSS 订阅', href: '/rss.xml', icon: 'rss' },
  ],
  friends: [
    {
      name: '鸽子窝',
      url: 'https://www.aye10032.com/',
      avatar: '/images/friends/friend-1.svg',
      description: '技术笔记与二次元日常的安静角落，也是本站最初的灵感来源。',
    },
    {
      name: '晴空手记',
      url: 'https://astro.build/',
      avatar: '/images/friends/friend-2.svg',
      description: '示例友链 · 可在 src/config/site.ts 里随时替换成你的朋友。',
    },
    {
      name: '夜读电台',
      url: 'https://workers.cloudflare.com/',
      avatar: '/images/friends/friend-3.svg',
      description: '示例友链 · 记录电影、音乐与深夜书房的慢节奏空间。',
    },
  ],
  giscus: {
    enabled: false,
    repo: '3541206/tpadada-blog',
    repoId: '',
    category: 'Announcements',
    categoryId: '',
    mapping: 'pathname',
    lang: 'zh-CN',
  },
};
