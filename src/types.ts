export type Severity = 'pass' | 'warn' | 'fail' | 'skipped';

export interface CheckResult {
  /** stable id, e.g. "meta-title" */
  id: string;
  /** human title, e.g. "Meta Title" */
  title: string;
  severity: Severity;
  /** one-line human-readable result */
  summary: string;
  /** raw finding: current value, missing tag, list of broken links, etc. */
  evidence?: string;
  scope: 'site' | 'page';
  /** set for page-level checks */
  url?: string;
}

/** A single crawled page with its cached HTML. */
export interface CrawledPage {
  url: string;
  status: number;
  html: string;
  /** depth from the seed URL */
  depth: number;
}

export interface AuditReport {
  target: string;
  origin: string;
  pages: string[];
  results: CheckResult[];
  /** filled in by the recommendation layer */
  fixes?: FixPrompt[];
  startedAt: string;
  finishedAt: string;
}

export interface FixPrompt {
  checkId: string;
  title: string;
  severity: Severity;
  url?: string;
  /** why this matters for SEO / LLM discoverability */
  why: string;
  /** ready-to-paste prompt for an AI coding agent */
  prompt: string;
}

/** Context passed to every check. */
export interface CheckContext {
  /** the seed URL the user provided */
  target: string;
  /** origin, e.g. https://example.com */
  origin: string;
  hostname: string;
  pages: CrawledPage[];
  /** shared fetch helper */
  concurrency: number;
}
