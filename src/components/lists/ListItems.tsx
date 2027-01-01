import { Film, Plus } from "lucide-react";
import Link from "next/link";

import { PosterGrid } from "@/components/content/PosterGrid";
import { Button } from "@/components/ui/Button";
import { getSessionUser } from "@/lib/auth/session-user";
import { WatchStatusEnum } from "@/lib/db/schema";
import type { ListAccess } from "@/lib/lists/access";
import { getListItems } from "@/lib/lists/service";

import { ListItemWrapper } from "./ListItemWrapper";
import { StartYourOwnList } from "./StartYourOwnList";

interface ListItemsProps {
  listId: string;
  access: ListAccess;
  watchStatus?: (WatchStatusEnum | "none")[];
  sortOrder?: "ascending" | "descending";
}

export default async function ListItems({
  listId,
  access,
  watchStatus,
  sortOrder,
}: ListItemsProps) {
  const user = await getSessionUser();

  const response = await getListItems(
    user?.id ?? null,
    listId,
    watchStatus,
    sortOrder,
  );

  if (response === "notFound") {
    return (
      <div className="text-center text-red-500 py-8">Error loading items</div>
    );
  }

  const { items } = response;

  return (
    <>
      {items.length === 0 ? (
        <EmptyList canAdd={access === "owner" || access === "collaborator"} />
      ) : (
        <PosterGrid>
          {items.map((item, index) => {
            const { listItemId: _, createdAt, ...contentData } = item;
            return (
              <ListItemWrapper
                key={`${item.contentType}:${item.tmdbId}`}
                content={contentData}
                addedDate={createdAt}
                showAddedDate={true}
                currentListId={listId}
                readOnly={access === "anonymous"}
                openFromUrl
                className="card-in"
                style={{ "--i": index } as React.CSSProperties}
              />
            );
          })}
        </PosterGrid>
      )}
      {access === "anonymous" && (
        <StartYourOwnList
          posterPaths={items.flatMap(({ posterPath }) => posterPath ?? [])}
        />
      )}
    </>
  );
}

function EmptyList({ canAdd }: { canAdd: boolean }) {
  const Icon = canAdd ? Plus : Film;
  return (
    <div className="text-center py-12">
      <div className="w-16 h-16 bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-4">
        <Icon aria-hidden="true" className="h-8 w-8 text-gray-600" />
      </div>
      <h3 className="text-xl font-medium text-gray-300 mb-2">
        {canAdd ? "No content found" : "Nothing here"}
      </h3>
      {canAdd && (
        <>
          <p className="text-gray-500 mb-6">
            Try adjusting your filters or add more content
          </p>
          <Button asChild>
            <Link href="/search">
              <Plus className="h-4 w-4 mr-2" />
              Add Content
            </Link>
          </Button>
        </>
      )}
    </div>
  );
}
