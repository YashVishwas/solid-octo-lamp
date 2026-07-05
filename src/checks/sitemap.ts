import { XMLParser } from 'fast-xml-parser';
import { fetchText } from '../fetcher.js';
import { fetchRobots } from './robotsTxt.js';
import type { CheckContext, CheckResult } from '../types.js';

export async function checkSitemap(ctx: CheckContext): Promise<CheckResult> {
  const base = { id: 'sitemap', title: 'Sitemap', scope: 'site' as const };

  // Candidate locations: robots.txt Sitemap: lines first, then the default.
  const robots = await fetchRobots(ctx.origin);
  const candidates = [...new Set([...robots.sitemaps, `${ctx.origin}/sitemap.xml`])];

  const parser = new XMLParser({ ignoreAttributes: false });

  for (const url of candidates) {
    const res = await fetchText(url);
    if (!res.ok) continue;
    if (/<html|<!doctype html/i.test(res.body.slice(0, 300))) continue;

    try {
      const doc = parser.parse(res.body);
      if (doc.urlset) {
        const urls = doc.urlset.url;
        const count = Array.isArray(urls) ? urls.length : urls ? 1 : 0;
        if (count === 0) {
          return {
            ...base,
            severity: 'warn',
            summary: 'Sitemap found but contains no <url> entries.',
            evidence: `${url} → empty urlset`,
          };
        }
        return {
          ...base,
          severity: 'pass',
          summary: `Valid sitemap with ${count} URL(s).`,
          evidence: `${url} → ${count} urls`,
        };
      }
      if (doc.sitemapindex) {
        const maps = doc.sitemapindex.sitemap;
        const count = Array.isArray(maps) ? maps.length : maps ? 1 : 0;
        return {
          ...base,
          severity: 'pass',
          summary: `Valid sitemap index referencing ${count} sitemap(s).`,
          evidence: `${url} → sitemapindex with ${count} children`,
        };
      }
      // Parsed as XML but neither root element present.
      return {
        ...base,
        severity: 'warn',
        summary: 'A sitemap URL responded but the XML is not a urlset/sitemapindex.',
        evidence: `${url} → unexpected root element`,
      };
    } catch (err) {
      return {
        ...base,
        severity: 'warn',
        summary: 'Sitemap found but the XML failed to parse.',
        evidence: `${url} → ${err instanceof Error ? err.message : 'parse error'}`,
      };
    }
  }

  return {
    ...base,
    severity: 'fail',
    summary: 'No sitemap.xml found at the default location or in robots.txt.',
    evidence: `Tried: ${candidates.join(', ')}`,
  };
}
