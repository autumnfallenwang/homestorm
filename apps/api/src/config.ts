/**
 * Environment configuration. Dev reads `apps/api/.env` via `tsx --env-file`; the cluster injects env vars from the
 * Helm chart. Same code, different values.
 */
export const config = {
  databaseUrl: process.env.DATABASE_URL,
  apiPort: Number(process.env.API_PORT ?? 3001),
  logLevel: process.env.LOG_LEVEL ?? "info",
  /** Origins allowed by CORS: the web app. */
  corsOrigins: (process.env.CORS_ORIGINS ?? "http://localhost:3000")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  /** The home LLM gateway (ADR 0002). */
  llmgwUrl: process.env.LLMGW_URL ?? "http://llmgw.llmgw.svc.cluster.local",
  /** The home tool gateway (ADR 0014). Unset, the web features are off and everything else works as usual. */
  mcpgwUrl: process.env.MCPGW_URL?.trim() || null,
  /** Most tokens one seat's view may use per turn (ADR 0012). */
  viewTokenBudget: Number(process.env.VIEW_TOKEN_BUDGET ?? 120_000),
  /**
   * The portal's secret for homestorm (ADR 0022), from Admin → Apps. With it, the API asks the portal every
   * `ownerSweepMinutes` who still has access, and deletes the meetings of anyone missing for `ownerGraceHours`.
   * Unset, nothing is ever deleted. Sign-in doesn't need it.
   */
  homeportalAppSecret: process.env.HOMEPORTAL_APP_SECRET?.trim() || null,
  ownerSweepMinutes: Number(process.env.OWNER_SWEEP_MINUTES ?? 60),
  ownerGraceHours: Number(process.env.OWNER_GRACE_HOURS ?? 24 * 7),
} as const;
