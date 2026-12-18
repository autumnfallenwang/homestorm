"use client";

import { ErrorScreen } from "@/components/error-screen";

/** A page in the app broke (ADR 0024): the meetings list stays, the page shows the error and a way back. */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <ErrorScreen error={error} reset={reset} />;
}
