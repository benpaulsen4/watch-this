import { authedRoute } from "@/lib/api/route";
import * as calendarApi from "@/lib/calendar/contract";
import { getCalendar } from "@/lib/calendar/service";

// GET /api/calendar - Release dates for everything the user follows
export const GET = authedRoute(calendarApi.getCalendar, {}, ({ user }) =>
  getCalendar(user),
);
