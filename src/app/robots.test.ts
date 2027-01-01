import { expect, it } from "vitest";

import robots from "./robots";

// A crawler that may not load a page never sees that page's noindex.
it("lets crawlers load public lists", () => {
  const [rules] = [robots().rules].flat();
  expect(rules!.disallow).toContain("/dashboard");
  expect(rules!.disallow).not.toContain("/lists");
});
