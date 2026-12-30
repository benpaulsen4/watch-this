import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { z } from "zod";

import { PosterGrid } from "@/components/content/PosterGrid";
import { ListFilters } from "@/components/lists/ListFilters";
import ListHeader from "@/components/lists/ListHeader";
import ListItems from "@/components/lists/ListItems";
import ListRecommendations from "@/components/lists/ListRecommendations";
import { PublicListHeader } from "@/components/lists/PublicListHeader";
import { NavSelection } from "@/components/shell/NavSelection";
import { getSessionUser } from "@/lib/auth/session-user";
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

/** Shared by the page and its metadata, so one render reads the list once. */
const loadList = cache(async (id: string) => {
  // Postgres throws on a malformed id, which would show the error page.
  if (!z.uuid().safeParse(id).success) return "notFound";

  const user = await getSessionUser();
  return getList(user?.id ?? null, id);
});

// A private list's name never goes in here, even for its members.
export async function generateMetadata({
  params,
}: Pick<ListDetailsPageProps, "params">): Promise<Metadata> {
  const { id } = await params;
  const robots = { index: false, follow: false };

  const list = await loadList(id);
  if (list === "notFound" || (isMemberList(list) && !list.isPublic)) {
    return { robots };
  }

  const title = `${list.name} | WatchThis`;
  const description = `A list by ${list.ownerUsername} • ${list.itemCount} ${
    list.itemCount === 1 ? "item" : "items"
  }`;
  // Replacing openGraph drops the site's image, so it is named again.
  const images = "/opengraph-image";
  return {
    title,
    description,
    robots,
    openGraph: {
      title,
      description,
      images,
      siteName: "WatchThis",
      type: "website",
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function ListDetailsPage({
  params,
  searchParams,
}: ListDetailsPageProps) {
  const { id } = await params;
  const { watchStatus: watchStatusParam, sortOrder: sortOrderParam } =
    await searchParams;

  const list = await loadList(id);

  if (list === "notFound") {
    // Signing in might give access. Private and unknown lists look the same.
    await requireUser(`/lists/${id}`);
    notFound();
  }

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
        <>
          {/* It is not one of their lists. */}
          <NavSelection selected={null} />
          <PublicListHeader list={list} />
        </>
      )}

      <ListFilters
        listType={list.listType}
        showStatus={list.access !== "anonymous"}
      />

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
          access={list.access}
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
