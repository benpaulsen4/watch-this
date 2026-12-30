"use client";

import Image from "next/image";
import Link from "next/link";

import { useHiddenOnScroll } from "@/hooks/useHiddenOnScroll";
import { cn } from "@/lib/utils";

/** The look of the bars: page content shows through, blurred enough to read over. */
export const BAR = "border-gray-800 bg-gray-900/80 backdrop-blur-md";

interface TopBarProps {
  /** Where the logo leads. */
  homeHref: string;
  center?: React.ReactNode;
  right?: React.ReactNode;
}

/**
 * The bar across the top of the app. With no slots filled, just the logo. Below
 * `md`, where it does not hold the navigation, it makes way for the page.
 */
export function TopBar({ homeHref, center, right }: TopBarProps) {
  const hidden = useHiddenOnScroll();

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b transition-transform duration-200 motion-reduce:transition-none",
        BAR,
        // Keyboard focus on a hidden link brings the bar back.
        hidden && "max-md:not-has-focus-visible:-translate-y-full",
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-1">
          <Link
            href={homeHref}
            className="rounded-md focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none"
          >
            <Image
              src="/logo-master.svg"
              alt="WatchThis"
              width={179}
              height={50}
            />
          </Link>
        </div>
        {center}
        <div className="flex flex-1 justify-end">{right}</div>
      </div>
    </header>
  );
}
