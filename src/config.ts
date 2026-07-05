import { homedir } from 'node:os';
import { join } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

const CONFIG_DIR = join(homedir(), '.seo-audit');
const CONFIG_PATH = join(CONFIG_DIR, 'config.json');

export interface Config {
  anthropicApiKey?: string;
  model?: string;
}

export const DEFAULT_MODEL = 'claude-haiku-4-5-20251001';

export function loadConfig(): Config {
  if (!existsSync(CONFIG_PATH)) return {};
  try {
    return JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) as Config;
  } catch {
    return {};
  }
}

export function saveConfig(config: Config): void {
  if (!existsSync(CONFIG_DIR)) mkdirSync(CONFIG_DIR, { recursive: true });
  writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), { mode: 0o600 });
}

/** Env var takes precedence over the stored config. */
export function resolveApiKey(config: Config = loadConfig()): string | undefined {
  return process.env.ANTHROPIC_API_KEY || config.anthropicApiKey;
}

export function resolveModel(config: Config = loadConfig()): string {
  return config.model || DEFAULT_MODEL;
}

export function maskKey(key: string): string {
  if (key.length <= 12) return '****';
  return `${key.slice(0, 7)}...${key.slice(-4)}`;
}

export { CONFIG_PATH };
