import { ApiError } from "@/lib/api/client";

/** Whether the server said there is no session, as opposed to the request failing. */
export function isSignedOut(error: unknown) {
  return (
    error instanceof ApiError &&
    (error.code === "unauthenticated" || error.code === "invalidSession")
  );
}
