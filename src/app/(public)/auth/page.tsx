import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import AuthPageClient from "@/components/auth/AuthPageClient";
import { safeRedirect } from "@/lib/auth/safe-redirect";
import { getCurrentUser } from "@/lib/auth/webauthn";

export default async function AuthPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = (await cookies()).get("session")?.value;
  const user = await getCurrentUser(session);

  if (user !== null) {
    return redirect(safeRedirect((await searchParams)?.redirect));
  }

  return <AuthPageClient />;
}
