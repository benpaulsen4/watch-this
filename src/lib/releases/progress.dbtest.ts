import { beforeEach, describe, expect, it } from "vitest";

import { addEpisode, addUser, emptyDatabase, tick } from "@/test/db/fixtures";

import { getEpisodeProgress } from "./progress";

describe("getEpisodeProgress", () => {
  beforeEach(emptyDatabase);

  it("pairs each show's episodes with the user's own ticks", async () => {
    const user = await addUser();
    await addEpisode(1, 1, 1, "2027-01-01");
    await addEpisode(1, 1, 2, "2027-01-08");
    await addEpisode(1, 0, 1, "2027-01-08");
    await addEpisode(2, 1, 1, "2027-01-01");
    await tick(user, 1, 1, 1);
    await tick(await addUser(), 1, 1, 2);

    const progress = await getEpisodeProgress(user, [1]);

    expect([...progress.keys()]).toEqual([1]);
    expect(progress.get(1)).toHaveLength(2);
    expect(progress.get(1)).toEqual(
      expect.arrayContaining([
        { airDate: "2027-01-01", watched: true },
        { airDate: "2027-01-08", watched: false },
      ]),
    );
  });
});
