// The quick-start trial (ADR 0023): runs each quick start's scenario (scenarios.ts) the way its steps say, against the
// real llmgw and mcpgw, in a throwaway database, and writes a report: time, length, tool use and cost per turn, and
// whether each quick start did its job. Run it when models or plans change, then tune presets.ts from what it shows.
//
//   pnpm --filter @homestorm/api trial:presets                  every quick start
//   pnpm --filter @homestorm/api trial:presets saver numbers    only these
//
// ⚠️ It spends real allowance: about 40 turns for all eight (2026-12-17: about $0.75 at list price, $0.08 of it real DeepSeek spend). The meetings
// stay in `homestorm_trial` (TRIAL_DATABASE_URL) for a look afterwards; the report goes to private/trials/.

import { mkdirSync, writeFileSync } from "node:fs";
import type { PortalPerson } from "@homeportal/client";
import {
  findPreset,
  type Limits,
  lineModels,
  type MeetingState,
  type Message,
  type ModelLine,
  PRESET_IDS,
  prettyModelName,
  spendUsd,
} from "@homestorm/shared";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { createApp } from "../app.js";
import { config } from "../config.js";
import * as schema from "../db/schema.js";
import { Engine } from "../engine/engine.js";
import { EventHub } from "../engine/hub.js";
import { meetingRoutes } from "../routes/meetings.js";
import { createLlmgwClient } from "../services/llmgw.js";
import { createMcpgwClient } from "../services/mcpgw.js";
import { createStore } from "../services/store.js";
import { type Check, commonChecks, SCENARIOS, type Scenario, words } from "./scenarios.js";

const DB_URL =
  process.env.TRIAL_DATABASE_URL ??
  "postgresql://homestorm:homestorm@localhost:5433/homestorm_trial";
const MCPGW_URL = config.mcpgwUrl ?? "http://mcpgw.mcpgw.svc.cluster.local";
const OUT_DIR = new URL("../../../../private/trials/", import.meta.url);
const TRIAL_PERSON: PortalPerson = {
  id: "00000000-0000-4000-8000-0000000071a1",
  name: "Trial",
  email: "trial@example.test",
  role: null,
};

// ── The database: its own, created and migrated here ─────────────────────────

const dbName = new URL(DB_URL).pathname.slice(1);
if (!/^[a-z0-9_]+_trial$/.test(dbName))
  throw new Error(`Refusing to use "${dbName}": trial databases end in _trial`);
const admin = postgres(DB_URL.replace(/\/[^/]+$/, "/postgres"), { max: 1, onnotice: () => {} });
const [exists] = await admin`SELECT 1 FROM pg_database WHERE datname = ${dbName}`;
if (!exists) await admin.unsafe(`CREATE DATABASE ${dbName}`);
await admin.end();
const client = postgres(DB_URL, { onnotice: () => {} });
const db = drizzle(client, { schema, casing: "snake_case" });
await migrate(db, { migrationsFolder: new URL("../../drizzle", import.meta.url).pathname });

const store = createStore(db);
const hub = new EventHub();
const llm = createLlmgwClient(config.llmgwUrl);
const tools = createMcpgwClient(MCPGW_URL);
const engine = new Engine({ store, llm, hub, tools, viewTokenBudget: config.viewTokenBudget });
const app = createApp({
  check: async (c, next) => {
    c.set("person", TRIAL_PERSON);
    await next();
  },
  mount: (a) => a.route("/api", meetingRoutes({ engine, store, llm, hub, tools })),
});

// ── Running one scenario ─────────────────────────────────────────────────────

interface Result {
  scenario: Scenario;
  meetingId: string | null;
  unseated: string[];
  state: MeetingState | null;
  checks: Check[];
  error: string | null;
  seconds: number;
}

const t0 = Date.now();
const elapsed = (since: number) => `${((Date.now() - since) / 1000).toFixed(0)} s`;
const say = (text: string) => process.stdout.write(`[${elapsed(t0).padStart(5)}] ${text}\n`);

