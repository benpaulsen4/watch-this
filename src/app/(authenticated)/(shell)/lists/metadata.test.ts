import { expect, it, vi } from "vitest";

import { metadata as archived } from "./archived/page";
import { metadata as lists } from "./page";

vi.mock("@/lib/db", () => ({}));
vi.mock("@/lib/lists/service", () => ({}));
vi.mock("@/components/lists/ListsClient", () => ({ default: () => null }));

// robots.txt allows /lists, so these pages have to keep themselves out of search.
it.each([
  ["lists", lists],
  ["archived lists", archived],
])("keeps %s out of search", (_page, metadata) => {
  expect(metadata.robots).toEqual({ index: false, follow: false });
});
