import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/Button";

interface PageHeaderProps {
  title: string;
  backLinkHref: string;
  /** Accessible name for the icon-only back link, e.g. "Back to home". */
  backLinkLabel: string;
}

/** The Help Center's bar. Signed-in pages use AppShell and PageHeading. */
export function PageHeader({
  title,
  backLinkHref,
  backLinkLabel,
}: PageHeaderProps) {
  return (
    <header className="border-b border-gray-800 bg-gray-900/50 backdrop-blur-sm sticky top-0 z-50">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:gap-4 sm:px-6 lg:px-8">
        <Button variant="ghost" size="icon" asChild>
          <Link href={backLinkHref} aria-label={backLinkLabel}>
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <h1 className="truncate text-xl font-bold text-gray-100">{title}</h1>
      </div>
    </header>
  );
}
