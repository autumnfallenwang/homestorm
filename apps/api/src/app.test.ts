// The app as it's really wired (app.ts): the portal check in front of /api/*, and what the browser gets back when a
// request isn't let in. The portal itself is stood in for by a fake `fetch`, installed before app.ts is loaded.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { portal } = vi.hoisted(() => {
  const fake = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  vi.stubGlobal("fetch", fake);
  return { portal: fake };
});

import { createApp } from "./app.js";

const WEB = "http://localhost:3000"; // CORS_ORIGINS's default
const APP_URL = "http://homestorm.arch.internal"; // homestorm's address in the portal
const PORTAL = "http://homeportal.arch.internal";

const app = createApp({
  mount: (a) => a.post("/api/ping", (c) => c.json({ ok: true })),
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const ok = () =>
  json({
    status: "ok",
    person: { id: "p1", name: "Alex", email: "alex@example.test" },
    role: null,
    appUrl: APP_URL,
  });

// A yes is remembered for a minute per session, so each test signs in with its own.
let n = 0;
const session = () => `homeportal.session_token=s${++n}`;

beforeEach(() => {
  portal.mockReset();
});

describe("portal check", () => {
  it("keeps /health open, without asking the portal", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(portal).not.toHaveBeenCalled();
  });

  it("sends a visitor without a session to sign in, readable by the web app", async () => {
    const res = await app.request("/api/meetings", { headers: { origin: WEB } });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "signed_out", signInUrl: `${PORTAL}/sign-in` });
    expect(res.headers.get("access-control-allow-origin")).toBe(WEB);
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
    expect(portal).not.toHaveBeenCalled();
  });

  it("says who is signed in, asking the portal with only its own cookie", async () => {
    portal.mockResolvedValueOnce(ok());
    const res = await app.request("/api/me", { headers: { cookie: `theme=dark; ${session()}` } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      user: { id: "p1", name: "Alex", email: "alex@example.test" },
      portalUrl: PORTAL,
    });
    const [url, init] = portal.mock.calls[0] ?? [];
    expect(url).toMatch(/\/internal\/check$/);
    expect(JSON.parse(String(init?.body))).toEqual({ app: "homestorm" });
    expect(new Headers(init?.headers).get("cookie")).toBe(`homeportal.session_token=s${n}`);
  });

  it("refuses a person without access to homestorm", async () => {
    portal.mockResolvedValueOnce(json({ status: "no_access" }));
    const res = await app.request("/api/me", { headers: { cookie: session() } });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "no_access", portalUrl: PORTAL });
  });

  it("takes changes only from homestorm's own web address", async () => {
    portal.mockImplementation(async () => ok());
    const ping = (origin: string) =>
      app.request("/api/ping", { method: "POST", headers: { cookie: session(), origin } });
    const other = await ping("http://evil.arch.internal");
    expect(other.status).toBe(403);
    expect(await other.json()).toEqual({ error: "wrong_origin" });
    expect((await ping(APP_URL)).status).toBe(200);
  });

  it("answers 503 when the portal can't be asked, and never lets the request through", async () => {
    portal.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));
    const res = await app.request("/api/me", { headers: { cookie: session() } });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "portal_unavailable" });
  });

  it("has no sign-in or sign-up of its own any more", async () => {
    for (const path of ["/api/auth/sign-in/email", "/api/auth/sign-up/email"]) {
      const res = await app.request(path, { method: "POST", headers: { origin: WEB } });
      expect(res.status).toBe(401);
    }
    expect((await app.request("/api/public/setup-state")).status).toBe(401);
  });
});

describe("request ids", () => {
  it("echoes a sane X-Request-Id and replaces a junk one", async () => {
    const ok = await app.request("/health", { headers: { "X-Request-Id": "abc-123" } });
    expect(ok.headers.get("x-request-id")).toBe("abc-123");
    const junk = await app.request("/health", {
      headers: { "X-Request-Id": "not ok; drop table" },
    });
    expect(junk.headers.get("x-request-id")).not.toBe("not ok; drop table");
  });
});
