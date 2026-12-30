// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runReleaseJob } from "@/lib/releases/job";

import { GET } from "./route";

vi.mock("@/lib/releases/job", () => ({ runReleaseJob: vi.fn() }));
vi.mock("@/lib/auth/api-middleware", async () => ({
  handleApiError: vi.fn(),
  withAuth: vi.fn(),
}));

const call = (authorization?: string) =>
  GET(
    new NextRequest("http://localhost/api/cron/releases", {
      headers: authorization ? { authorization } : {},
    }),
  );

describe("GET /api/cron/releases", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("runs the job for Vercel's bearer token", async () => {
    const summary = { refreshed: 3, failed: 0, leftOver: 0, reopened: 1 };
    vi.mocked(runReleaseJob).mockResolvedValue(summary);

    const response = await call("Bearer s3cret");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(summary);
  });

  it.each([[undefined], ["Bearer wrong!"], ["s3cret"], ["Bearer "]])(
    "refuses %s",
    async (authorization) => {
      expect((await call(authorization)).status).toBe(401);
      expect(runReleaseJob).not.toHaveBeenCalled();
    },
  );

  it("refuses everyone when no secret is configured", async () => {
    vi.stubEnv("CRON_SECRET", undefined);
    expect((await call("Bearer undefined")).status).toBe(401);
    expect(runReleaseJob).not.toHaveBeenCalled();
  });
});
