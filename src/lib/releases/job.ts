import { listDueTitles } from "./followed";
import { type RefreshSummary,refreshTitles } from "./refresh";
import { reopenReturnedShows } from "./returning";

/** Leaves a minute of the function's 300 seconds for titles already started. */
const REFRESH_BUDGET_MS = 240_000;

export type ReleaseJobSummary = RefreshSummary & { reopened: number };

/** The daily run. Every step can be repeated, so running twice is harmless. */
export async function runReleaseJob(): Promise<ReleaseJobSummary> {
  const deadline = Date.now() + REFRESH_BUDGET_MS;
  const [refresh] = await Promise.allSettled([
    listDueTitles().then((titles) => refreshTitles(titles, { deadline })),
  ]);

  // Even if refreshing failed: the dates already stored still move on a day.
  const reopened = await reopenReturnedShows();

  if (refresh.status === "rejected") throw refresh.reason;
  return { ...refresh.value, reopened };
}
