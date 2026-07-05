import type { CheckContext, CheckResult } from '../types.js';
import { checkLlmsTxt } from './llmsTxt.js';
import { checkRobotsTxt } from './robotsTxt.js';
import { checkSitemap } from './sitemap.js';
import { checkSsl } from './ssl.js';
import { checkMetaTitle } from './metaTitle.js';
import { checkMetaDescription } from './metaDescription.js';
import { checkCanonical } from './canonical.js';
import { checkJsonLd } from './jsonLd.js';
import { checkImages } from './images.js';
import { checkBrokenLinks } from './brokenLinks.js';
import { checkPageSpeed } from './pageSpeed.js';

export interface RunChecksOptions {
  lighthouse: boolean;
  lhSample: number;
}

/** Run all 10 checks and return a flat list of results. */
export async function runAllChecks(
  ctx: CheckContext,
  opts: RunChecksOptions
): Promise<CheckResult[]> {
  // Site-level checks run once against the origin, in parallel.
  const siteChecks = Promise.all([
    checkLlmsTxt(ctx),
    checkRobotsTxt(ctx),
    checkSitemap(ctx),
    checkSsl(ctx),
  ]);

  // Sync per-page checks (pure HTML parsing).
  const metaTitle = checkMetaTitle(ctx);
  const metaDescription = checkMetaDescription(ctx);
  const canonical = checkCanonical(ctx);
  const jsonLd = checkJsonLd(ctx);

  // Async per-page checks (network).
  const asyncPage = Promise.all([checkImages(ctx), checkBrokenLinks(ctx)]);

  const pageSpeed = opts.lighthouse
    ? checkPageSpeed(ctx, { sample: opts.lhSample })
    : Promise.resolve<CheckResult[]>([
        {
          id: 'page-speed',
          title: 'Page Speed',
          scope: 'page',
          severity: 'skipped',
          summary: 'Page speed skipped (--no-lighthouse).',
        },
      ]);

  const [site, [images, brokenLinks], speed] = await Promise.all([
    siteChecks,
    asyncPage,
    pageSpeed,
  ]);

  return [
    ...site,
    ...metaTitle,
    ...metaDescription,
    ...canonical,
    ...jsonLd,
    ...images,
    ...brokenLinks,
    ...speed,
  ];
}
