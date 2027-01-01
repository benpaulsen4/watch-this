import { CalendarClient } from "@/components/calendar/CalendarClient";

import { requireUser } from "../../requireUser";

export default async function CalendarPage() {
  await requireUser("/calendar");

  return <CalendarClient />;
}
