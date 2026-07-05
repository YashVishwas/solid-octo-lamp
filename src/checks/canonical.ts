import * as cheerio from 'cheerio';
import type { CheckContext, CheckResult } from '../types.js';

export function checkCanonical(ctx: CheckContext): CheckResult[] {
  const base = { id: 'canonical', title: 'Canonical URL', scope: 'page' as const };

  return ctx.pages.map((page): CheckResult => {
    const $ = cheerio.load(page.html);
    const links = $('link[rel="canonical"]');

    if (links.length === 0) {
      return {
        ...base,
        url: page.url,
        severity: 'warn',
        summary: 'No canonical URL declared.',
      };
    }
    if (links.length > 1) {
      return {
        ...base,
        url: page.url,
        severity: 'fail',
        summary: `${links.length} canonical tags found — search engines will ignore conflicting signals.`,
      };
    }

    const href = ($(links[0]).attr('href') ?? '').trim();
    if (!href) {
      return {
        ...base,
        url: page.url,
        severity: 'fail',
        summary: 'Canonical tag has an empty href.',
      };
    }

    let abs: string;
    try {
      abs = new URL(href, page.url).toString();
    } catch {
      return {
        ...base,
        url: page.url,
        severity: 'fail',
        summary: 'Canonical href is not a valid URL.',
        evidence: href,
      };
    }

    const sameOrigin = new URL(abs).origin === ctx.origin;
    if (!sameOrigin) {
      return {
        ...base,
        url: page.url,
        severity: 'warn',
        summary: 'Canonical points to a different origin.',
        evidence: abs,
      };
    }

    return {
      ...base,
      url: page.url,
      severity: 'pass',
      summary: 'Single, valid, same-origin canonical URL.',
      evidence: abs,
    };
  });
}
