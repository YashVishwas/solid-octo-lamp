import * as chromeLauncher from 'chrome-launcher';
import type { CheckContext, CheckResult } from '../types.js';

// Core Web Vitals lab thresholds (Lighthouse numericValue units).
const LCP_GOOD = 2500; // ms
const LCP_POOR = 4000;
const CLS_GOOD = 0.1;
const CLS_POOR = 0.25;
const TBT_GOOD = 200; // ms (TBT is the lab proxy for INP)
const TBT_POOR = 600;

interface PageSpeedOptions {
  sample: number;
}

export async function checkPageSpeed(
  ctx: CheckContext,
  opts: PageSpeedOptions
): Promise<CheckResult[]> {
  const base = { id: 'page-speed', title: 'Page Speed', scope: 'page' as const };
  const targets = ctx.pages.slice(0, Math.max(1, opts.sample));

  // Lighthouse is an ESM default export loaded lazily so `--no-lighthouse`
  // runs never pay the import cost.
  let lighthouse: typeof import('lighthouse').default;
  try {
    lighthouse = (await import('lighthouse')).default;
  } catch (err) {
    return [
      {
        ...base,
        severity: 'skipped',
        summary: 'Lighthouse module unavailable — page speed skipped.',
        evidence: err instanceof Error ? err.message : String(err),
      },
    ];
  }

  let chrome: chromeLauncher.LaunchedChrome;
  try {
    chrome = await chromeLauncher.launch({
      chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu'],
    });
  } catch (err) {
    return [
      {
        ...base,
        severity: 'skipped',
        summary: 'Could not launch Chrome — install Chrome/Chromium to enable page speed.',
        evidence: err instanceof Error ? err.message : String(err),
      },
    ];
  }

  const results: CheckResult[] = [];
  try {
    for (const page of targets) {
      try {
        const run = await lighthouse(
          page.url,
          { port: chrome.port, output: 'json', logLevel: 'silent' },
          { extends: 'lighthouse:default', settings: { onlyCategories: ['performance'] } }
        );
        const lhr = run?.lhr;
        if (!lhr) {
          results.push({
            ...base,
            url: page.url,
            severity: 'skipped',
            summary: 'Lighthouse returned no result.',
          });
          continue;
        }
        const score = Math.round((lhr.categories.performance?.score ?? 0) * 100);
        const lcp = lhr.audits['largest-contentful-paint']?.numericValue ?? 0;
        const cls = lhr.audits['cumulative-layout-shift']?.numericValue ?? 0;
        const tbt = lhr.audits['total-blocking-time']?.numericValue ?? 0;

        const problems: string[] = [];
        if (lcp > LCP_POOR) problems.push(`LCP ${(lcp / 1000).toFixed(1)}s (poor)`);
        else if (lcp > LCP_GOOD) problems.push(`LCP ${(lcp / 1000).toFixed(1)}s (needs work)`);
        if (cls > CLS_POOR) problems.push(`CLS ${cls.toFixed(2)} (poor)`);
        else if (cls > CLS_GOOD) problems.push(`CLS ${cls.toFixed(2)} (needs work)`);
        if (tbt > TBT_POOR) problems.push(`TBT ${Math.round(tbt)}ms (poor)`);
        else if (tbt > TBT_GOOD) problems.push(`TBT ${Math.round(tbt)}ms (needs work)`);

        const evidence = `score ${score}/100 · LCP ${(lcp / 1000).toFixed(1)}s · CLS ${cls.toFixed(2)} · TBT ${Math.round(tbt)}ms`;
        let severity: CheckResult['severity'] = 'pass';
        if (score < 50 || problems.some((p) => p.includes('poor'))) severity = 'fail';
        else if (score < 90 || problems.length > 0) severity = 'warn';

        results.push({
          ...base,
          url: page.url,
          severity,
          summary:
            severity === 'pass'
              ? `Good Core Web Vitals (perf ${score}/100).`
              : `Perf ${score}/100 — ${problems.join(', ') || 'below target'}.`,
          evidence,
        });
      } catch (err) {
        results.push({
          ...base,
          url: page.url,
          severity: 'skipped',
          summary: 'Lighthouse run failed for this page.',
          evidence: err instanceof Error ? err.message : String(err),
        });
      }
    }
  } finally {
    await chrome.kill();
  }

  return results;
}
