// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { routeContext } from "@/test/route-context";

const { acceptInvite } = vi.hoisted(() => ({ acceptInvite: vi.fn() }));

vi.mock("@/lib/auth/webauthn", () => ({
  getCurrentUser: vi.fn(async (token?: string) =>
    token === "valid" ? { id: "u1" } : null,
  ),
}));
vi.mock("@/lib/lists/invites", () => ({ acceptInvite }));

const { POST } = await import("./route");

const accept = (cookie: string) =>
  POST(
    new NextRequest("http://localhost/api/invites/tok/accept", {
      method: "POST",
      headers: { cookie },
    }),
    routeContext({ token: "tok" }),
  );

describe("POST /api/invites/[token]/accept", () => {
  it("joins the signed-in person", async () => {
    acceptInvite.mockResolvedValue({ listId: "l1" });
    const response = await accept("session=valid");
    await expect(response.json()).resolves.toEqual({ listId: "l1" });
    expect(acceptInvite).toHaveBeenCalledWith("u1", "tok");
  });

  it("answers 404 when the link does not work", async () => {
    acceptInvite.mockResolvedValue("invalid");
    const response = await accept("session=valid");
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: "This invite no longer works",
      code: "invalid",
    });
  });

  it("needs a session", async () => {
    expect((await accept("")).status).toBe(401);
    expect(acceptInvite).not.toHaveBeenCalled();
  });
});
