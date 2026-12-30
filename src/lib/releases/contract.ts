import { defineContract, type } from "../api/contract";
import type { ReleaseJobSummary } from "./job";

export const refreshReleases = defineContract({
  method: "GET",
  path: "/api/cron/releases",
  label: "Refresh release dates",
  response: type<ReleaseJobSummary>(),
  errors: {
    unauthorized: { status: 401, message: "Unauthorized" },
  },
});
