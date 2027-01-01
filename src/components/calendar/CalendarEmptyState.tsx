import { Calendar, type LucideIcon, Search, Ticket, Tv } from "lucide-react";
import Link from "next/link";

import type { TypeFilterValue } from "@/components/content/TypeFilter";
import { Button } from "@/components/ui/Button";

const EMPTY: Record<
  TypeFilterValue,
  { icon: LucideIcon; heading: string; hint: string }
> = {
  all: {
    icon: Calendar,
    heading: "Nothing to look forward to",
    hint: "Give a show or movie a watch status and its release dates will appear here.",
  },
  tv: {
    icon: Tv,
    heading: "No episodes coming up",
    hint: "Give a show a watch status to see when its next episode airs.",
  },
  movie: {
    icon: Ticket,
    heading: "No movies coming up",
    hint: "Mark an unreleased movie as Planning to see when it arrives in cinemas and at home.",
  },
};

export function CalendarEmptyState({ kind }: { kind: TypeFilterValue }) {
  const { icon: Icon, heading, hint } = EMPTY[kind];
  return (
    <div className="flex flex-col items-center py-12 text-center">
      <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-gray-800">
        <Icon className="h-7 w-7 text-gray-400" aria-hidden />
      </span>
      <h2 className="mb-2 text-xl font-medium text-gray-100">{heading}</h2>
      <p className="mb-6 max-w-sm text-gray-400">{hint}</p>
      <Button asChild>
        <Link href="/search">
          <Search className="mr-2 h-4 w-4" />
          Discover Content
        </Link>
      </Button>
    </div>
  );
}
