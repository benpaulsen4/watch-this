import { FileStack, User } from "lucide-react";

import { PageHeading } from "@/components/shell/PageHeading";
import type { PublicList } from "@/lib/lists/types";

/** The heading of a public list, for people who are not members of it. */
export function PublicListHeader({ list }: { list: PublicList }) {
  return (
    <PageHeading
      title={list.name}
      meta={
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-gray-400">
          <span className="flex min-w-0 items-center gap-1.5">
            <User aria-hidden="true" className="h-3.5 w-3.5 flex-none" />
            <span className="truncate">{list.ownerUsername}</span>
          </span>
          <span aria-hidden="true">•</span>
          <span className="flex items-center gap-1.5">
            <FileStack aria-hidden="true" className="h-3.5 w-3.5" />
            {list.itemCount} {list.itemCount === 1 ? "item" : "items"}
          </span>
        </p>
      }
      description={list.description}
    />
  );
}
