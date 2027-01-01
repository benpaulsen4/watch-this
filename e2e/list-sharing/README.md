# List sharing end-to-end test

One spec that follows a list being shared: a single-use invite link, a new
account joining through it, the public link, and leaving.

```bash
pnpm e2e:sharing     # under two minutes
pnpm e2e:db:down     # removes the database container it leaves up
```

It needs podman, the Playwright Chromium already cached, and ports 3100 and
5433 free. It needs no TMDB token and no `.env.local`.

`pnpm e2e:sharing` refuses if anything answers on port 3100. It then resets the
throwaway database, migrates, builds, starts the app, runs
`playwright.list-sharing.config.ts` and stops the app. It shares the database,
port and safety guards of the [Series Finale suite](../series-finale/README.md),
so run one of the two at a time. It registers its own accounts and seeds
nothing, so that suite's 2026 date guard does not apply.

To run the spec again without rebuilding, keep `pnpm e2e:start` running (that
command is part of the Series Finale suite, so it needs a TMDB token and has its
date guard), then:

```bash
pnpm exec playwright test --config=playwright.list-sharing.config.ts
```

Traces and screenshots of a failure are in `artifacts/`.
