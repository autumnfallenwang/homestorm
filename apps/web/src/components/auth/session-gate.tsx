"use client";

import type { Me } from "@homestorm/shared";
import { Loader2 } from "lucide-react";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { Logo } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";
import { ApiError, getSession } from "@/lib/api";
import { leaveFor } from "@/lib/portal";
import { sessionRetryDelay } from "@/lib/session-retry";

const MeContext = createContext<Me | null>(null);

/** The signed-in person, inside a `SessionGate`. */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe() used outside a SessionGate");
  return me;
}

type Gate =
  | { kind: "checking"; waiting: null | "api" | "portal" }
  | { kind: "no_access"; portalUrl: string }
  | { kind: "in"; me: Me };

/**
 * Renders its children only for a person signed in to homeportal with access to homestorm (ADR 0022). Signed out, it
 * goes to the portal's sign-in, which comes back to this page; without access, it says so. Routing convenience only:
 * the API asks the portal on every request.
 *
 * Only the portal's "signed out" means signed out. When the API or the portal doesn't answer, as for about 15 seconds
 * while a deploy restarts one, the page waits and asks again instead of losing its place.
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const [gate, setGate] = useState<Gate>({ kind: "checking", waiting: null });

  useEffect(() => {
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const check = async (attempt: number) => {
      try {
        const session = await getSession();
        if (cancelled) return;
        if (session.status === "ok") return setGate({ kind: "in", me: session.me });
        if (session.refusal.error === "no_access")
          return setGate({ kind: "no_access", portalUrl: session.refusal.portalUrl });
        leaveFor(session.refusal);
      } catch (err) {
        if (cancelled) return;
        const portal = err instanceof ApiError && err.status === 503;
        setGate({ kind: "checking", waiting: portal ? "portal" : "api" });
        retry = setTimeout(() => void check(attempt + 1), sessionRetryDelay(attempt));
      }
    };
    void check(0);
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, []);

  if (gate.kind === "in")
    return <MeContext.Provider value={gate.me}>{children}</MeContext.Provider>;
  if (gate.kind === "no_access") return <NoAccess portalUrl={gate.portalUrl} />;
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2">
      <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading" />
      {gate.waiting && (
        <p role="status" className="text-sm text-muted-foreground">
          {gate.waiting === "portal"
            ? "Sign-in isn't answering right now. Trying again…"
            : "Can't reach homestorm right now. Trying again…"}
        </p>
      )}
    </div>
  );
}

/** Signed in to the portal, but homestorm isn't one of your apps. */
function NoAccess({ portalUrl }: { portalUrl: string }) {
  return (
    <main className="flex h-full items-center justify-center bg-sidebar px-4">
      <div className="w-full max-w-sm space-y-5 text-center">
        <Logo className="mx-auto size-10" />
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">No access to Homestorm</h1>
          <p className="text-sm text-muted-foreground">
            You're signed in, but Homestorm isn't one of your apps. A portal admin can give you
            access.
          </p>
        </div>
        <Button asChild variant="outline">
          <a href={portalUrl}>Back to the portal</a>
        </Button>
      </div>
    </main>
  );
}
