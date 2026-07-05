# seo-audit

A CLI that audits a website for **technical SEO** and **AEO** (AI Engine Optimization — the signals that let ChatGPT, Claude, and Perplexity discover and cite your site). It crawls a site (bounded), runs 10 checks locally, then uses the Anthropic API to turn every failure into a **copy-paste prompt** you can hand to an AI coding agent to fix it.

## The 10 checks

**Site-level** (checked once, against the domain root):
- **LLMs.txt** — presence and quality of `/llms.txt`
- **Robots.txt** — presence, validity, and whether it references a sitemap
- **Sitemap** — `sitemap.xml` presence and well-formed structure
- **SSL Certificate** — HTTPS validity, expiry, HTTP→HTTPS redirect

**Per-page** (checked on every crawled page):
- **Meta Title** — length and uniqueness
- **Meta Description** — length and uniqueness
- **Canonical URL** — presence, validity, correctness
- **JSON-LD Schema** — structured data validity
- **Broken Links** — dead internal/external links
- **Image Optimization** — alt text, file size, format, missing dimensions
- **Page Speed** — Core Web Vitals via local Lighthouse (LCP, CLS, TBT)

Each result is `pass` / `warn` / `fail` / `skipped`, with the concrete evidence (the actual tag, the broken URL, the CWV numbers). Failures and warnings are then sent to Claude, which returns *why it matters* for Google and AI-assistant discovery, plus a ready-to-paste prompt to fix it.

## Requirements

- Node.js 18+
- A local Chrome or Chromium install (only needed for the Page Speed check — everything else works without it)
- An [Anthropic API key](https://console.anthropic.com/) (only needed for fix prompts — the check report works without it)

## Setup

```bash
git clone <this-repo>
cd seo-audit
npm install
npm run build
npm link          # optional: makes the `seo-audit` command available globally
```

Without `npm link`, run it as `node dist/cli.js <command>` instead of `seo-audit <command>`.

## Usage

### 1. Store your Anthropic API key (one-time)

```bash
seo-audit config set-key
```

You'll be prompted for the key with input masked as `*`. You can also pass it directly:

```bash
seo-audit config set-key sk-ant-...
```

Or skip storing it entirely and set `ANTHROPIC_API_KEY` in your shell — the environment variable always takes precedence over the stored config.

Check what's currently configured:

```bash
seo-audit config show
```

### 2. Run an audit

```bash
seo-audit run https://example.com
```

This crawls the site, runs all 10 checks, and (if a key is set) prints a copy-paste fix prompt for every issue found. The scheme (`https://`) is optional — `seo-audit run example.com` works too.

### Useful flag combinations

Fast check-only pass, no crawling deep, no AI cost, no Lighthouse:
```bash
seo-audit run example.com --no-lighthouse --no-recommend --max-pages 5
```

Full audit with a deeper crawl and a saved report:
```bash
seo-audit run example.com --max-pages 50 --depth 4 --json report.json --md report.md
```

Run Lighthouse only on the homepage instead of the default 3-page sample:
```bash
seo-audit run example.com --lh-sample 1
```

### All `run` flags

| Flag | Default | Description |
|---|---|---|
| `--max-pages <n>` | 25 | Max pages to crawl (same-origin only) |
| `--depth <n>` | 3 | Max link-following depth from the seed URL |
| `--concurrency <n>` | 5 | Parallel requests during crawl/checks |
| `--no-lighthouse` | | Skip the Page Speed check entirely (faster, no Chrome needed) |
| `--lh-sample <n>` | 3 | How many crawled pages to run Lighthouse on |
| `--no-recommend` | | Skip the AI fix-prompt layer (checks only, no API calls) |
| `--json <path>` | | Write the full report (including fix prompts) as JSON |
| `--md <path>` | | Write the full report (including fix prompts) as Markdown |

### Exit codes

`seo-audit run` exits `2` if any check `fail`ed, and `0` otherwise — safe to wire into CI as a quality gate.

## Example output

```
  SEO/AEO Audit — https://example.com/
  10 page(s) crawled
  Health: 62%  41 pass  19 warn  6 fail  0 skipped

  Site-level checks
  ✗ LLMs.txt — /llms.txt returned an HTML page (likely a soft 404), not a Markdown file.
  ✓ Sitemap — Valid sitemap with 50 URL(s).
  ✓ SSL Certificate — Valid HTTPS certificate (52 days left, issuer Google Trust Services).
  ...

  ── Fix prompts ──────────────────────────────
  1. LLMs.txt [fail]
  Why: ChatGPT and Claude use llms.txt as a curated map of your most authoritative
  pages; without it they fall back to noisier full-page scraping, hurting citation quality.
  Prompt:
    Create a /llms.txt file at the project root...
```

## Graceful degradation

- **No Anthropic key** → the full check report still prints; only the fix prompts are skipped, with a hint to run `seo-audit config set-key`.
- **No Chrome installed** → the Page Speed check reports `skipped`; every other check still runs normally.
- **Fix-prompt generation fails** (network/API error) → the check report still prints in full; the error is surfaced without failing the whole run.

## Project layout

```
src/
├── cli.ts              # commander entrypoint: run / config
├── config.ts           # ~/.seo-audit/config.json read/write
├── crawler.ts           # bounded same-origin BFS crawl
├── fetcher.ts           # HTTP fetch helpers (timeout, UA, redirects)
├── report.ts            # terminal + JSON/Markdown output
├── recommend.ts          # Anthropic call → fix prompts
├── types.ts
└── checks/               # one file per check, see list above
```
