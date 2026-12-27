import type { APIRoute } from 'astro';
import { getMediaItems, getPublishedPosts } from '../lib/content';
import { buildSearchIndex } from '../lib/search';

export const prerender = true;

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts();
  const media = getMediaItems();
  const records = buildSearchIndex(posts, media);

  return new Response(JSON.stringify(records), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
