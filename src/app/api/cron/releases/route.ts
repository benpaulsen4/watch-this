import { publicRoute } from "@/lib/api/route";
import { secretsMatch } from "@/lib/auth/secrets";
import { refreshReleases } from "@/lib/releases/contract";
import { runReleaseJob } from "@/lib/releases/job";

export const maxDuration = 300;

// GET /api/cron/releases - the daily job in vercel.json. Vercel sends
// CRON_SECRET as a bearer token. With no secret configured, nobody gets in.
export const GET = publicRoute(refreshReleases, {}, async ({ request }) => {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") ?? "";
  if (!secret || !secretsMatch(authorization, `Bearer ${secret}`)) {
    console.warn("Release job: unauthorized attempt", {
      secretConfigured: !!secret,
    });
    return "unauthorized";
  }

  const summary = await runReleaseJob();
  console.info("Release job:", summary);
  return summary;
});
