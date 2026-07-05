import * as cheerio from 'cheerio';
import type { CheckContext, CheckResult } from '../types.js';

const MIN = 70;
const MAX = 160;

export function checkMetaDescription(ctx: CheckContext): CheckResult[] {
  const base = {
    id: 'meta-description',
    title: 'Meta Description',
    scope: 'page' as const,
  };
  const descs = new Map<string, string[]>();

  const perPage = ctx.pages.map((page) => {
    const $ = cheerio.load(page.html);
    const desc = ($('meta[name="description"]').attr('content') ?? '').trim();
    if (desc) {
      const list = descs.get(desc) ?? [];
      list.push(page.url);
      descs.set(desc, list);
    }
    return { page, desc };
  });

  return perPage.map(({ page, desc }): CheckResult => {
    if (!desc) {
      return {
        ...base,
        url: page.url,
        severity: 'fail',
        summary: 'Missing meta description.',
      };
    }
    const len = desc.length;
    const dupes = descs.get(desc) ?? [];
    if (dupes.length > 1) {
      return {
        ...base,
        url: page.url,
        severity: 'warn',
        summary: `Duplicate description shared with ${dupes.length - 1} other page(s).`,
        evidence: `"${desc.slice(0, 120)}"`,
      };
    }
    if (len < MIN || len > MAX) {
      return {
        ...base,
        url: page.url,
        severity: 'warn',
        summary: `Description length ${len} chars is outside the ${MIN}–${MAX} range.`,
        evidence: `"${desc.slice(0, 160)}"`,
      };
    }
    return {
      ...base,
      url: page.url,
      severity: 'pass',
      summary: `Unique description, ${len} chars.`,
      evidence: `"${desc.slice(0, 160)}"`,
    };
  });
}
