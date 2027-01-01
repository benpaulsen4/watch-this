import { authedRoute } from "@/lib/api/route";
import { withType } from "@/lib/discover/filters";
import { discover } from "@/lib/discover/service";
import * as tmdbApi from "@/lib/tmdb/contract";
import { discoverContentSchemas } from "@/lib/tmdb/schemas";

// GET /api/tmdb/discover - Browse movies, TV shows, or both, with the user's
// watch status on each result
export const GET = authedRoute(
  tmdbApi.discoverContent,
  discoverContentSchemas,
  ({ user, query }) => {
    const { type, genre, released, services, sort, page } = query;
    const filters = withType(
      {
        type,
        genres: [...new Set(genre)],
        released: released ?? null,
        services: services === "1",
        sort,
      },
      type,
    );
    return discover(user, filters, page);
  },
);
