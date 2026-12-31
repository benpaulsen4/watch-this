import { ApiError } from "@/lib/api/client";

/** For removals: something already gone is what was asked for. */
export async function ignoreNotFound(request: Promise<unknown>): Promise<void> {
  try {
    await request;
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "notFound")) throw error;
  }
}
