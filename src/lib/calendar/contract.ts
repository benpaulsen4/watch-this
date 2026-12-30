import { defineContract, type } from "../api/contract";
import type { CalendarResponse } from "./types";

export const getCalendar = defineContract({
  method: "GET",
  path: "/api/calendar",
  label: "Get release calendar",
  response: type<CalendarResponse>(),
});
