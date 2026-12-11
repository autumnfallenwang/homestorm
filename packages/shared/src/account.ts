// Who is signed in (ADR 0022). People sign in to homeportal; their name, email and password are changed there.

/** `GET /api/me`. */
export interface Me {
  /** `id` is the portal's ID for this person: meetings are kept under it. */
  user: { id: string; name: string; email: string };
  /** The portal's web address, for the account menu and Settings → Profile. */
  portalUrl: string;
}
