import { serve } from "@hono/node-server";
import { createApp, portal } from "./app.js";
import { config } from "./config.js";
import { closeDb, db } from "./db/index.js";
import { migrateOnBoot } from "./db/migrate.js";
import { Engine } from "./engine/engine.js";
import { EventHub } from "./engine/hub.js";
import { log } from "./lib/logger.js";
import { meetingRoutes } from "./routes/meetings.js";
import { createLlmgwClient } from "./services/llmgw.js";
import { createMcpgwClient } from "./services/mcpgw.js";
import { sweepOwners } from "./services/owners.js";
import { createStore } from "./services/store.js";

// ★ A crash is one JSON line at `fatal`, not a stack printed across dozens of Loki entries. Exit either way: state
// after an uncaught error is unknown, and k8s restarts the pod.
process.on("uncaughtException", (err) => {
  log.fatal({ event: "process.crash", kind: "uncaughtException", err }, "process crashed");
  process.exit(1);
});
process.on("unhandledRejection", (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  log.fatal({ event: "process.crash", kind: "unhandledRejection", err }, "process crashed");
  process.exit(1);
});

if (!config.databaseUrl) {
  log.fatal({ event: "config.error" }, "DATABASE_URL is required");
  process.exit(1);
}

const store = createStore(db);
const hub = new EventHub();
const llm = createLlmgwClient(config.llmgwUrl);
const tools = config.mcpgwUrl ? createMcpgwClient(config.mcpgwUrl) : null;
const engine = new Engine({ store, llm, hub, tools, viewTokenBudget: config.viewTokenBudget });

// Boot work runs before the port opens, so an unreachable DB is one `server.boot_failed` line and a restart.
try {
  await migrateOnBoot(db);
  // Nothing survives a restart (ADR 0010): answers left streaming become stopped, for the chair to keep or retry.
  const recovered = await store.recoverInterrupted();
  log.info({ event: "engine.recovered", ...recovered }, "interrupted turns recovered");
} catch (err) {
  log.fatal({ event: "server.boot_failed", err }, "boot failed");
  process.exit(1);
}

const app = createApp({
  mount: (a) => a.route("/api", meetingRoutes({ engine, store, llm, hub, tools })),
});

// The owner sweep (ADR 0022): meetings go when their owner loses access. Only with the portal's secret for homestorm;
// without it nothing is ever deleted. The first run waits a minute, so a restart loop never sweeps.
const deleteMeeting = async (id: string) => {
  await engine.stop(id);
  await engine.waitIdle(id);
  await store.deleteMeeting(id);
};
let sweeping = false;
async function sweep() {
  if (sweeping) return;
  sweeping = true;
  try {
    const result = await sweepOwners({
      db,
      store,
      family: () => portal.family(),
      deleteMeeting,
      graceMs: config.ownerGraceHours * 3_600_000,
    });
    log.debug({ event: "owners.swept", ...result }, "owner sweep done");
  } catch (err) {
    log.warn({ event: "owners.sweep_failed", err }, "owner sweep skipped: nothing deleted");
  } finally {
    sweeping = false;
  }
}
let sweepTimers: NodeJS.Timeout[] = [];
if (config.homeportalAppSecret) {
  sweepTimers = [
    setTimeout(() => void sweep(), 60_000),
    setInterval(() => void sweep(), config.ownerSweepMinutes * 60_000),
  ];
  log.info(
    {
      event: "owners.sweep_on",
      every_minutes: config.ownerSweepMinutes,
      grace_hours: config.ownerGraceHours,
    },
    "meetings of people who lose access are deleted after the grace period",
  );
} else {
  log.warn(
    { event: "owners.sweep_off" },
    "HOMEPORTAL_APP_SECRET is unset: meetings of people who lose access are kept",
  );
}

const server = serve({ fetch: app.fetch, port: config.apiPort }, (info) => {
  log.info(
    {
      event: "server.start",
      port: info.port,
      llmgw_url: config.llmgwUrl,
      mcpgw_url: config.mcpgwUrl,
    },
    "api server listening",
  );
});

/**
 * Graceful stop. k8s sends SIGTERM and waits 30 s: stop taking requests, stop running answers (they're saved as
 * stopped, with their partial text), close the DB pool, exit.
 * ⚠️ Only reachable because the container runs `node` directly, not `pnpm … start`.
 */
let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info({ event: "server.shutdown", signal }, "shutting down");
  setTimeout(() => process.exit(0), 20_000).unref();
  for (const timer of sweepTimers) clearTimeout(timer);
  server.close();
  engine.stopAll();
  await Promise.race([engine.waitIdle(), new Promise((r) => setTimeout(r, 10_000))]);
  await closeDb();
  log.info({ event: "server.stopped" }, "shut down cleanly");
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
