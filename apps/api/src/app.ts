// The HTTP app. Who may call what (ADR 0022):
//
//   open     /health
//   portal   every /api/* route, the live stream included: a person signed in to homeportal with access to homestorm,
//            and the browser's error reports (POST /api/client-errors, ADR 0024)
//
// Which meetings a person may open is decided in routes/meetings.ts: only their own.

import { createPortalClient, type PortalEnv, portalAuth } from "@homeportal/client";
import { ClientErrorReport, type Me } from "@homestorm/shared";
import { Hono, type MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { config } from "./config.js";
import { log, withLogContext } from "./lib/logger.js";
import { requestLogger } from "./middleware/logger.js";

/** Asks the portal. Shared by the check on every request and the owner sweep (services/owners.ts). */
export const portal = createPortalClient({ app: "homestorm" });

/** Signed in to the portal, with access to homestorm. Otherwise 401, 403 or 503, as @homeportal/client answers. */
export const portalCheck: MiddlewareHandler<PortalEnv> = portalAuth({
  app: "homestorm",
  client: portal,
  onUnavailable: (err) =>
    log.warn({ event: "portal.unavailable", err }, "the portal couldn't be asked"),
});

/** How many error reports one person's browsers may send a minute; past it they're dropped with a 429. */
export const CLIENT_ERRORS_PER_MINUTE = 20;

export interface AppOptions {
  /** Who is behind a request. Route tests stand in for the portal with a fixed person. */
  check?: MiddlewareHandler<PortalEnv>;
  /** Where people change their name, email and password: the portal's web address. */
  portalUrl?: string;
  /** Extra routes mounted after the check (the meeting routes). */
  mount?: (app: Hono<PortalEnv>) => void;
}

export function createApp(options: AppOptions = {}) {
  const app = new Hono<PortalEnv>();

  // One `http.request` line per request; `req_id` on every line inside it.
  app.use("*", requestLogger);

  // The last resort for a THROWN error: the house's flat `{ error }` and a 500. It doesn't log: the request line
  // already carries `err` at `error`. Routes return their expected 400/404s; an HTTPException keeps its response.
  app.onError((err, c) =>
    err instanceof HTTPException ? err.getResponse() : c.json({ error: "internal" }, 500),
  );

  // Before the check, so the browser can read a 401 and send the person to sign in.
  app.use("*", cors({ origin: config.corsOrigins, credentials: true }));

  app.get("/health", (c) => c.json({ status: "ok" }));

  // Everything under /api/* needs the portal's yes. Every log line after it carries the person.
  app.use("/api/*", options.check ?? portalCheck);
  app.use("/api/*", (c, next) => withLogContext({ person_id: c.get("person").id }, next));

  // Who is signed in. Name, email and password are changed in the portal (ADR 0022).
  app.get("/api/me", (c) => {
    const { id, name, email } = c.get("person");
    return c.json({
      user: { id, name, email },
      portalUrl: options.portalUrl ?? portal.webUrl,
    } satisfies Me);
  });

  // The browser's report of a page that broke (ADR 0024). The error only ever happens in the browser, so without this
  // line the cause is lost when the page is reloaded. A broken page can report in a loop, so each person gets a few.
  const reported = new Map<string, number[]>();
  app.post("/api/client-errors", async (c) => {
    const parsed = ClientErrorReport.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Not an error report." }, 400);
    const person = c.get("person").id;
    const now = Date.now();
    const recent = (reported.get(person) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= CLIENT_ERRORS_PER_MINUTE)
      return c.json({ error: "Too many reports." }, 429);
    reported.set(person, [...recent, now]);
    log.warn({ event: "client.error", ...parsed.data }, "the page broke in the browser");
    return c.body(null, 204);
  });

  options.mount?.(app);

  return app;
}
