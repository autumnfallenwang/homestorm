// Model lines (ADR 0023): one family's tier, such as Claude Opus or GPT Sol, whose versions come and go. A quick start
// names lines, not model IDs, so the newest version llmgw lists is used without a code change. llmgw gives no release
// dates (`created` is 0), so "newest" comes from the version in the ID.

import type { Source } from "./domain.js";

export const MODEL_LINES = {
  "claude-fable": { name: "Claude Fable", source: "anthropic" },
  "claude-opus": { name: "Claude Opus", source: "anthropic" },
  "claude-sonnet": { name: "Claude Sonnet", source: "anthropic" },
  "claude-haiku": { name: "Claude Haiku", source: "anthropic" },
  "gpt-astra": { name: "GPT Astra", source: "openai-codex" },
  "gpt-sol": { name: "GPT Sol", source: "openai-codex" },
  "gpt-terra": { name: "GPT Terra", source: "openai-codex" },
  "gpt-luna": { name: "GPT Luna", source: "openai-codex" },
  "gemini-carbon": { name: "Gemini Carbon", source: "google" },
  "gemini-neon": { name: "Gemini Neon", source: "google" },
  "gemini-hydrogen": { name: "Gemini Hydrogen", source: "google" },
  "gemini-flash": { name: "Gemini Flash", source: "google" },
  "gemini-flash-lite": { name: "Gemini Flash Lite", source: "google" },
  "deepseek-pro": { name: "DeepSeek Pro", source: "deepseek" },
  "deepseek-flash": { name: "DeepSeek Flash", source: "deepseek" },
} as const satisfies Record<string, { name: string; source: Source }>;
export type ModelLine = keyof typeof MODEL_LINES;

// Only an ID of exactly these shapes counts as a version of a line. A dated snapshot (claude-haiku-4-5-20251001), a
// variant with more words (a "-mini" or "-preview") and every local model are left out, so none of them is ever taken
// for the newest version.
const CLAUDE = /^claude-(fable|opus|sonnet|haiku)-(\d{1,2})(?:-(\d{1,2}))?$/;
const GPT = /^gpt-(\d{1,2})(?:\.(\d{1,2}))?-(astra|sol|terra|luna)$/;
const GEMINI = /^gemini-(\d{1,2})(?:\.(\d{1,2}))?-(carbon|neon|hydrogen|flash|flash-lite)$/;
// deepseek-flash has no version: it counts as older than any versioned Flash.
const DEEPSEEK = /^deepseek-(?:v(\d{1,2})(?:\.(\d{1,2}))?-)?(pro|flash)$/;

/** The line and version of a model ID (`claude-opus-5-5` → claude-opus, [5, 5]), or null if it isn't one. */
export function modelLineOf(id: string): { line: ModelLine; version: number[] } | null {
  let m = CLAUDE.exec(id);
  if (m) return { line: `claude-${m[1]}` as ModelLine, version: numbers(m[2], m[3]) };
  m = GPT.exec(id);
  if (m) return { line: `gpt-${m[3]}` as ModelLine, version: numbers(m[1], m[2]) };
  m = GEMINI.exec(id);
  if (m) return { line: `gemini-${m[3]}` as ModelLine, version: numbers(m[1], m[2]) };
  m = DEEPSEEK.exec(id);
  if (m) return { line: `deepseek-${m[3]}` as ModelLine, version: numbers(m[1], m[2]) };
  return null;
}

function numbers(...parts: (string | undefined)[]): number[] {
  return parts.filter((p) => p !== undefined).map(Number);
}

/** Newer first: 5.2 before 5.1 before 5, and 5 before 4.8. A missing part counts as 0. */
function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (b[i] ?? 0) - (a[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** The IDs among `ids` that belong to `line`, newest version first. */
export function lineModels(line: ModelLine, ids: Iterable<string>): string[] {
  const found: { id: string; version: number[] }[] = [];
  for (const id of new Set(ids)) {
    const parsed = modelLineOf(id);
    if (parsed?.line === line) found.push({ id, version: parsed.version });
  }
  return found
    .sort((a, b) => compareVersions(a.version, b.version) || b.id.localeCompare(a.id))
    .map((f) => f.id);
}
