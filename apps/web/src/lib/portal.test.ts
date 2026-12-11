import { describe, expect, it } from "vitest";
import { refusalOf, signInHref } from "./portal";

describe("refusalOf", () => {
  it("reads the portal's two refusals", () => {
    expect(refusalOf(401, { error: "signed_out", signInUrl: "http://p/sign-in" })).toEqual({
      error: "signed_out",
      signInUrl: "http://p/sign-in",
    });
    expect(refusalOf(403, { error: "no_access", portalUrl: "http://p" })).toEqual({
      error: "no_access",
      portalUrl: "http://p",
    });
  });

  it("leaves every other answer to the caller", () => {
    expect(refusalOf(503, { error: "portal_unavailable" })).toBeNull();
    expect(refusalOf(403, { error: "wrong_origin" })).toBeNull();
    expect(refusalOf(404, { error: "Not found" })).toBeNull();
    expect(refusalOf(401, null)).toBeNull();
    expect(refusalOf(401, { error: "signed_out" })).toBeNull();
  });
});

describe("signInHref", () => {
  it("comes back to the page, the whole address encoded", () => {
    expect(signInHref("http://p/sign-in", "http://h/m/1?x=a&y=b")).toBe(
      "http://p/sign-in?return=http%3A%2F%2Fh%2Fm%2F1%3Fx%3Da%26y%3Db",
    );
  });
});
