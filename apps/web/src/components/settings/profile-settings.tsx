"use client";

import { ExternalLink } from "lucide-react";
import { useMe } from "@/components/auth/session-gate";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "./section";

/**
 * Settings → Profile: who you are, as homeportal says (ADR 0022). Your name, email and password are changed in the
 * portal, where you also sign out.
 */
export function ProfileSettings() {
  const me = useMe();
  return (
    <SettingsSection
      title="Your account"
      description="Change your name, email or password in the portal. You sign out there too."
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Name</dt>
        <dd className="truncate">{me.user.name}</dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd className="truncate">{me.user.email}</dd>
      </dl>
      <Button asChild variant="outline" size="sm" className="mt-4">
        <a href={`${me.portalUrl}/account`}>
          Open your account in the portal
          <ExternalLink />
        </a>
      </Button>
    </SettingsSection>
  );
}
