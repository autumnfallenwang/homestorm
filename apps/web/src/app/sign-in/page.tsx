import { redirect } from "next/navigation";

/**
 * People sign in to homeportal now (ADR 0022). An old bookmark lands on the home page, whose session gate sends a
 * signed-out visitor to the portal's sign-in.
 */
export default function SignInPage() {
  redirect("/");
}
