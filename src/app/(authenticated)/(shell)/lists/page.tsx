import type { Metadata } from "next";

import ListsClient from "@/components/lists/ListsClient";
import { listLists } from "@/lib/lists/service";

import { requireUser } from "../../requireUser";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function ListsPage() {
  const user = await requireUser("/lists");

  const listsWithPosters = await listLists(user.id);

  return <ListsClient initialLists={listsWithPosters} />;
}
