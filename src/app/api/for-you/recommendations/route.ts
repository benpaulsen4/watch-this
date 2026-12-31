import { authedRoute } from "@/lib/api/route";
import * as forYouApi from "@/lib/for-you/contract";
import { updateRecommendations } from "@/lib/recommendations/for-user";

export const maxDuration = 60;

// POST /api/for-you/recommendations - Recalculates the user's recommendations
// if they are due. Answers when it has finished, which takes several seconds.
export const POST = authedRoute(
  forYouApi.updateRecommendations,
  {},
  async ({ user }) => ({ updated: await updateRecommendations(user.id) }),
);
