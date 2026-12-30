import { AppShell } from "@/components/shell/AppShell";
import { getSessionUser } from "@/lib/auth/session-user";

import { toClientUser } from "../requireUser";

// Never redirects: each page guards itself with requireUser, and a page that is
// readable without an account gets the signed-out bar.
export default async function ShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();

  return <AppShell user={user && toClientUser(user)}>{children}</AppShell>;
}
