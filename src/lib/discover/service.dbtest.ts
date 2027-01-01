import { beforeEach, describe, expect, it } from "vitest";

import { db, userStreamingProviders } from "@/lib/db";
import { addUser, emptyDatabase } from "@/test/db/fixtures";

import { getSavedServices } from "./service";

describe("getSavedServices", () => {
  beforeEach(emptyDatabase);

  const save = (userId: string, providerId: number, region: string) =>
    db.insert(userStreamingProviders).values({ userId, providerId, region });

  it("returns only the user's own, for their current country", async () => {
    const userId = await addUser();
    await save(userId, 8, "AU");
    await save(userId, 337, "AU");
    await save(userId, 9, "US");
    await save(await addUser(), 350, "AU");

    const services = await getSavedServices({ id: userId, country: "au" });
    expect(services?.country).toBe("AU");
    expect(services?.ids.toSorted()).toEqual([337, 8]);
  });

  it("returns nothing with no country, or none saved for it", async () => {
    const userId = await addUser();
    await save(userId, 8, "AU");
    expect(await getSavedServices({ id: userId, country: null })).toBeUndefined();
    expect(await getSavedServices({ id: userId, country: "US" })).toBeUndefined();
  });
});
