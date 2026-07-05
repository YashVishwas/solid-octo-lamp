import { fetchText } from '../fetcher.js';
import type { CheckContext, CheckResult } from '../types.js';

export async function checkLlmsTxt(ctx: CheckContext): Promise<CheckResult> {
  const url = `${ctx.origin}/llms.txt`;
  const res = await fetchText(url);
  const base = { id: 'llms-txt', title: 'LLMs.txt', scope: 'site' as const };

  if (!res.ok || res.status === 404) {
    return {
      ...base,
      severity: 'fail',
      summary: 'No /llms.txt found — AI assistants have no curated map of your site.',
      evidence: `GET ${url} → ${res.status || res.error || '404'}`,
    };
  }

  // Reject HTML soft-404s served with a 200.
  if (/<html|<!doctype html/i.test(res.body.slice(0, 300))) {
    return {
      ...base,
      severity: 'fail',
      summary: '/llms.txt returned an HTML page (likely a soft 404), not a Markdown file.',
      evidence: `GET ${url} → 200 but content-type ${res.contentType || 'unknown'}`,
    };
  }

  const text = res.body.trim();
  const hasH1 = /^#\s+.+/m.test(text);
  const hasLinks = /\[[^\]]+\]\([^)]+\)/.test(text);
  const longEnough = text.length > 60;

  if (hasH1 && hasLinks && longEnough) {
    return {
      ...base,
      severity: 'pass',
      summary: 'Valid /llms.txt present with an H1 title and linked resources.',
      evidence: text.slice(0, 200),
    };
  }

  const missing: string[] = [];
  if (!hasH1) missing.push('an H1 (`# Title`)');
  if (!hasLinks) missing.push('Markdown links to resources');
  if (!longEnough) missing.push('meaningful content');
  return {
    ...base,
    severity: 'warn',
    summary: `/llms.txt exists but is thin — missing ${missing.join(', ')}.`,
    evidence: text.slice(0, 200),
  };
}
