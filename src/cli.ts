#!/usr/bin/env node
import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { crawl } from './crawler.js';
import { runAllChecks } from './checks/index.js';
import { generateFixes } from './recommend.js';
import { printReport, writeJson, writeMarkdown } from './report.js';
import {
  loadConfig,
  saveConfig,
  resolveApiKey,
  resolveModel,
  maskKey,
  CONFIG_PATH,
} from './config.js';
import type { AuditReport, CheckContext, CheckResult } from './types.js';

const program = new Command();

program
  .name('seo-audit')
  .description('Technical SEO + AEO (AI discoverability) audit with AI-generated fix prompts')
  .version('0.1.0');

// ---- config ----------------------------------------------------------------
const config = program.command('config').description('Manage stored settings');

config
  .command('set-key')
  .description('Store your Anthropic API key (used for fix-prompt generation)')
  .argument('[key]', 'API key; if omitted you will be prompted')
  .action(async (key?: string) => {
    const value = key ?? (await promptHidden('Anthropic API key: '));
    if (!value) {
      console.error(chalk.red('No key provided.'));
      process.exit(1);
    }
    const cfg = loadConfig();
    cfg.anthropicApiKey = value.trim();
    saveConfig(cfg);
    console.log(chalk.green(`Saved to ${CONFIG_PATH} (${maskKey(cfg.anthropicApiKey)})`));
  });

config
  .command('show')
  .description('Show current config (key masked)')
  .action(() => {
    const cfg = loadConfig();
    const key = resolveApiKey(cfg);
    console.log(`Config file: ${CONFIG_PATH}`);
    console.log(`Anthropic key: ${key ? maskKey(key) : chalk.gray('(not set)')}`);
    console.log(
      `  source: ${process.env.ANTHROPIC_API_KEY ? 'ANTHROPIC_API_KEY env' : cfg.anthropicApiKey ? 'config file' : 'none'}`
    );
    console.log(`Model: ${resolveModel(cfg)}`);
  });

// ---- run --------------------------------------------------------------------
program
  .command('run')
  .description('Crawl a site, run all checks, and generate fix prompts')
  .argument('<url>', 'URL to audit, e.g. https://example.com')
  .option('--max-pages <n>', 'max pages to crawl', '25')
  .option('--depth <n>', 'max crawl depth', '3')
  .option('--concurrency <n>', 'parallel requests', '5')
  .option('--no-lighthouse', 'skip the Lighthouse page-speed check')
  .option('--lh-sample <n>', 'pages to run Lighthouse on', '3')
  .option('--no-recommend', 'skip the AI fix-prompt layer')
  .option('--json <path>', 'write full report as JSON')
  .option('--md <path>', 'write full report as Markdown')
  .action(async (url: string, opts) => {
    let target: URL;
    try {
      target = new URL(url.includes('://') ? url : `https://${url}`);
    } catch {
      console.error(chalk.red(`Invalid URL: ${url}`));
      process.exit(1);
    }

    const startedAt = new Date().toISOString();
    const maxPages = Number(opts.maxPages);
    const concurrency = Number(opts.concurrency);

    // 1. Crawl
    const spinner = ora(`Crawling ${target.href}`).start();
    const pages = await crawl(target.href, {
      maxPages,
      depth: Number(opts.depth),
      concurrency,
      onPage: (u, n) => (spinner.text = `Crawling (${n}/${maxPages}): ${u}`),
    });
    if (pages.length === 0) {
      spinner.fail('Could not fetch any HTML pages from that URL.');
      process.exit(1);
    }
    spinner.succeed(`Crawled ${pages.length} page(s).`);

    // 2. Checks
    const ctx: CheckContext = {
      target: target.href,
      origin: target.origin,
      hostname: target.hostname,
      pages,
      concurrency,
    };
    const checkSpinner = ora('Running checks…').start();
    const results = await runAllChecks(ctx, {
      lighthouse: opts.lighthouse,
      lhSample: Number(opts.lhSample),
    });
    checkSpinner.succeed('Checks complete.');

    const report: AuditReport = {
      target: target.href,
      origin: target.origin,
      pages: pages.map((p) => p.url),
      results,
      startedAt,
      finishedAt: new Date().toISOString(),
    };

    // 3. Recommendations
    if (opts.recommend) {
      const apiKey = resolveApiKey();
      const issues = results.filter(
        (r: CheckResult) => r.severity === 'fail' || r.severity === 'warn'
      );
      if (!apiKey) {
        console.log(
          chalk.yellow(
            '\n  No Anthropic key set — skipping fix prompts. Run `seo-audit config set-key` to enable them.'
          )
        );
      } else if (issues.length === 0) {
        console.log(chalk.green('\n  No issues found — nothing to fix. 🎉'));
      } else {
        const recSpinner = ora(`Generating fix prompts for ${issues.length} issue(s)…`).start();
        try {
          report.fixes = await generateFixes(apiKey, resolveModel(), issues);
          recSpinner.succeed('Fix prompts ready.');
        } catch (err) {
          recSpinner.fail(
            `Fix-prompt generation failed: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    }

    // 4. Output
    printReport(report);
    if (opts.json) {
      writeJson(report, opts.json);
      console.log(chalk.gray(`  JSON written to ${opts.json}`));
    }
    if (opts.md) {
      writeMarkdown(report, opts.md);
      console.log(chalk.gray(`  Markdown written to ${opts.md}`));
    }

    // Non-zero exit if any hard failures, useful for CI.
    if (results.some((r) => r.severity === 'fail')) process.exitCode = 2;
  });

program.parseAsync(process.argv);

// ---- helpers ---------------------------------------------------------------
/** Prompts for input, echoing '*' instead of the typed characters. */
function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    let value = '';

    stdout.write(question);
    stdin.resume();
    stdin.setEncoding('utf8');
    const wasRaw = stdin.isTTY ? stdin.isRaw : false;
    if (stdin.isTTY) stdin.setRawMode(true);

    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\n' || char === '\r') {
          cleanup();
          stdout.write('\n');
          resolve(value);
          return;
        } else if (char === '') {
          // Ctrl-C
          cleanup();
          stdout.write('\n');
          process.exit(130);
        } else if (char === '' || char === '\b') {
          // Backspace
          if (value.length > 0) {
            value = value.slice(0, -1);
            stdout.write('\b \b');
          }
        } else {
          value += char;
          stdout.write('*');
        }
      }
    };

    const cleanup = () => {
      stdin.removeListener('data', onData);
      if (stdin.isTTY) stdin.setRawMode(wasRaw);
      stdin.pause();
    };

    stdin.on('data', onData);
  });
}
