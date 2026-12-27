import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { siteConfig } from '../config/site';
import { getPublishedPosts } from '../lib/content';

export const prerender = true;

export const GET: APIRoute = async (context) => {
  const posts = await getPublishedPosts();

  return rss({
    title: siteConfig.title,
    description: siteConfig.description,
    site: context.site ?? siteConfig.siteUrl,
    items: posts.map((post) => ({
      title: post.title,
      pubDate: post.pubDate,
      description: post.description,
      link: `/posts/${post.slug}/`,
      categories: Array.from(new Set([post.category, ...post.tags])),
    })),
    customData: '<language>zh-cn</language>',
  });
};
