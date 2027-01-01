import { TopBar } from "@/components/shell/TopBar";
import { cn } from "@/lib/utils";

interface EntryPageProps {
  /** Beside the content from `md`, above it on phones. */
  posters?: React.ReactNode;
  homeHref?: string;
  className?: string;
  children: React.ReactNode;
}

/** The frame of the pages people arrive at: signing in, and opening an invite. */
export function EntryPage({
  posters,
  homeHref = "/",
  className,
  children,
}: EntryPageProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-[radial-gradient(300px_circle_at_0%_90px,rgba(239,68,68,0.12),transparent_70%),radial-gradient(300px_circle_at_100%_100%,rgba(249,115,22,0.07),transparent_70%)] md:bg-[radial-gradient(700px_circle_at_12%_20%,rgba(239,68,68,0.13),transparent_65%),radial-gradient(800px_circle_at_90%_85%,rgba(249,115,22,0.09),transparent_60%)]">
      <TopBar homeHref={homeHref} />
      <main className="mx-auto flex w-full max-w-[1080px] flex-1 flex-col gap-6 px-4 pt-6 pb-7 sm:px-6 md:flex-row md:items-center md:justify-center md:gap-10 md:px-8 md:py-10 lg:gap-20">
        {posters}
        <div className={cn("flex min-w-0 flex-col", className)}>{children}</div>
      </main>
    </div>
  );
}
