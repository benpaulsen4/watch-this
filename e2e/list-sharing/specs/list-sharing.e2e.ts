import { type Browser, expect, type Page, test } from "@playwright/test";

import { E2E_BASE_URL } from "../../series-finale/env/test-env";
import { enableVirtualAuthenticator, registerViaUi } from "../../series-finale/support/auth";

/** Someone with their own cookies, and an authenticator to make a passkey with. */
async function newVisitor(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await enableVirtualAuthenticator(page);
  return page;
}

/** The page's own heading: a list's card on /lists also has one with its name. */
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });

const deadInvite = (page: Page) => heading(page, "This invite no longer works");

/** The list page's member controls, including the empty list's Add Content link. */
function listControls(page: Page) {
  const main = page.getByRole("main");
  return {
    share: main.getByRole("button", { name: "Share", exact: true }),
    settings: main.getByRole("button", { name: "Settings", exact: true }),
    addContent: main
      .getByRole("button", { name: "Add Content" })
      .or(main.getByRole("link", { name: "Add Content" })),
  };
}

test("an owner shares a list, someone joins it and leaves", async ({ browser }) => {
  // Unique, so a second run against the same database still registers.
  const run = Date.now().toString(36);
  const ownerName = `owner_${run}`;
  const listName = `Shared ${run}`;

  const owner = await newVisitor(browser);
  const stranger = await newVisitor(browser);
  const joiner = await newVisitor(browser);
  const latecomer = await newVisitor(browser);
  const dialog = owner.getByRole("dialog");
  let listPath = "";
  let inviteUrl = "";

  await test.step("the owner registers and creates a list", async () => {
    await registerViaUi(owner, ownerName);
    await owner.goto("/lists");
    await owner.getByRole("button", { name: "Create Your First List" }).click();
    await dialog.getByRole("textbox", { name: "List Name" }).fill(listName);
    await dialog.getByRole("button", { name: "Create", exact: true }).click();
    await owner.getByRole("button", { name: `Open list ${listName}` }).click();
    await expect(owner).toHaveURL(/\/lists\/[0-9a-f-]{36}$/);
    await expect(heading(owner, listName)).toBeVisible();
    listPath = new URL(owner.url()).pathname;
  });

  await test.step("a signed-out visitor to the private list is sent to sign in", async () => {
    await stranger.goto(listPath);
    await expect(stranger).toHaveURL(`/auth?redirect=${encodeURIComponent(listPath)}`);
    await expect(heading(stranger, listName)).toHaveCount(0);
  });

  await test.step("the owner makes a single-use link", async () => {
    await listControls(owner).share.click();
    await dialog.getByRole("button", { name: "Create an Invite Link" }).click();
    await expect(dialog.getByText("Single use")).toBeVisible();
    await dialog.getByRole("button", { name: "Create Link" }).click();
    const link = dialog.getByRole("textbox", { name: "Invite link" });
    await expect(link).toHaveValue(new RegExp(`^${E2E_BASE_URL}/invite/[\\w-]{22}$`));
    inviteUrl = await link.inputValue();
    await expect(dialog.getByRole("status")).toHaveText("Not used yet");
  });

  await test.step("a second person opens the link while it still works", async () => {
    await registerViaUi(latecomer, `late_${run}`);
    await latecomer.goto(inviteUrl);
    await expect(latecomer.getByRole("button", { name: "Join List" })).toBeEnabled();
  });

  await test.step("a signed-out person creates an account from the link and joins", async () => {
    await joiner.goto(inviteUrl);
    await expect(heading(joiner, listName)).toBeVisible();
    await joiner.getByRole("link", { name: "Create Account to Join" }).click();
    await expect(joiner.getByText(`Joining ${ownerName}'s list`)).toBeVisible();
    await joiner.getByRole("textbox", { name: "Username" }).fill(`joiner_${run}`);
    await joiner.getByRole("button", { name: "Create Account with Passkey" }).click();
    await expect(joiner).toHaveURL(inviteUrl);
    await joiner.getByRole("button", { name: "Join List" }).click();
    await expect(joiner).toHaveURL(listPath);
    await expect(heading(joiner, listName)).toBeVisible();
  });

  await test.step("the owner's open dialog shows that they joined", async () => {
    await expect(dialog.getByRole("status")).toHaveText("1 of 1 joined");
  });

  await test.step("the used link lets nobody else in", async () => {
    // Loaded before the link was used, so only the server can refuse this.
    await latecomer.getByRole("button", { name: "Join List" }).click();
    await expect(deadInvite(latecomer)).toBeVisible();

    const another = await newVisitor(browser);
    await another.goto(inviteUrl);
    await expect(deadInvite(another)).toBeVisible();
    await expect(another.getByRole("link", { name: "Create Account to Join" })).toHaveCount(0);
  });

  await test.step("the owner turns the public link on", async () => {
    await dialog.getByRole("button", { name: "Back" }).click();
    await dialog.getByText("Public Link", { exact: true }).click();
    // The link appears only once the change is saved.
    await expect(dialog.getByRole("textbox", { name: "Public link" })).toHaveValue(
      `${E2E_BASE_URL}${listPath}`,
    );
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);

    // What the visitor must not see, found on the owner's page by the same locators.
    const { share, settings, addContent } = listControls(owner);
    await expect(share).toBeVisible();
    await expect(settings).toBeVisible();
    await expect(addContent.first()).toBeVisible();
    await expect(owner.getByRole("main").getByText("1 collaborator")).toBeVisible();
  });

  await test.step("the visitor can now read the list, and only read it", async () => {
    await stranger.goto(listPath);
    await expect(stranger).toHaveURL(listPath);
    await expect(heading(stranger, listName)).toBeVisible();
    // The items have loaded, so the empty list's controls would be there too.
    await expect(stranger.getByRole("heading", { name: "Nothing here" })).toBeVisible();
    for (const control of Object.values(listControls(stranger))) {
      await expect(control).toHaveCount(0);
    }
    await expect(stranger.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  await test.step("the person who joined leaves, and the list is gone", async () => {
    const card = joiner.getByRole("button", { name: `Open list ${listName}` });
    await joiner.goto("/lists");
    await card.click();
    await listControls(joiner).share.click();

    let asked = "";
    joiner.once("dialog", (confirm) => {
      asked = confirm.message();
      void confirm.accept();
    });
    await joiner.getByRole("dialog").getByRole("button", { name: "Leave List" }).click();
    await expect(joiner).toHaveURL("/lists");
    expect(asked).toBe(`Leave "${listName}"?`);

    const noLists = joiner.getByRole("heading", { name: "No lists yet" });
    await expect(noLists).toBeVisible();
    await expect(card).toHaveCount(0);
    await joiner.reload();
    await expect(noLists).toBeVisible();

    await owner.reload();
    await expect(heading(owner, listName)).toBeVisible();
    await expect(owner.getByRole("main").getByText("1 collaborator")).toHaveCount(0);
  });
});