async function run(scenario: Scenario): Promise<Result> {
  const start = Date.now();
  const preset = findPreset(scenario.preset);
  const result: Result = {
    scenario,
    meetingId: null,
    unseated: [],
    state: null,
    checks: [],
    error: null,
    seconds: 0,
  };
  try {
    const res = await app.request("/api/meetings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: scenario.title,
        brief: scenario.brief,
        preset: { id: scenario.preset },
      }),
    });
    const body = (await res.json()) as { id?: string; unseated?: string[]; error?: string };
    if (!res.ok || !body.id) throw new Error(`create: ${res.status} ${body.error ?? ""}`);
    const id = body.id;
    result.meetingId = id;
    result.unseated = body.unseated ?? [];
    const seats = await store.activeSeats(id);
    say(
      `${preset?.name}: ${seats.map((s) => `${s.displayName}${s.displayName === prettyModelName(s.model) ? "" : ` (${s.model})`}${s.muted ? " muted" : ""}`).join(", ")}${result.unseated.length ? ` · unseated: ${result.unseated.join(", ")}` : ""}`,
    );
    for (const step of scenario.steps) {
      const stepStart = Date.now();
      if (step.kind === "ask") {
        await engine.send(id, {
          text: step.text,
          mode: step.mode,
          targets: "everyone",
          replyTo: null,
        });
      } else if (step.kind === "poll") {
        await engine.poll(id, { question: step.question, options: step.options });
      } else {
        const seat = seats.find((s) => s.displayName === step.seat);
        if (!seat) throw new Error(`no seat called ${step.seat}`);
        await engine.wrapUp(id, { seatId: seat.id, kind: step.wrapKind, post: false });
      }
      await engine.waitIdle(id);
      say(`  ${step.kind === "ask" ? step.mode : step.kind}: ${elapsed(stepStart)}`);
    }
    result.state = await store.getState(id);
    if (result.state) {
      result.checks = [
        ...commonChecks(result.state, scenario.roundSeconds),
        ...scenario.checks(result.state),
      ];
    }
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err);
    say(`  failed: ${result.error}`);
  }
  result.seconds = (Date.now() - start) / 1000;
  return result;
}

// ── Allowance, before and after ──────────────────────────────────────────────

// Allowance is per plan, so any model of each source tells it: the newest of a line every plan so far has had.
const PROBE_LINES: ModelLine[] = ["claude-sonnet", "gpt-sol", "deepseek-flash"];
const PROBES = await (async () => {
  const ids = (await createLlmgwClient(config.llmgwUrl).listModels()).map((m) => m.id);
  return PROBE_LINES.map((line) => lineModels(line, ids)[0] ?? line);
})();

function allowance(l: Limits | null): string {
  const a = l?.available;
  if (!a) return "unknown";
  if (a.kind === "percent") return `${Math.round(a.percentLeft)}% left`;
  if (a.kind === "balance") return `$${a.amount.toFixed(2)}`;
  return a.kind;
}

async function allowances(): Promise<string[]> {
  // A fresh client each time: the shared one caches limits for a minute.
  const fresh = createLlmgwClient(config.llmgwUrl);
  return Promise.all(PROBES.map(async (m) => allowance(await fresh.limits(m))));
}

// ── The report ───────────────────────────────────────────────────────────────

const secs = (m: Message) =>
  m.startedAt && m.finishedAt ? (Date.parse(m.finishedAt) - Date.parse(m.startedAt)) / 1000 : null;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)] as number) : 0;
};
const money = (n: number) => `$${n.toFixed(n < 0.01 ? 4 : n < 1 ? 3 : 2)}`;

function toolLine(m: Message): string {
  const ok = (t: string) => m.toolCalls.filter((c) => c.tool === t && c.status === "ok").length;
  const failed = m.toolCalls.filter((c) => c.status !== "ok").length;
  return (
    [
      ok("web_search") ? `${ok("web_search")} search` : "",
      ok("web_fetch") ? `${ok("web_fetch")} read` : "",
      ok("code_run") ? `${ok("code_run")} py` : "",
      failed ? `${failed} failed` : "",
    ]
      .filter(Boolean)
      .join(", ") || "–"
  );
}

