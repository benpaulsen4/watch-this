import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PosterGrid } from "@/components/content/PosterGrid";
import { ListFilters } from "@/components/lists/ListFilters";
import ListHeader from "@/components/lists/ListHeader";
import ListItems from "@/components/lists/ListItems";
import ListRecommendations from "@/components/lists/ListRecommendations";
import { PublicListHeader } from "@/components/lists/PublicListHeader";
import { WatchStatusEnum } from "@/lib/db/schema";
import { isMemberList } from "@/lib/lists/access";
import { getList } from "@/lib/lists/service";

import { requireUser } from "../../../requireUser";

interface ListDetailsPageProps {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<{
    watchStatus?: string | string[];
    sortOrder?: string;
  }>;
}

export default async function ListDetailsPage({
  params,
  searchParams,
}: ListDetailsPageProps) {
  const { id } = await params;
  const { watchStatus: watchStatusParam, sortOrder: sortOrderParam } =
    await searchParams;

  const user = await requireUser(`/lists/${id}`);

  const list = await getList(user.id, id);

  if (list === "notFound") return notFound();

  // Parse filters
  const validStatuses = [
    "planning",
    "watching",
    "paused",
    "completed",
    "dropped",
    "none",
  ];
  const rawStatuses = Array.isArray(watchStatusParam)
    ? watchStatusParam
    : [watchStatusParam];
  const watchStatus = rawStatuses.filter(
    (s) => s && validStatuses.includes(s),
  ) as (WatchStatusEnum | "none")[];

  const sortOrder =
    sortOrderParam === "descending" ? "descending" : "ascending";

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {isMemberList(list) ? (
        <ListHeader initialList={list} />
      ) : (
        <PublicListHeader list={list} />
      )}

      <ListFilters listType={list.listType} />

      <Suspense
        key={JSON.stringify({ watchStatus, sortOrder })}
        fallback={
          <PosterGrid
            skeletonCount={Math.max(1, Math.min(list.itemCount || 12, 12))}
          />
        }
      >
        <ListItems
          listId={id}
          watchStatus={watchStatus}
          sortOrder={sortOrder}
        />
      </Suspense>

      {isMemberList(list) && !list.isArchived && (
        <Suspense
          fallback={
            <div className="mt-12">
              <h2 className="text-xl font-semibold text-gray-100 mb-6">
                Recommended
              </h2>
              <PosterGrid skeletonCount={6} />
            </div>
          }
        >
          <ListRecommendations listId={id} />
        </Suspense>
      )}
    </main>
  );
}
