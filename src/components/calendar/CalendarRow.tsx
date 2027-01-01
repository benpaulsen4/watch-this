import { Check, Play, Ticket, Tv } from "lucide-react";
import Image from "next/image";

import { Badge } from "@/components/ui/Badge";
import type { CalendarEntry } from "@/lib/calendar/types";
import type { TMDBContent } from "@/lib/content-status/types";
import { getImageUrl } from "@/lib/tmdb/client";
import { cn } from "@/lib/utils";

interface CalendarRowProps {
  title: TMDBContent;
  detail: string;
  onOpen: (title: TMDBContent) => void;
  watched?: boolean;
  children?: React.ReactNode;
}

/** A small poster, a title and one line about it, opening the details dialog. */
export function CalendarRow({
  title,
  detail,
  onOpen,
  watched = false,
  children,
}: CalendarRowProps) {
  const poster = getImageUrl(title.posterPath, "w154");

  return (
    <button
      type="button"
      onClick={() => onOpen(title)}
      className="group flex w-full min-w-0 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950"
    >
      <span
        className={cn(
          "relative h-[66px] w-11 flex-none overflow-hidden rounded-md bg-gray-700",
          watched && "opacity-60",
        )}
      >
        {poster ? (
          <Image
            src={poster}
            alt=""
            width={44}
            height={66}
            className="h-full w-full object-cover"
          />
        ) : (
          <Play className="absolute inset-0 m-auto h-5 w-5 text-gray-400" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "line-clamp-2 font-semibold transition-colors group-hover:text-red-400",
            watched ? "text-gray-400" : "text-gray-100",
          )}
        >
          {title.title}
        </span>
        <span className="block truncate text-sm text-gray-400">{detail}</span>
      </span>
      {watched ? (
        <span className="flex flex-none items-center gap-1 text-sm text-green-400">
          <Check className="h-4 w-4" aria-hidden />
          Watched
        </span>
      ) : (
        children && (
          <span className="flex flex-none flex-col items-end gap-1">
            {children}
          </span>
        )
      )}
    </button>
  );
}

export function EntryTags({ entry }: { entry: CalendarEntry }) {
  const tagClass = "gap-1 whitespace-nowrap";
  const iconClass = "h-3 w-3";

  if (entry.kind === "movie") {
    return entry.tags.map((tag) => (
      <Badge key={tag} variant="outline" size="sm" className={tagClass}>
        {tag === "inCinemas" ? (
          <>
            <Ticket className={iconClass} aria-hidden /> In Cinemas
          </>
        ) : (
          <>
            <Play className={iconClass} aria-hidden /> At Home
          </>
        )}
      </Badge>
    ));
  }

  if (entry.tag === "newSeason") {
    return (
      <Badge
        size="sm"
        className={cn(
          tagClass,
          "bg-gray-100 text-gray-900 shadow-none hover:bg-gray-100",
        )}
      >
        <Tv className={iconClass} aria-hidden /> New Season
      </Badge>
    );
  }
  if (entry.tag === "seasonFinale") {
    return (
      <Badge variant="outline" size="sm" className={tagClass}>
        Season Finale
      </Badge>
    );
  }
  return null;
}
