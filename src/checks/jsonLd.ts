import * as cheerio from 'cheerio';
import type { CheckContext, CheckResult } from '../types.js';

export function checkJsonLd(ctx: CheckContext): CheckResult[] {
  const base = { id: 'json-ld', title: 'JSON-LD Schema', scope: 'page' as const };

  return ctx.pages.map((page): CheckResult => {
    const $ = cheerio.load(page.html);
    const scripts = $('script[type="application/ld+json"]');

    if (scripts.length === 0) {
      return {
        ...base,
        url: page.url,
        severity: 'warn',
        summary: 'No JSON-LD structured data — search & AI have no machine-readable context.',
      };
    }

    const types: string[] = [];
    const errors: string[] = [];
    scripts.each((i, el) => {
      const raw = $(el).text().trim();
      if (!raw) {
        errors.push(`block ${i + 1}: empty`);
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        const nodes = Array.isArray(parsed) ? parsed : [parsed];
        for (const node of nodes) {
          if (!node['@context']) errors.push(`block ${i + 1}: missing @context`);
          if (!node['@type']) errors.push(`block ${i + 1}: missing @type`);
          else types.push(String(node['@type']));
        }
      } catch (err) {
        errors.push(
          `block ${i + 1}: invalid JSON (${err instanceof Error ? err.message : 'parse error'})`
        );
      }
    });

    if (errors.length > 0) {
      return {
        ...base,
        url: page.url,
        severity: 'fail',
        summary: `JSON-LD present but has ${errors.length} issue(s).`,
        evidence: errors.join('; '),
      };
    }

    return {
      ...base,
      url: page.url,
      severity: 'pass',
      summary: `Valid JSON-LD (${types.length} node(s): ${[...new Set(types)].join(', ')}).`,
    };
  });
}
