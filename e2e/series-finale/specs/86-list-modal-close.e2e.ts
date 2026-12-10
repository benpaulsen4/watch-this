import { storageStatePath } from "../support/auth";
import { psql } from "../support/db";
import { expect, test } from "../support/test";

// Removing a card from the list it is shown on, from its details modal, then
// closing the modal with X takes the card off the grid (mutating: deletes one
// of ava's Couch Crew items, then puts the exact row back).

const AVA = "e2e_ava";
const LIST = "Couch Crew";

test.use({ storageState: storageStatePath(AVA) });

function listId(): string {
  return psql(
    "select l.id from lists l join users u on u.id = l.owner_id where u.username = :'u' and l.name = :'n';",
    { u: AVA, n: LIST },
  );
}

function listRows(id: string): string {
  return psql("select coalesce(json_agg(li order by li.id), '[]') from list_items li where li.list_id = :'id';", { id });
}

function restoreRows(rows: string): void {
  psql(
    `insert into list_items
     select * from json_populate_recordset(null::list_items, :'rows'::json)
     on conflict do nothing;`,
    { rows },
  );
}

test("closing the details modal after removing a card from this list drops it from the grid", async ({ page }) => {
  const id = listId();
  expect(id).not.toBe("");
  const rows = listRows(id);

  try {
    await page.goto(`/lists/${id}`);
    await page.waitForLoadState("networkidle");
    // Registered after hydration like Next's router listener: the close's own pop must not reach it.
    await page.evaluate(() => {
      (window as unknown as { latePops: number }).latePops = 0;
      window.addEventListener("popstate", () => (window as unknown as { latePops: number }).latePops++);
    });
    const card = page.getByRole("button", { name: /, (movie|TV show)$/ }).first();
    const label = (await card.getAttribute("aria-label"))!;
    const sameCard = page.getByRole("button", { name: label, exact: true });
    await expect(sameCard).toHaveCount(1);

    await card.click();
    await page.getByRole("tab", { name: "Lists" }).click();
    const listRow = page.locator("div.border").filter({ has: page.getByRole("heading", { name: LIST, exact: true }) });
    const removed = page.waitForResponse(
      (response) => response.request().method() === "DELETE" && response.url().includes(`/api/lists/${id}/items/`),
    );
    await listRow.getByRole("button", { name: /Remove/ }).click();
    expect((await removed).ok()).toBe(true);
    await expect(listRow.getByRole("button", { name: /Add/ })).toBeVisible();

    // Hold the refresh's RSC response so the close's history.back() lands while it is in flight.
    await page.route("**/*", async (route) => {
      if (route.request().headers()["rsc"]) await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });

    // The close button has no accessible name; its X icon identifies it.
    await page.locator("button:has(svg.lucide-x)").click();

    await expect(page.getByRole("tab", { name: "Lists" })).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/lists/${id}$`));
    await expect(sameCard).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { latePops: number }).latePops)).toBe(0);
  } finally {
    restoreRows(rows);
  }
  expect(listRows(id)).toBe(rows);
});
