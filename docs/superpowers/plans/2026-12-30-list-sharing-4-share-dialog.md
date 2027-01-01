# List Sharing 4: Share Dialog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** Owners make, show and revoke invite links from one Share dialog, members can leave, and the help articles match.

**Architecture:** `ShareListModal` replaces `CollaborationModal` and holds three views in one `Modal`. Its queries live in the dialog, each section is its own component under `src/components/lists/share/`, and the server work already exists from part 1.

**Tech Stack:** Next.js 16, React 19, React Query 5, react-aria-components, Tailwind 4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-30-list-sharing-design.md`, sections 4, 8 and 9.

Tasks 1 to 5 were built by the coordinator while prototyping and are on the branch, so they are listed by commit rather than repeated here. They get an independent review like any other task.

## Global Constraints

- "Can edit" and "Can view" in the interface. Stored values stay `collaborator` and `viewer`.
- Invite links allow 1 to 25 people and last 7 days.
- The public link text is "Anyone with the link can view the list without an account."
- Comments only where they add something the code does not say, short, and not tied to this change.
- No new dependencies. `pnpm typecheck`, `pnpm lint` and `pnpm test` pass after each task.

## Done

| Task | Commit subject |
| --- | --- |
| 1. `Modal` header with 36px buttons and `onBack` | `feat: give dialogs a back button and a matching header` |
| 2. `NewInvite`, `InviteLink`, `CopyLink` | `feat: add the screens for making and showing invite links` |
| 3. `ShareListModal` and its sections, used by `ListHeader` | `feat: replace the collaborators dialog with Share` |
| 4. Public link leaves the edit form | `feat: move the public link from List Settings to Share` |
| 5. `useBackToClose` survives a refresh while open | `fix: leave no history entry behind when a dialog saves while open` |

## Task 6: Help articles and docs

**Files:**
- Modify: `content/help/collaboration/{share-a-list-with-collaborators,manage-collaborator-permissions,how-sync-works-in-shared-lists,index}.md`, `content/help/lists/create-and-manage-lists.md`, `content/help/getting-started/{create-an-account-with-passkeys,what-is-watchthis}.md`
- Modify: `docs/domain/lists.md`, and any other file under `docs/` (not `docs/superpowers/`) that describes the old dialog or the public switch in List Settings

**Rules:** keep each file's address, frontmatter fields and byte order mark. Set `lastUpdated: 2026-12-31` on articles that change. Use the interface's exact words, read from the components, not from memory. Do not describe anything the code does not do.

- [ ] `share-a-list-with-collaborators`: adding by username (instant, no acceptance) and inviting with a link: Share, Create an Invite Link, choose Can edit or Can view, choose how many people, Create Link; then copy it, share it with another app, or let someone scan the QR code. Links stop working after 7 days, when used up, or when revoked. The other person signs in or creates an account, sees what joining means, and taps Join List. Someone who left or was removed needs a new link. Then the public link: view only, no account needed, not listed or searchable anywhere on WatchThis and search engines are asked not to index it. Then removing someone, and leaving a list.
- [ ] `manage-collaborator-permissions`: owner, can edit, can view, with the new role names; changing and removing access through the menu beside each person; what someone who can only view gets.
- [ ] `how-sync-works-in-shared-lists`: role names. State that people who can only view receive synced changes but do not cause them, after checking it in the code.
- [ ] `create-and-manage-lists`: the Public Link switch when creating, and Share afterwards.
- [ ] `create-an-account-with-passkeys`: arriving from an invite, if the steps differ. `what-is-watchthis`: invite links and public links in a sentence each.
- [ ] `docs/domain/lists.md`: a short "Share dialog" section: where it lives, who sees what, the 5 second refresh while a link is showing, and that `isPublic` is saved alone so an old settings form cannot undo it.
- [ ] Run the help content tests, `pnpm lint`, `pnpm test`. Commit: `docs: rewrite the sharing help for invite links`.

Screenshots `manage-collaborators.png` and `create-account.png` are retaken by the coordinator.

## Task 7: End-to-end test

The existing suite is written for 2026 and refuses to run from 1 January 2027, so this one stands apart from its cast, seed and date guard, and shares only its database container, port, build and passkey helpers.

**Files:**
- Create: `playwright.list-sharing.config.ts`, `e2e/list-sharing/specs/list-sharing.e2e.ts`, `e2e/list-sharing/global-setup.ts`, `e2e/list-sharing/README.md`
- Modify: `e2e/series-finale/env/run.ts` (a `sharing` subcommand, exempt from the date guard), `package.json` (`e2e:sharing`), `vitest.config.*` and `.gitignore` for the new paths, `e2e/series-finale/README.md` and `docs/testing/overview.md` (one mention each)

**Behaviour of `pnpm e2e:sharing`:** refuse if something already answers on the port; reset the e2e database, migrate, build, start the server, run the new config, stop the server, whatever happens. It must keep every existing safety check (`assertE2eDatabaseUrl`, `assertE2eServer`). It makes its own accounts through `/auth` and needs no TMDB key: a placeholder is enough.

**What the spec proves:**
- [ ] An owner registers, creates a list, and makes a single-use link in Share.
- [ ] A signed-out person opens it, creates an account, returns to the invite, joins, and lands on the list. The owner's open dialog shows "1 of 1 joined" without being touched.
- [ ] A second person with the same link sees "This invite no longer works".
- [ ] A signed-out visitor to the private list is sent to `/auth`. After the owner turns Public Link on, the same visitor can read it, sees no Share, Settings or Add Content, and the page asks not to be indexed.
- [ ] The person who joined leaves, and the list is gone from their lists.
- [ ] Commit: `test: cover sharing a list end to end`.

## Task 8: Final checks (coordinator)

- [ ] Every Share mockup at 390, 820 and 1280px, the journey in a browser, and a decoded QR code.
- [ ] Retake the two help screenshots.
- [ ] `pnpm e2e:sharing`, and the Series Finale suite if it is still 2026.
- [ ] Final review of the whole branch, then push.
