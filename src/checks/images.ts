import * as cheerio from 'cheerio';
import pLimit from 'p-limit';
import { headOrGet } from '../fetcher.js';
import type { CheckContext, CheckResult } from '../types.js';

const OVERSIZE_BYTES = 200 * 1024; // 200 KB
const NEXT_GEN = /\.(webp|avif)(\?|$)/i;
const RASTER = /\.(png|jpe?g|gif)(\?|$)/i;

export async function checkImages(ctx: CheckContext): Promise<CheckResult[]> {
  const base = { id: 'images', title: 'Image Optimization', scope: 'page' as const };
  const limit = pLimit(ctx.concurrency);

  return Promise.all(
    ctx.pages.map((page) =>
      limit(async (): Promise<CheckResult> => {
        const $ = cheerio.load(page.html);
        const imgs = $('img');
        if (imgs.length === 0) {
          return {
            ...base,
            url: page.url,
            severity: 'pass',
            summary: 'No <img> elements on this page.',
          };
        }

        const issues: string[] = [];
        let missingAlt = 0;
        let missingDims = 0;
        let legacyFormat = 0;
        const srcs: string[] = [];

        imgs.each((_, el) => {
          const alt = $(el).attr('alt');
          if (alt === undefined) missingAlt++;
          if (!$(el).attr('width') || !$(el).attr('height')) missingDims++;
          const src = $(el).attr('src') ?? $(el).attr('data-src');
          if (src) {
            if (RASTER.test(src) && !NEXT_GEN.test(src)) legacyFormat++;
            try {
              srcs.push(new URL(src, page.url).toString());
            } catch {
              /* skip */
            }
          }
        });

        // Sample up to 10 images per page for byte-size checks to bound cost.
        let oversized = 0;
        const sample = srcs.slice(0, 10);
        await Promise.all(
          sample.map(async (src) => {
            const head = await headOrGet(src);
            if (head.contentLength && head.contentLength > OVERSIZE_BYTES) {
              oversized++;
            }
          })
        );

        if (missingAlt) issues.push(`${missingAlt} missing alt text`);
        if (legacyFormat) issues.push(`${legacyFormat} not next-gen (webp/avif)`);
        if (oversized) issues.push(`${oversized} over 200 KB`);
        if (missingDims) issues.push(`${missingDims} missing width/height`);

        if (issues.length === 0) {
          return {
            ...base,
            url: page.url,
            severity: 'pass',
            summary: `All ${imgs.length} image(s) look optimized.`,
          };
        }

        // Missing alt is the most SEO/a11y-critical → fail; the rest are warns.
        const severity = missingAlt > 0 ? 'fail' : 'warn';
        return {
          ...base,
          url: page.url,
          severity,
          summary: `${imgs.length} image(s): ${issues.join(', ')}.`,
          evidence: issues.join('; '),
        };
      })
    )
  );
}
