// The browser's error reports (ADR 0024): one log line each, a few a minute per person, nothing but the report.
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLIENT_ERRORS_PER_MINUTE, createApp } from "./app.js";
import { log } from "./lib/logger.js";
import { ALEX, SAM } from "./test/people.js";

const report = {
  kind: "render",
  message:
    "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.",
  stack: "NotFoundError: Failed to execute 'insertBefore' on 'Node'\n    at Composer",
  url: "/m/599e0c73-500a-401e-b219-e393a1cb9a39",
  translated: true,
};

/** One server; a request is from Sam when it says so, else from Alex. */
function setup() {
  const app = createApp({
    check: async (c, next) => {
      c.set("person", c.req.header("x-test-person") === "sam" ? SAM : ALEX);
      await next();
    },
  });
  const post = (body: unknown, person: "alex" | "sam" = "alex") =>
    app.request("/api/client-errors", {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-person": person },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  return { post };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/client-errors", () => {
  it("writes the report to the log as client.error", async () => {
    const warn = vi.spyOn(log, "warn");
    const { post } = setup();
    const res = await post(report);
    expect(res.status).toBe(204);
    const line = warn.mock.calls.find(
      ([fields]) => (fields as { event?: string }).event === "client.error",
    );
    expect(line?.[0]).toEqual({ event: "client.error", ...report });
  });

  it("takes a translation report without a stack", async () => {
    const { post } = setup();
    const res = await post({
      kind: "dom_guard",
      message: "Page translation moved a node React was updating (removeChild)",
      url: "/",
      translated: true,
    });
    expect(res.status).toBe(204);
  });

  it("refuses anything that isn't a report, and an oversized one", async () => {
    const { post } = setup();
    expect((await post("not json")).status).toBe(400);
    expect((await post({ ...report, kind: "other" })).status).toBe(400);
    expect((await post({ ...report, message: "x".repeat(1_001) })).status).toBe(400);
    expect((await post({ ...report, translated: undefined })).status).toBe(400);
  });

  it("takes a few a minute per person, so a page stuck in a loop can't flood the log", async () => {
    const { post } = setup();
    for (let i = 0; i < CLIENT_ERRORS_PER_MINUTE; i++)
      expect((await post(report)).status).toBe(204);
    expect((await post(report)).status).toBe(429);
    // Sam has a separate allowance on the same server.
    expect((await post(report, "sam")).status).toBe(204);
  });
});
