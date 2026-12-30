import { cookies } from "next/headers";
import { cache } from "react";

import { getCurrentUser } from "@/lib/auth/webauthn";

/**
 * The signed-in user, or null. Looked up once per server render, however many
 * layouts, pages and components ask.
 */
export const getSessionUser = cache(async () => {
  const session = (await cookies()).get("session");
  return getCurrentUser(session?.value);
});
