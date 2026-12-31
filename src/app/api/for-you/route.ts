import { authedRoute } from "@/lib/api/route";
import * as forYouApi from "@/lib/for-you/contract";
import { getForYou } from "@/lib/for-you/service";

// GET /api/for-you - What the user could watch now
export const GET = authedRoute(forYouApi.getForYou, {}, ({ user }) =>
  getForYou(user),
);
