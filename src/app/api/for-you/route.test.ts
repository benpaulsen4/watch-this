// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { getForYou } from "@/lib/for-you/service";
import { updateRecommendations } from "@/lib/recommendations/for-user";

import { POST } from "./recommendations/route";
import { GET } from "./route";

const user = { id: "user-1", timezone: "UTC" };

vi.mock("@/lib/auth/webauthn", () => ({
  getCurrentUser: vi.fn(async (token?: string) =>
    token === "valid" ? user : null,
  ),
}));
vi.mock("@/lib/for-you/service", () => ({ getForYou: vi.fn() }));
vi.mock("@/lib/recommendations/for-user", () => ({
  updateRecommendations: vi.fn(),
}));

const request = (cookie = "") =>
  new NextRequest("http://localhost/api/for-you", { headers: { cookie } });

describe("GET /api/for-you", () => {
  it("returns the signed-in user's grid", async () => {
    vi.mocked(getForYou).mockResolvedValue({ items: [] } as any);

    const response = await GET(request("session=valid"));
    expect(await response.json()).toEqual({ items: [] });
    expect(getForYou).toHaveBeenCalledWith(user);
  });

  it("returns 401 without a session", async () => {
    expect((await GET(request())).status).toBe(401);
  });
});

describe("POST /api/for-you/recommendations", () => {
  it("says whether the user's recommendations were updated", async () => {
    vi.mocked(updateRecommendations).mockResolvedValue(true);

    const response = await POST(request("session=valid"));
    expect(await response.json()).toEqual({ updated: true });
    expect(updateRecommendations).toHaveBeenCalledWith("user-1");
  });

  it("returns 401 without a session", async () => {
    expect((await POST(request())).status).toBe(401);
  });
});
