import { storageStatePath } from "../support/auth";
import { expect, test } from "../support/test";

// Read-only: the back gesture closes the content details modal and stays on the page.

test.use({ storageState: storageStatePath("e2e_ava") });

test("going back closes the details modal without leaving the page", async ({
  page,
}) => {
  await page.goto("/dashboard");
  const card = page.getByRole("button", { name: /, (movie|TV show)$/ }).first();
  await card.click();
  await expect(page.getByRole("tab", { name: "Overview" })).toBeVisible();

  await page.goBack();

  await expect(page.getByRole("tab", { name: "Overview" })).toBeHidden();
  await expect(page).toHaveURL(/\/dashboard$/);
});
