import * as cheerio from 'cheerio';
import pLimit from 'p-limit';
import { fetchText } from './fetcher.js';
import type { CrawledPage } from './types.js';

export interface CrawlOptions {
  maxPages: number;
  depth: number;
  concurrency: number;
  onPage?: (url: string, count: number) => void;
}

/** Normalize a URL for dedupe: drop fragment, keep query, strip trailing slash. */
function normalize(url: string): string {
  try {
    const u = new URL(url);
    u.hash = '';
    let s = u.toString();
    if (s.endsWith('/') && u.pathname !== '/') s = s.slice(0, -1);
    return s;
  } catch {
    return url;
  }
}

function isCrawlable(url: string, origin: string): boolean {
  try {
    const u = new URL(url);
    if (u.origin !== origin) return false;
    if (!/^https?:$/.test(u.protocol)) return false;
    // Skip obvious asset/download extensions.
    if (
      /\.(pdf|zip|png|jpe?g|gif|svg|webp|avif|ico|css|js|mp4|mp3|woff2?|ttf|xml|json)$/i.test(
        u.pathname
      )
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Bounded same-origin BFS crawl. Returns cached HTML for each page. */
export async function crawl(
  seed: string,
  opts: CrawlOptions
): Promise<CrawledPage[]> {
  const origin = new URL(seed).origin;
  const limit = pLimit(opts.concurrency);
  const seen = new Set<string>();
  const pages: CrawledPage[] = [];

  let frontier: { url: string; depth: number }[] = [
    { url: normalize(seed), depth: 0 },
  ];
  seen.add(normalize(seed));

  while (frontier.length > 0 && pages.length < opts.maxPages) {
    const batch = frontier;
    frontier = [];

    const results = await Promise.all(
      batch.map((item) =>
        limit(async () => {
          if (pages.length >= opts.maxPages) return null;
          const res = await fetchText(item.url);
          const isHtml =
            res.contentType.includes('html') ||
            /<html|<!doctype html/i.test(res.body.slice(0, 200));
          if (!res.ok || !isHtml) {
            // Still record non-200s at the seed so SSL/status is visible.
            return { page: null, links: [] as string[], item };
          }
          const page: CrawledPage = {
            url: item.url,
            status: res.status,
            html: res.body,
            depth: item.depth,
          };
          // Extract links for the next depth level.
          const links: string[] = [];
          if (item.depth < opts.depth) {
            const $ = cheerio.load(res.body);
            $('a[href]').each((_, el) => {
              const href = $(el).attr('href');
              if (!href) return;
              if (/^(mailto:|tel:|javascript:|#)/i.test(href)) return;
              try {
                const abs = normalize(new URL(href, item.url).toString());
                if (isCrawlable(abs, origin)) links.push(abs);
              } catch {
                /* ignore malformed */
              }
            });
          }
          return { page, links, item };
        })
      )
    );

    for (const r of results) {
      if (!r) continue;
      if (r.page && pages.length < opts.maxPages) {
        pages.push(r.page);
        opts.onPage?.(r.page.url, pages.length);
      }
      for (const link of r.links) {
        if (!seen.has(link) && seen.size < opts.maxPages * 20) {
          seen.add(link);
          frontier.push({ url: link, depth: r.item.depth + 1 });
        }
      }
    }
  }

  return pages;
}
