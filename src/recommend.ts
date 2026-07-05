import Anthropic from '@anthropic-ai/sdk';
import type { CheckResult, FixPrompt } from './types.js';

const SYSTEM = `You are a technical SEO and AEO (AI Engine Optimization) expert. You are given a list of failed or warning checks from an automated website audit. For each issue, produce:
1. "why": one or two sentences on why this matters for ranking in Google AND for discoverability by AI assistants (ChatGPT, Claude, Perplexity).
2. "prompt": a self-contained, copy-paste prompt the user can hand to an AI coding agent (like Claude Code or Cursor) to actually implement the fix. Reference the specific evidence (the exact URL, missing tag, current value). Be concrete and actionable — include the tag/markup to add where relevant.

Respond with ONLY a JSON array, no prose, no markdown fences. Each element:
{"checkId": string, "url": string|null, "why": string, "prompt": string}
Preserve the order of the issues given. Output one element per issue.`;

export async function generateFixes(
  apiKey: string,
  model: string,
  issues: CheckResult[]
): Promise<FixPrompt[]> {
  if (issues.length === 0) return [];

  const client = new Anthropic({ apiKey });

  const payload = issues.map((r, i) => ({
    index: i,
    checkId: r.id,
    check: r.title,
    severity: r.severity,
    url: r.url ?? null,
    finding: r.summary,
    evidence: r.evidence ?? null,
  }));

  const msg = await client.messages.create({
    model,
    max_tokens: 4096,
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Here are the audit issues to fix:\n\n${JSON.stringify(payload, null, 2)}`,
      },
    ],
  });

  const text = msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();

  const json = stripFences(text);
  let parsed: Array<{ checkId: string; url: string | null; why: string; prompt: string }>;
  try {
    parsed = JSON.parse(json);
  } catch {
    // Fallback: attach the raw model output to the first issue so nothing is lost.
    return issues.map((r) => ({
      checkId: r.id,
      title: r.title,
      severity: r.severity,
      url: r.url,
      why: 'Could not parse the model response.',
      prompt: text,
    }));
  }

  return parsed.map((p, i) => {
    const src = issues[i];
    return {
      checkId: p.checkId ?? src.id,
      title: src.title,
      severity: src.severity,
      url: p.url ?? src.url,
      why: p.why,
      prompt: p.prompt,
    };
  });
}

function stripFences(s: string): string {
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  return (fenced ? fenced[1] : s).trim();
}
