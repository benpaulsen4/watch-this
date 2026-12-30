import { ActivityTimelineClient } from "@/components/activity/ActivityTimelineClient";
import { PageHeading } from "@/components/shell/PageHeading";

import { requireUser } from "../../requireUser";

export default async function ActivityPage() {
  await requireUser("/activity");

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeading
        title="Activity Timeline"
        back={{ href: "/dashboard", label: "Back to home" }}
      />
      <ActivityTimelineClient />
    </main>
  );
}
