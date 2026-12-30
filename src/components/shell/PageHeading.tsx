import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

import { ClampedText } from "./ClampedText";

interface PageHeadingProps {
  title: string;
  back?: { href: string; label: string };
  /** A line of facts under the title. */
  meta?: React.ReactNode;
  description?: string | null;
  actions?: React.ReactNode;
  /** On a phone, gives the actions their own row, below the description. */
  stackActions?: boolean;
}

export function PageHeading({
  title,
  back,
  meta,
  description,
  actions,
  stackActions = false,
}: PageHeadingProps) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-auto items-start gap-1.5 sm:flex-1">
        {back && (
          <Button
            variant="ghost"
            size="icon"
            className="-ml-2.5 flex-none"
            asChild
          >
            <Link href={back.href} aria-label={back.label}>
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </Button>
        )}
        <div className="min-w-0">
          <h1 className="py-1 text-2xl font-bold break-words text-gray-100">
            {title}
          </h1>
          {meta}
        </div>
      </div>
      {description && (
        <div className={cn("order-2 w-full", back && "md:pl-9")}>
          <ClampedText key={description}>{description}</ClampedText>
        </div>
      )}
      {actions && (
        <div
          className={cn(
            "flex items-center gap-3",
            stackActions
              ? "order-3 w-full sm:order-1 sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none"
              : "order-1 flex-none",
          )}
        >
          {actions}
        </div>
      )}
    </div>
  );
}
