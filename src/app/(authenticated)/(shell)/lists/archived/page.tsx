import type { Metadata } from "next";

import ListsClient from "@/components/lists/ListsClient";
import { listArchivedLists } from "@/lib/lists/service";

import { requireUser } from "../../../requireUser";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function ArchivedListsPage() {
  const user = await requireUser("/lists/archived");

  const listsWithPosters = await listArchivedLists(user.id);

  return (
    <ListsClient
      initialLists={listsWithPosters}
      title="Archived Lists"
      isArchivedView={true}
    />
  );
}
