// The browser's error reports (ADR 0024): what broke, sent to the API's log, since the error only ever happens here
// and is lost when the page is reloaded. Never page content.

import { CLIENT_ERROR_LIMITS, type ClientErrorReport } from "@homestorm/shared";
import { apiBaseUrl } from "./api";
import { guardDom } from "./dom-guard";

/** Chrome's Translate marks <html> while a page is translated. */
export function isTranslated(): boolean {
  const c = document.documentElement.classList;
  return c.contains("translated-ltr") || c.contains("translated-rtl");
}

/** The report for an error: cut to the API's limits, with the path but not the query. */
export function errorReport(
  kind: ClientErrorReport["kind"],
  error: { message?: string; stack?: string; digest?: string },
  where: { pathname: string; translated: boolean },
): ClientErrorReport {
  return {
    kind,
    message: (error.message || "(no message)").slice(0, CLIENT_ERROR_LIMITS.message),
    ...(error.stack ? { stack: error.stack.slice(0, CLIENT_ERROR_LIMITS.stack) } : {}),
    ...(error.digest ? { digest: error.digest.slice(0, 200) } : {}),
    url: where.pathname.slice(0, CLIENT_ERROR_LIMITS.url),
    translated: where.translated,
  };
}

const sent = new Set<string>();

/** Send a report once per kind and message per page load, at most ten. Failing to send is never an error itself. */
export function reportClientError(
  kind: ClientErrorReport["kind"],
  error: { message?: string; stack?: string; digest?: string },
): void {
  if (typeof window === "undefined") return;
  const report = errorReport(kind, error, {
    pathname: window.location.pathname,
    translated: isTranslated(),
  });
  const key = `${kind} ${report.message}`;
  if (sent.has(key) || sent.size >= 10) return;
  sent.add(key);
  void fetch(`${apiBaseUrl()}/api/client-errors`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(report),
    credentials: "include",
    keepalive: true,
  }).catch(() => {});
}

let installed = false;

/** Guard the page against translation (lib/dom-guard.ts), once, before React changes anything. */
export function installDomGuard(): void {
  if (installed || typeof Node === "undefined") return;
  installed = true;
  guardDom(Node.prototype, (op) =>
    reportClientError("dom_guard", {
      message: `Something moved a node React was updating (${op}); the page carried on`,
    }),
  );
}
