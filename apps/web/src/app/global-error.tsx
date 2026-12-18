"use client";

import { ErrorScreen } from "@/components/error-screen";
import "./globals.css";

/** The last resort (ADR 0024): the layout itself broke, so this draws the whole page. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex antialiased" style={{ height: "100dvh" }}>
        <ErrorScreen error={error} reset={reset} />
      </body>
    </html>
  );
}
