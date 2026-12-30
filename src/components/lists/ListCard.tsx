"use client";

import { Globe, Popcorn, RefreshCw, Users } from "lucide-react";
import Image from "next/image";
import { forwardRef, useId, useState } from "react";
import { usePress } from "react-aria";

import type { ListListsResponse } from "@/lib/lists/types";
import { getImageUrl } from "@/lib/tmdb/client";
import { cn } from "@/lib/utils";

export interface ListCardProps {
  list: ListListsResponse;
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

const MAX_POSTERS = 4;

const TYPE_LABEL: Record<string, string> = {
  mixed: "Mixed",
  movies: "Movies",
  tv: "TV Shows",
};

function Poster({ path }: { path: string }) {
  const [isLoaded, setIsLoaded] = useState(false);
  return (
    <div
      className={cn(
        "relative aspect-2/3 w-[calc((100%-6px)/4)] flex-none bg-gray-700",
        !isLoaded && "animate-pulse",
      )}
    >
      <Image
        src={getImageUrl(path, "w342")!}
        alt=""
        fill
        sizes="(min-width: 1024px) 100px, (min-width: 768px) 13vw, 25vw"
        onLoad={() => setIsLoaded(true)}
        className={cn(
          "object-cover transition-opacity duration-200",
          isLoaded ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}

function Artwork({ posterPaths }: { posterPaths: string[] }) {
  if (posterPaths.length === 0) {
    return (
      <div className="flex aspect-8/3 flex-col items-center justify-center gap-2 rounded-xl bg-gray-900 text-sm text-gray-400 ring-1 ring-gray-800">
        <Popcorn className="h-7 w-7" />
        Nothing here
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-xl bg-gray-950 ring-1 ring-gray-800">
      {posterPaths.length < MAX_POSTERS && (
        <div
          aria-hidden="true"
          data-testid="poster-backdrop"
          className="absolute inset-0 flex scale-125 blur-2xl brightness-50"
        >
          {posterPaths.map((path) => (
            <div key={path} className="relative flex-1">
              <Image
                src={getImageUrl(path, "w342")!}
                alt=""
                fill
                sizes="100px"
                className="object-cover"
              />
            </div>
          ))}
        </div>
      )}
      <div className="relative flex justify-center gap-0.5">
        {posterPaths.map((path) => (
          <Poster key={path} path={path} />
        ))}
      </div>
    </div>
  );
}

export const ListCard = forwardRef<HTMLDivElement, ListCardProps>(
  ({ list, onClick, className, style }, ref) => {
    const { pressProps } = usePress({ onPress: onClick, isDisabled: !onClick });
    const factsId = useId();

    return (
      <div
        ref={ref}
        {...(onClick && {
          ...pressProps,
          role: "button",
          tabIndex: 0,
          "aria-label": `Open list ${list.name}`,
          "aria-describedby": factsId,
        })}
        className={cn(
          "min-w-0 rounded-xl",
          onClick &&
            "group cursor-pointer transition-transform hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950",
          className,
        )}
        style={style}
      >
        <Artwork posterPaths={(list.posterPaths ?? []).slice(0, MAX_POSTERS)} />

        <h3 className="mt-3 truncate font-semibold text-gray-100 transition-colors group-hover:text-red-400">
          {list.name}
        </h3>
        <div
          id={factsId}
          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-gray-400"
        >
          <span className="whitespace-nowrap">
            {TYPE_LABEL[list.listType]} · {list.itemCount}{" "}
            {list.itemCount === 1 ? "item" : "items"}
          </span>
          <span className="flex items-center gap-3">
            {list.isPublic && (
              <span className="flex items-center gap-1">
                <Globe aria-hidden="true" className="h-3.5 w-3.5" />
                Public
              </span>
            )}
            {list.syncWatchStatus && (
              <span className="flex items-center gap-1">
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                Sync
              </span>
            )}
            {list.collaborators > 0 && (
              <span className="flex items-center gap-1">
                <Users aria-hidden="true" className="h-3.5 w-3.5" />
                {list.collaborators}
                <span className="sr-only">
                  {list.collaborators === 1 ? "collaborator" : "collaborators"}
                </span>
              </span>
            )}
          </span>
        </div>
      </div>
    );
  },
);

ListCard.displayName = "ListCard";
