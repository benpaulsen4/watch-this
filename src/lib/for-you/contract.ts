import { defineContract, type } from "../api/contract";
import type { ForYouResponse, UpdateRecommendationsResponse } from "./types";

export const getForYou = defineContract({
  method: "GET",
  path: "/api/for-you",
  label: "Get For You",
  response: type<ForYouResponse>(),
});

export const updateRecommendations = defineContract({
  method: "POST",
  path: "/api/for-you/recommendations",
  label: "Update recommendations",
  response: type<UpdateRecommendationsResponse>(),
});
