import type { Metadata } from "next";
import { ProfileSettings } from "@/components/settings/profile-settings";
import { SettingsHeading } from "@/components/settings/section";

export const metadata: Metadata = { title: "Profile · Settings · Homestorm" };

export default function ProfilePage() {
  return (
    <>
      <SettingsHeading
        title="Profile"
        description="Who you are in homeportal, where you sign in to every home app."
      />
      <ProfileSettings />
    </>
  );
}
