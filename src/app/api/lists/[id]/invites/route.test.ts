// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { routeContext } from "@/test/route-context";

const service = vi.hoisted(() => ({
  listInvites: vi.fn(),
  createInvite: vi.fn(),
  revokeInvite: vi.fn(),
}));

vi.mock("@/lib/auth/webauthn", () => ({
  getCurrentUser: vi.fn(async (token?: string) =>
    token === "valid" ? { id: "owner-1" } : null,
  ),
}));
vi.mock("@/lib/lists/invites", () => service);

const collection = await import("./route");
const single = await import("./[inviteId]/route");

const LIST_ID = "6f1c2a7e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
const INVITE_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const URL = `http://localhost/api/lists/${LIST_ID}/invites`;
const context = routeContext({ id: LIST_ID });

function request(method: string, body?: unknown, cookie = "session=valid") {
  return new NextRequest(URL, {
    method,
    headers: { cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("/api/lists/[id]/invites", () => {
  beforeEach(() => {
    service.createInvite.mockResolvedValue({ invite: { id: INVITE_ID } });
  });

  it("creates a link", async () => {
    const body = { permissionLevel: "viewer", maxUses: 25 };
    const response = await collection.POST(request("POST", body), context);
    expect(response.status).toBe(201);
    expect(service.createInvite).toHaveBeenCalledWith("owner-1", LIST_ID, body);
  });

  it.each([
    [{ permissionLevel: "viewer", maxUses: 0 }],
    [{ permissionLevel: "viewer", maxUses: 26 }],
    [{ permissionLevel: "viewer", maxUses: 1.5 }],
    [{ permissionLevel: "viewer" }],
    [{ permissionLevel: "owner", maxUses: 1 }],
  ])("rejects %j", async (body) => {
    const response = await collection.POST(request("POST", body), context);
    expect(response.status).toBe(400);
    expect(service.createInvite).not.toHaveBeenCalled();
  });

  it("needs a session", async () => {
    const response = await collection.GET(request("GET", undefined, ""), context);
    expect(response.status).toBe(401);
  });

  it("maps a refusal to 403", async () => {
    service.listInvites.mockResolvedValue("forbidden");
    const response = await collection.GET(request("GET"), context);
    expect(response.status).toBe(403);
  });

  it("revokes using both ids from the path", async () => {
    service.revokeInvite.mockResolvedValue({ message: "Invite link revoked" });
    const response = await single.DELETE(
      request("DELETE"),
      routeContext({ id: LIST_ID, inviteId: INVITE_ID }),
    );
    expect(response.status).toBe(200);
    expect(service.revokeInvite).toHaveBeenCalledWith(
      "owner-1",
      LIST_ID,
      INVITE_ID,
    );
  });
});
