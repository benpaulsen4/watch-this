import Image from "next/image";
import Link from "next/link";

interface TopBarProps {
  /** Where the logo leads. */
  homeHref: string;
  center?: React.ReactNode;
  right?: React.ReactNode;
}

/** The bar across the top of the app. With no slots filled, just the logo. */
export function TopBar({ homeHref, center, right }: TopBarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-gray-800 bg-gray-900/50 backdrop-blur-sm">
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
