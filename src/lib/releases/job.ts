import { listDueTitles } from "./followed";
import { type RefreshSummary, refreshTitles } from "./refresh";
import { reopenReturnedShows } from "./returning";

/** No title starts after this. */
const REFRESH_BUDGET_MS = 240_000;
/** Leaves half a minute of the function's 300 seconds to reopen shows. */
const REFRESH_TIMEOUT_MS = 270_000;

export type ReleaseJobSummary = RefreshSummary & { reopened: number };

/** Rejects if `work` is still running after `ms`. It does not cancel it. */
async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Release refresh did not finish in ${ms} ms`)),
      ms,
    );
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** The daily run. Every step can be repeated, so running twice is harmless. */
export async function runReleaseJob(): Promise<ReleaseJobSummary> {
  const deadline = Date.now() + REFRESH_BUDGET_MS;
  const [refresh] = await Promise.allSettled([
    within(
      REFRESH_TIMEOUT_MS,
      listDueTitles().then((titles) => refreshTitles(titles, { deadline })),
    ),
  ]);
  if (refresh.status === "rejected") {
    console.error("Release job: refresh failed", refresh.reason);
  }

  // Even if refreshing failed: the dates already stored still move on a day.
  const reopened = await reopenReturnedShows();

  if (refresh.status === "rejected") throw refresh.reason;
  return { ...refresh.value, reopened };
}
