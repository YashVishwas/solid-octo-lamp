import * as cheerio from 'cheerio';
import pLimit from 'p-limit';
import { headOrGet } from '../fetcher.js';
import type { CheckContext, CheckResult } from '../types.js';

export async function checkBrokenLinks(ctx: CheckContext): Promise<CheckResult[]> {
  const base = { id: 'broken-links', title: 'Broken Links', scope: 'page' as const };
  const limit = pLimit(ctx.concurrency);

  // Cache statuses across pages so shared links are checked once.
  const statusCache = new Map<string, Promise<number>>();
  const getStatus = (url: string): Promise<number> => {
    let p = statusCache.get(url);
    if (!p) {
      p = headOrGet(url).then((r) => r.status);
      statusCache.set(url, p);
    }
    return p;
  };

  return Promise.all(
    ctx.pages.map((page) =>
      limit(async (): Promise<CheckResult> => {
        const $ = cheerio.load(page.html);
        const links = new Set<string>();
        $('a[href]').each((_, el) => {
          const href = $(el).attr('href');
          if (!href) return;
          if (/^(mailto:|tel:|javascript:|#)/i.test(href)) return;
          try {
            links.add(new URL(href, page.url).toString());
          } catch {
            /* skip malformed */
          }
        });

        if (links.size === 0) {
          return {
            ...base,
            url: page.url,
            severity: 'pass',
            summary: 'No outbound links to check.',
          };
        }

        const broken: string[] = [];
        await Promise.all(
          [...links].map(async (link) => {
            const status = await getStatus(link);
            if (status === 0 || status >= 400) {
              broken.push(`${link} (${status || 'unreachable'})`);
            }
          })
        );

        if (broken.length === 0) {
          return {
            ...base,
            url: page.url,
            severity: 'pass',
            summary: `All ${links.size} link(s) resolve.`,
          };
        }
        return {
          ...base,
          url: page.url,
          severity: 'fail',
          summary: `${broken.length} of ${links.size} link(s) are broken.`,
          evidence: broken.slice(0, 10).join('\n'),
        };
      })
    )
  );
}
