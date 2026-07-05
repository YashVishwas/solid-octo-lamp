import chalk from 'chalk';
import { writeFileSync } from 'node:fs';
import type { AuditReport, CheckResult, Severity } from './types.js';

const ICON: Record<Severity, string> = {
  pass: '✓',
  warn: '⚠',
  fail: '✗',
  skipped: '–',
};

function color(sev: Severity, s: string): string {
  switch (sev) {
    case 'pass':
      return chalk.green(s);
    case 'warn':
      return chalk.yellow(s);
    case 'fail':
      return chalk.red(s);
    default:
      return chalk.gray(s);
  }
}

function tally(results: CheckResult[]): Record<Severity, number> {
  const t: Record<Severity, number> = { pass: 0, warn: 0, fail: 0, skipped: 0 };
  for (const r of results) t[r.severity]++;
  return t;
}

/** Print the report to the terminal. */
export function printReport(report: AuditReport): void {
  const t = tally(report.results);
  const scored = t.pass + t.warn + t.fail;
  const score = scored > 0 ? Math.round((t.pass / scored) * 100) : 0;

  console.log('');
  console.log(chalk.bold(`  SEO/AEO Audit — ${report.target}`));
  console.log(chalk.gray(`  ${report.pages.length} page(s) crawled`));
  console.log(
    `  Health: ${chalk.bold(`${score}%`)}  ` +
      `${chalk.green(`${t.pass} pass`)}  ` +
      `${chalk.yellow(`${t.warn} warn`)}  ` +
      `${chalk.red(`${t.fail} fail`)}  ` +
      `${chalk.gray(`${t.skipped} skipped`)}`
  );

  const site = report.results.filter((r) => r.scope === 'site');
  const page = report.results.filter((r) => r.scope === 'page');

  console.log(chalk.bold('\n  Site-level checks'));
  for (const r of site) printLine(r, false);

  // Group page checks by URL.
  console.log(chalk.bold('\n  Page-level checks'));
  const byUrl = new Map<string, CheckResult[]>();
  for (const r of page) {
    const key = r.url ?? '(all)';
    const list = byUrl.get(key) ?? [];
    list.push(r);
    byUrl.set(key, list);
  }
  for (const [url, list] of byUrl) {
    console.log(chalk.underline(`\n  ${url}`));
    for (const r of list) printLine(r, true);
  }

  if (report.fixes && report.fixes.length > 0) {
    console.log(chalk.bold('\n  ── Fix prompts ──────────────────────────────'));
    report.fixes.forEach((f, i) => {
      console.log(
        `\n  ${chalk.bold(`${i + 1}. ${f.title}`)} ${color(f.severity, `[${f.severity}]`)}` +
          (f.url ? chalk.gray(`  ${f.url}`) : '')
      );
      console.log(chalk.gray(`  Why: ${f.why}`));
      console.log(chalk.cyan('  Prompt:'));
      console.log(indent(f.prompt, '    '));
    });
  }
  console.log('');
}

function printLine(r: CheckResult, indented: boolean): void {
  const pad = indented ? '    ' : '  ';
  console.log(`${pad}${color(r.severity, ICON[r.severity])} ${chalk.bold(r.title)} — ${r.summary}`);
  if (r.evidence && (r.severity === 'fail' || r.severity === 'warn')) {
    console.log(chalk.gray(`${pad}    ${r.evidence.replace(/\n/g, `\n${pad}    `)}`));
  }
}

function indent(s: string, pad: string): string {
  return s
    .split('\n')
    .map((l) => pad + l)
    .join('\n');
}

export function writeJson(report: AuditReport, path: string): void {
  writeFileSync(path, JSON.stringify(report, null, 2));
}

export function writeMarkdown(report: AuditReport, path: string): void {
  const t = tally(report.results);
  const scored = t.pass + t.warn + t.fail;
  const score = scored > 0 ? Math.round((t.pass / scored) * 100) : 0;
  const lines: string[] = [];
  lines.push(`# SEO/AEO Audit — ${report.target}`);
  lines.push('');
  lines.push(`- **Health:** ${score}%`);
  lines.push(`- **Pages crawled:** ${report.pages.length}`);
  lines.push(`- **Results:** ${t.pass} pass · ${t.warn} warn · ${t.fail} fail · ${t.skipped} skipped`);
  lines.push('');
  lines.push('## Checks');
  lines.push('| Check | Scope | URL | Result | Details |');
  lines.push('|---|---|---|---|---|');
  for (const r of report.results) {
    lines.push(
      `| ${r.title} | ${r.scope} | ${r.url ?? '—'} | ${ICON[r.severity]} ${r.severity} | ${r.summary.replace(/\|/g, '\\|')} |`
    );
  }
  if (report.fixes && report.fixes.length > 0) {
    lines.push('');
    lines.push('## Fix prompts');
    report.fixes.forEach((f, i) => {
      lines.push(`\n### ${i + 1}. ${f.title} (${f.severity})`);
      if (f.url) lines.push(`**Page:** ${f.url}`);
      lines.push(`\n**Why it matters:** ${f.why}`);
      lines.push('\n**Copy-paste prompt:**');
      lines.push('\n```');
      lines.push(f.prompt);
      lines.push('```');
    });
  }
  writeFileSync(path, lines.join('\n') + '\n');
}