function report(results: Result[], before: string[], after: string[]): string {
  const lines = [
    `# Quick-start trial, ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
    "",
    `Real llmgw (${config.llmgwUrl}) and mcpgw (${MCPGW_URL}); database \`${dbName}\`. Allowance before → after: ` +
      PROBES.map((p, i) => `${p.split("-")[0]} ${before[i]} → ${after[i]}`).join(" · ") +
      ".",
    "",
    "## Summary",
    "",
    "| Quick start | Turns | Slowest round | Median turn | Words, median / max | Tool calls | List price | DeepSeek spend | Checks |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const r of results) {
    const turns = r.state?.messages.filter((m) => m.authorKind === "seat") ?? [];
    const rounds = r.state?.rounds ?? [];
    const slowest = Math.max(
      0,
      ...rounds.map((x) =>
        x.finishedAt ? (Date.parse(x.finishedAt) - Date.parse(x.createdAt)) / 1000 : 0,
      ),
    );
    const w = turns.map((m) => words(m.content));
    const passed = r.checks.filter((c) => c.pass).length;
    lines.push(
      `| ${findPreset(r.scenario.preset)?.name} | ${turns.length} | ${slowest.toFixed(0)} s | ${median(turns.flatMap((m) => secs(m) ?? [])).toFixed(0)} s | ${median(w)} / ${Math.max(0, ...w)} | ${turns.reduce((n, m) => n + m.toolCalls.length, 0)} | ${money(turns.reduce((n, m) => n + (m.costUsd ?? 0), 0))} | ${money(turns.reduce((n, m) => n + (spendUsd(m) ?? 0), 0))} | ${r.error ? `❌ ${r.error}` : `${passed}/${r.checks.length}`} |`,
    );
  }
  for (const r of results) {
    const s = r.state;
    lines.push("", `## ${findPreset(r.scenario.preset)?.name}`, "");
    if (r.unseated.length) lines.push(`Unseated: ${r.unseated.join(", ")}.`, "");
    if (!s) {
      lines.push(`Didn't run: ${r.error}`);
      continue;
    }
    lines.push(
      "| Round | Mode | Seat | Model | Effort | Time | Out tokens | Words | Tools | List price |",
      "|---|---|---|---|---|---|---|---|---|---|",
    );
    for (const m of s.messages.filter((x) => x.authorKind === "seat")) {
      const round = s.rounds.find((x) => x.id === m.roundId);
      const seat = s.seats.find((x) => x.id === m.seatId);
      lines.push(
        `| ${round?.number} | ${round?.mode} | ${seat?.displayName} | ${m.model} | ${m.reasoningEffort} | ${secs(m)?.toFixed(0) ?? "–"} s | ${m.usage?.completionTokens ?? "–"} | ${words(m.content)} | ${toolLine(m)} | ${m.costUsd !== null ? money(m.costUsd) : "–"}${m.status !== "done" ? ` · ${m.error?.code ?? m.status}` : ""} |`,
      );
    }
    lines.push("", ...r.checks.map((c) => `- ${c.pass ? "✅" : "❌"} ${c.name}: ${c.detail}`));
  }
  lines.push("", "## Answers", "");
  for (const r of results) {
    for (const m of r.state?.messages.filter((x) => x.authorKind === "seat") ?? []) {
      const round = r.state?.rounds.find((x) => x.id === m.roundId);
      const seat = r.state?.seats.find((x) => x.id === m.seatId);
      lines.push(
        `### ${findPreset(r.scenario.preset)?.name} · round ${round?.number} (${round?.mode}) · ${seat?.displayName}`,
        "",
        m.content.trim() || `(${m.error?.message ?? m.status})`,
        "",
      );
    }
  }
  return lines.join("\n");
}

// ── Main ─────────────────────────────────────────────────────────────────────

const wanted = process.argv.slice(2);
const unknown = wanted.filter((w) => !(PRESET_IDS as readonly string[]).includes(w));
if (unknown.length) throw new Error(`No quick start called ${unknown.join(", ")}`);
const chosen = SCENARIOS.filter((s) => !wanted.length || wanted.includes(s.preset));

const before = await allowances();
say(`Allowance before: ${PROBES.map((p, i) => `${p} ${before[i]}`).join(" · ")}`);
const results: Result[] = [];
for (const scenario of chosen) results.push(await run(scenario));
const after = await allowances();
say(`Allowance after: ${PROBES.map((p, i) => `${p} ${after[i]}`).join(" · ")}`);

mkdirSync(OUT_DIR, { recursive: true });
const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, "").replace("T", "-");
const md = new URL(`quick-starts-${stamp}.md`, OUT_DIR);
writeFileSync(md, report(results, before, after));
writeFileSync(
  new URL(`quick-starts-${stamp}.json`, OUT_DIR),
  JSON.stringify(
    results.map((r) => ({ ...r, scenario: r.scenario.preset })),
    null,
    2,
  ),
);
say(`Report: ${md.pathname}`);
for (const r of results) {
  const failed = r.checks.filter((c) => !c.pass);
  say(
    `${findPreset(r.scenario.preset)?.name}: ${r.error ? `failed (${r.error})` : failed.length ? `${failed.length} check(s) failed: ${failed.map((c) => c.name).join("; ")}` : "all checks passed"}`,
  );
}
await client.end();
process.exit(0);
