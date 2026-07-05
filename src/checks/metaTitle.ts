import * as cheerio from 'cheerio';
import type { CheckContext, CheckResult } from '../types.js';

const MIN = 30;
const MAX = 60;

export function checkMetaTitle(ctx: CheckContext): CheckResult[] {
  const base = { id: 'meta-title', title: 'Meta Title', scope: 'page' as const };
  const titles = new Map<string, string[]>(); // title text -> urls

  const perPage = ctx.pages.map((page) => {
    const $ = cheerio.load(page.html);
    const title = $('title').first().text().trim();
    if (title) {
      const list = titles.get(title) ?? [];
      list.push(page.url);
      titles.set(title, list);
    }
    return { page, title };
  });

  return perPage.map(({ page, title }): CheckResult => {
    if (!title) {
      return {
        ...base,
        url: page.url,
        severity: 'fail',
        summary: 'Missing <title> tag.',
      };
    }
    const len = title.length;
    const dupes = titles.get(title) ?? [];
    if (dupes.length > 1) {
      return {
        ...base,
        url: page.url,
        severity: 'warn',
        summary: `Duplicate title shared with ${dupes.length - 1} other page(s).`,
        evidence: `"${title}"`,
      };
    }
    if (len < MIN || len > MAX) {
      return {
        ...base,
        url: page.url,
        severity: 'warn',
        summary: `Title length ${len} chars is outside the ${MIN}–${MAX} range.`,
        evidence: `"${title}"`,
      };
    }
    return {
      ...base,
      url: page.url,
      severity: 'pass',
      summary: `Unique title, ${len} chars.`,
      evidence: `"${title}"`,
    };
  });
}
