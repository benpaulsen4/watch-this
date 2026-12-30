import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSessionUser } from "@/lib/auth/session-user";

import ShellLayout from "./layout";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session-user", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/components/shell/AppShell", () => ({ AppShell: () => null }));

describe("ShellLayout", () => {
  beforeEach(() => vi.clearAllMocks());

  it("hands the shell the user, narrowed to what clients may see", async () => {
    (getSessionUser as any).mockResolvedValue({
      id: "u1",
      username: "alice",
      profilePictureUrl: null,
      timezone: "UTC",
      tokenVersion: 3,
      createdAt: new Date("2024-01-01T00:00:00.000Z"),
      shareStatsWithCollaborators: true,
    });

    const shell = await ShellLayout({ children: "Page" });

    expect(shell.props.user).toMatchObject({ id: "u1", username: "alice" });
    expect(shell.props.user).not.toHaveProperty("tokenVersion");
    expect(shell.props.children).toBe("Page");
  });

  it("renders signed out instead of redirecting", async () => {
    (getSessionUser as any).mockResolvedValue(null);

    const shell = await ShellLayout({ children: "Page" });

    expect(shell.props.user).toBeNull();
    expect(redirect).not.toHaveBeenCalled();
  });
});
