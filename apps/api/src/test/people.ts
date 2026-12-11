// Stand-ins for the portal check in route tests: `createApp({ check: as(ALEX) })` runs a route as Alex without asking
// the portal. The real check is covered by portal.test.ts.

import type { PortalEnv, PortalPerson } from "@homeportal/client";
import type { MiddlewareHandler } from "hono";

export const ALEX: PortalPerson = {
  id: "00000000-0000-4000-8000-00000000000a",
  name: "Alex",
  email: "alex@example.test",
  role: null,
};

export const SAM: PortalPerson = {
  id: "00000000-0000-4000-8000-00000000000b",
  name: "Sam",
  email: "sam@example.test",
  role: null,
};

/** Every request comes from this person. */
export const as =
  (person: PortalPerson): MiddlewareHandler<PortalEnv> =>
  async (c, next) => {
    c.set("person", person);
    await next();
  };

/** Every request is from someone signed out, as the portal check answers it. */
export const asNobody: MiddlewareHandler<PortalEnv> = async (c) =>
  c.json({ error: "signed_out", signInUrl: "http://portal.test/sign-in" }, 401);
