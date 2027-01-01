import { redirect } from "next/navigation";
import { describe, expect, it, vi } from "vitest";

import { getCurrentUser } from "@/lib/auth/webauthn";

import AuthPage from "./page";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "session-token" }) }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/webauthn", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/components/auth/AuthPageClient", () => ({ default: () => null }));

describe("AuthPage when already signed in", () => {
  it.each([
    ["/invite/abc", "/invite/abc"],
    ["https://evil.example", "/dashboard"],
  ])("with redirect=%s goes to %s", async (value, expected) => {
    vi.mocked(getCurrentUser).mockResolvedValue({ id: "u1" } as never);

    await AuthPage({ searchParams: Promise.resolve({ redirect: value }) });

    expect(redirect).toHaveBeenCalledWith(expected);
  });
});
