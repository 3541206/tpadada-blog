import { getCollection, type CollectionEntry } from 'astro:content';
import { siteConfig } from '../config/site';
import mediaRaw from '../data/media.json';
import {
  filterPublishedPosts,
  normalizePost,
  sortPostsByDate,
  type PostEntry,
} from './posts';
import { parseMediaList, type MediaItem } from './media';

export interface PublishedPostWithEntry {
  post: PostEntry;
  entry: CollectionEntry<'posts'>;
}

export async function getPublishedPostEntries(): Promise<PublishedPostWithEntry[]> {
  const entries = await getCollection('posts');
  const pairs = entries
    .map((entry) => ({
      entry,
      post: normalizePost(
        {
          slug: entry.id,
          title: entry.data.title,
          description: entry.data.description,
          pubDate: entry.data.pubDate,
          updatedDate: entry.data.updatedDate,
          category: entry.data.category,
          tags: entry.data.tags,
          cover: entry.data.cover,
          draft: entry.data.draft,
          body: entry.body ?? '',
        },
        siteConfig.defaultPostCover,
      ),
    }))
    .filter(({ post }) => !post.draft)
    .sort((a, b) => b.post.pubDate.getTime() - a.post.pubDate.getTime());

  return pairs;
}

export async function getPublishedPosts(): Promise<PostEntry[]> {
  const entries = await getPublishedPostEntries();
  return sortPostsByDate(filterPublishedPosts(entries.map((item) => item.post)));
}

export function getMediaItems(): MediaItem[] {
  return parseMediaList(mediaRaw);
}
