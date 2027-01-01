interface Genre {
  label: string;
  /** TMDB's ids. Left out where it has no such genre for the type. */
  movie?: number;
  tv?: number;
}

/** Keyed by the name used in the address. */
export const GENRES = {
  action: { label: "Action", movie: 28, tv: 10759 },
  adventure: { label: "Adventure", movie: 12, tv: 10759 },
  animation: { label: "Animation", movie: 16, tv: 16 },
  comedy: { label: "Comedy", movie: 35, tv: 35 },
  crime: { label: "Crime", movie: 80, tv: 80 },
  documentary: { label: "Documentary", movie: 99, tv: 99 },
  drama: { label: "Drama", movie: 18, tv: 18 },
  family: { label: "Family", movie: 10751, tv: 10751 },
  fantasy: { label: "Fantasy", movie: 14, tv: 10765 },
  history: { label: "History", movie: 36 },
  horror: { label: "Horror", movie: 27 },
  kids: { label: "Kids", tv: 10762 },
  music: { label: "Music", movie: 10402 },
  mystery: { label: "Mystery", movie: 9648, tv: 9648 },
  reality: { label: "Reality", tv: 10764 },
  romance: { label: "Romance", movie: 10749 },
  "sci-fi": { label: "Sci-Fi", movie: 878, tv: 10765 },
  thriller: { label: "Thriller", movie: 53 },
  war: { label: "War", movie: 10752, tv: 10768 },
  western: { label: "Western", movie: 37, tv: 37 },
} satisfies Record<string, Genre>;

export type GenreKey = keyof typeof GENRES;

export const GENRE_KEYS = Object.keys(GENRES) as GenreKey[];

/** TMDB's id for a genre, or undefined if the type has no such genre. */
export const genreId = (
  genre: GenreKey,
  type: "movie" | "tv",
): number | undefined => (GENRES[genre] as Genre)[type];

export const genresFor = (type: "all" | "movie" | "tv"): GenreKey[] =>
  type === "all"
    ? GENRE_KEYS
    : GENRE_KEYS.filter((genre) => genreId(genre, type) !== undefined);
