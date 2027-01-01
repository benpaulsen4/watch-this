// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { getCalendar } from "@/lib/calendar/service";

import { GET } from "./route";

const user = { id: "user-1", timezone: "UTC", country: "AU" };

vi.mock("@/lib/auth/webauthn", () => ({
  getCurrentUser: vi.fn(async (token?: string) =>
    token === "valid" ? user : null,
  ),
}));
vi.mock("@/lib/calendar/service", () => ({ getCalendar: vi.fn() }));

const get = (cookie = "") =>
  GET(
    new NextRequest("http://localhost/api/calendar", { headers: { cookie } }),
  );

describe("GET /api/calendar", () => {
  it("returns the signed-in user's calendar", async () => {
    vi.mocked(getCalendar).mockResolvedValue({ pending: 0 } as any);

    const response = await get("session=valid");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ pending: 0 });
    expect(getCalendar).toHaveBeenCalledWith(user);
  });

  it("returns 401 without a session", async () => {
    expect((await get()).status).toBe(401);
    expect(getCalendar).not.toHaveBeenCalled();
  });
});
