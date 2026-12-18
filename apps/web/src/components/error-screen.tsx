"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { isTranslated, reportClientError } from "@/lib/client-errors";

/**
 * What shows when the page breaks (ADR 0024), instead of Next.js's bare "Application error": the error, a way back,
 * and a word about translation when the browser is translating. The error goes to the API's log.
 */
export function ErrorScreen({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [translated, setTranslated] = useState(false);
  useEffect(() => {
    reportClientError("render", error);
    setTranslated(isTranslated());
  }, [error]);

  return (
    <main
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm"
    >
      <p className="font-medium">This page stopped working.</p>
      {translated && (
        <p className="max-w-md text-muted-foreground">
          Your browser is translating this page, and translation can break a page that changes while
          you read it. Turn translation off while seats answer, or translate once the round is over.
        </p>
      )}
      <p className="max-w-md break-words font-mono text-xs text-muted-foreground">
        {error.message || "No error message."}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={reset}>
          Try again
        </Button>
        <Button size="sm" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </div>
    </main>
  );
}
