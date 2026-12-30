import { afterEach, describe, expect, it, vi } from "vitest";

import { getCurrentSession } from "./client";

function answer(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(body, { status })),
  );
}

describe("getCurrentSession", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the session when there is one", async () => {
    answer(200, { user: { id: "u1", username: "alice" } });

    await expect(getCurrentSession()).resolves.toEqual({
      user: { id: "u1", username: "alice" },
    });
  });

  it.each(["unauthenticated", "invalidSession"])(
    "returns null when the server answers %s",
    async (code) => {
      answer(401, { error: "Authentication required", code });

      await expect(getCurrentSession()).resolves.toBeNull();
    },
  );

  it.each([429, 500])("rethrows a %i", async (status) => {
    answer(status, { error: "Nope" });

    await expect(getCurrentSession()).rejects.toMatchObject({ status });
  });

  it("rethrows a request that never got an answer", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));

    await expect(getCurrentSession()).rejects.toThrow();
  });
});
