import type { TMDBContent } from "../content-status/types";

export type ForYouItem = { content: TMDBContent } & (
  | {
      kind: "today";
      /** What the tick marks. Null when it is not known, or already watched. */
      episode: { season: number; episode: number } | null;
      watched: boolean;
    }
  | { kind: "newSeason"; season: number }
  | {
      kind: "recommendation";
      /** The name of the user's title it is like. */
      like: string | null;
    }
);

export interface ForYouResponse {
  /** YYYY-MM-DD in the user's time zone. */
  today: string;
  /** In display order. */
  items: ForYouItem[];
  /** False until some title has a status other than Dropped. */
  tracksAnything: boolean;
  /** "missing" is due with no set yet. */
  recommendations: "ready" | "due" | "missing";
}

export interface UpdateRecommendationsResponse {
  updated: boolean;
}
