import Link from "next/link";

import { PosterImage } from "@/components/content/PosterImage";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

/** Left to right: the first poster in front, the rest spreading outwards. */
const FAN_ORDER = [4, 1, 0, 2, 3];

/** Closes a public list for signed-out visitors. */
export function StartYourOwnList({ posterPaths }: { posterPaths: string[] }) {
  const fan = FAN_ORDER.flatMap((i) => posterPaths[i] ?? []);

  return (
    <section className="mt-10 flex flex-col overflow-hidden rounded-2xl border border-gray-800 bg-gray-900 md:mt-14 lg:flex-row">
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col gap-6 px-6 pt-7 sm:px-10 sm:pt-10 lg:p-14 lg:pr-6",
          fan.length < 3 && "pb-7 sm:pb-10",
        )}
      >
        <div>
          <h2 className="max-w-[14em] text-[1.625rem] leading-tight font-bold text-balance text-white lg:text-4xl lg:leading-tight">
            Keep a list like this with your friends
          </h2>
          <p className="mt-2 text-gray-300 lg:mt-3">
            WatchThis is a shared movie and TV tracker.
          </p>
        </div>
        <Button className="sm:self-start" asChild>
          <Link href="/auth?mode=register&redirect=%2Flists">
            Create Your Own List
          </Link>
        </Button>
      </div>
      {fan.length >= 3 && (
        <div
          aria-hidden="true"
          className="relative isolate h-44 [--w:120px] lg:h-auto lg:min-h-68 lg:flex-[1.4] lg:[--w:168px]"
        >
          {fan.map((posterPath, i) => {
            const turn = i - (fan.length - 1) / 2;
            return (
              <div
                key={posterPath}
                className="absolute top-8 left-1/2 aspect-2/3 w-(--w) overflow-hidden rounded-xl bg-gray-700 shadow-xl ring-1 ring-gray-900 lg:top-16"
                style={{
                  transform: `translate(calc(var(--w) * ${turn * 0.5 - 0.5}), ${turn * turn * 9}px) rotate(${turn * 7}deg)`,
                  zIndex: 3 - Math.floor(Math.abs(turn)),
                }}
              >
                <PosterImage
                  posterPath={posterPath}
                  title=""
                  className="h-full w-full object-cover"
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
