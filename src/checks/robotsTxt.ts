import { fetchText } from '../fetcher.js';
import type { CheckContext, CheckResult } from '../types.js';

export interface RobotsInfo {
  sitemaps: string[];
}

/** Shared parse so the sitemap check can reuse discovered Sitemap: lines. */
export async function fetchRobots(
  origin: string
): Promise<{ ok: boolean; status: number; body: string; sitemaps: string[] }> {
  const res = await fetchText(`${origin}/robots.txt`);
  const sitemaps: string[] = [];
  if (res.ok && !/<html/i.test(res.body.slice(0, 200))) {
    for (const line of res.body.split(/\r?\n/)) {
      const m = line.match(/^\s*sitemap:\s*(\S+)/i);
      if (m) sitemaps.push(m[1].trim());
    }
  }
  return { ok: res.ok, status: res.status, body: res.body, sitemaps };
}

export async function checkRobotsTxt(ctx: CheckContext): Promise<CheckResult> {
  const url = `${ctx.origin}/robots.txt`;
  const robots = await fetchRobots(ctx.origin);
  const base = { id: 'robots-txt', title: 'Robots.txt', scope: 'site' as const };

  if (!robots.ok || robots.status === 404) {
    return {
      ...base,
      severity: 'fail',
      summary: 'No /robots.txt — crawlers get no directives and no sitemap pointer.',
      evidence: `GET ${url} → ${robots.status || '404'}`,
    };
  }
  if (/<html|<!doctype html/i.test(robots.body.slice(0, 300))) {
    return {
      ...base,
      severity: 'fail',
      summary: '/robots.txt returned HTML, not a plain-text robots file.',
      evidence: `GET ${url} → 200 but body looks like HTML`,
    };
  }

  // Detect a global block: User-agent: * followed by Disallow: /
  const blocksAll = /user-agent:\s*\*/i.test(robots.body) &&
    /^\s*disallow:\s*\/\s*$/im.test(robots.body);

  if (blocksAll) {
    return {
      ...base,
      severity: 'fail',
      summary: 'robots.txt blocks all crawlers (`Disallow: /`) — the site is invisible to search & AI.',
      evidence: robots.body.slice(0, 200),
    };
  }

  if (robots.sitemaps.length === 0) {
    return {
      ...base,
      severity: 'warn',
      summary: 'robots.txt is present but does not reference a Sitemap.',
      evidence: robots.body.slice(0, 200),
    };
  }

  return {
    ...base,
    severity: 'pass',
    summary: `robots.txt is valid and references ${robots.sitemaps.length} sitemap(s).`,
    evidence: `Sitemaps: ${robots.sitemaps.join(', ')}`,
  };
}
