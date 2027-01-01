import { PosterImage } from "@/components/content/PosterImage";
import { cn } from "@/lib/utils";

/**
 * What the posters do on a phone. `row` is one row at the top. `fill` takes the
 * space the content leaves: two rows, then one, then none.
 */
type PhoneLayout = "row" | "fill" | "hidden";

interface EntryPostersProps {
  /** Up to four are shown. Without any, nothing is. */
  posterPaths: string[];
  phone: PhoneLayout;
}

const DESKTOP =
  "md:grid md:h-auto md:max-w-104 md:min-w-0 md:flex-1 md:auto-rows-auto md:grid-cols-2 md:gap-4";
// A lone poster would otherwise sit in the left half of the two columns.
const DESKTOP_SINGLE = "md:max-w-52 md:grid-cols-1";

/** Decoration, so hidden from screen readers. */
export function EntryPosters({ posterPaths, phone }: EntryPostersProps) {
  // Three would leave a hole in the square.
  const count = posterPaths.length === 3 ? 2 : Math.min(posterPaths.length, 4);
  if (count === 0) return null;

  const posters = posterPaths.slice(0, count).map((posterPath, i) => (
    <div
      key={i}
      className="min-h-0 overflow-hidden rounded-xl bg-gray-800 md:aspect-2/3"
    >
      <PosterImage
        posterPath={posterPath}
        title=""
        className="h-full w-full object-cover"
      />
    </div>
  ));
  return (
    <PosterFrame phone={phone} single={count === 1}>
      {posters}
    </PosterFrame>
  );
}

export function EntryPostersSkeleton({ phone }: Pick<EntryPostersProps, "phone">) {
  return (
    <PosterFrame phone={phone}>
      {Array.from({ length: 4 }, (_, i) => (
        <div
          key={i}
          className="animate-pulse rounded-xl bg-gray-800/60 md:aspect-2/3"
        />
      ))}
    </PosterFrame>
  );
}

function PosterFrame({
  phone,
  single = false,
  children,
}: {
  phone: PhoneLayout;
  single?: boolean;
  children: React.ReactNode;
}) {
  if (phone !== "fill") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          DESKTOP,
          phone === "row"
            ? "grid grid-cols-4 gap-2 *:aspect-2/3 md:grid-cols-2"
            : "hidden",
          single && DESKTOP_SINGLE,
        )}
      >
        {children}
      </div>
    );
  }

  // The box that is measured is positioned, because a flex item is measured
  // before it grows to fill a page with only a minimum height.
  return (
    <div aria-hidden="true" className="relative max-md:flex-1 md:contents">
      <div className="max-md:absolute max-md:inset-0 max-md:[container-type:size] md:contents">
        <div
          className={cn(
            DESKTOP,
            "grid h-full auto-rows-fr grid-cols-2 gap-3 max-md:[@container(max-height:19rem)]:*:nth-[n+3]:hidden max-md:[@container(max-height:7rem)]:hidden",
            single && DESKTOP_SINGLE,
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
