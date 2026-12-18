"use client";

import { installDomGuard } from "@/lib/client-errors";

// When this module loads, before React changes the page: page translation must not take the page down (ADR 0024).
if (typeof window !== "undefined") installDomGuard();

/** Renders nothing; it's here so the root layout loads the guard. */
export function DomGuard() {
  return null;
}
