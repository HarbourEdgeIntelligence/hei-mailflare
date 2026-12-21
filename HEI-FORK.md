# HEI fork notes

This repository is Harbour Edge Intelligence's fork of Mailflare (`hieunc229/mailflare`, remote `origin`). The deployed branch is `main` on the `hei` remote (`HarbourEdgeIntelligence/hei-mailflare`); locally it is `hei-deploy`. Self-update is switched off, so upstream changes come in by hand, as described below.

## What the fork changes

- `wrangler.jsonc` deploys the Worker as `hei-mailflare`, with its own D1 database, R2 bucket and queues (all prefixed `hei-mailflare`), on `mail.hei.dev` and `mail.harbouredgeintelligence.com.au`.
- Self-update is off (`src/lib/update/flags.ts`) and `.github/workflows/deploy-update.yml` is deleted, because that workflow would replace the fork's changes with upstream's tree.
- The Team plan is unlocked without a license key: `toLicenseStatus` in `src/lib/licenses/utils.ts` always returns an active, unlimited Team status. `isTeamMailboxSharingEnabled` (`src/lib/mailboxes/access-utils.ts`) goes through the same function. Tests that cover the unlicensed paths are skipped with the reason "HEI fork unlocks the Team plan".
- A new mailbox gets its address on its own domain only (`NEW_MAILBOX_USE_ALL_DOMAINS = false` in `src/lib/mailboxes/domain-addresses.ts`). Claiming the same local part on every domain failed with Cloudflare's "Duplicated Zone rule" when that address already routed somewhere else.
- The Email app comes from our fork of its plugin, not from `coworkinc` (see below).

## Merging upstream Mailflare

1. Tag what is deployed now, for example `git tag -a hei-v<version> -m "..."`.
2. `git fetch origin`, branch off `hei-deploy`, and `git merge origin/main`.
3. Resolve conflicts by keeping upstream's code and putting the fork's changes listed above back on top. Don't take the fork's side wholesale.
4. Check that no new upstream code reads `license_settings` directly or creates mailboxes with `useAllDomains: true`:
   `git grep -n -e 'useAllDomains: true' -e 'from(licenseSettings)' -- src`
5. Run `npm ci`, `npm run db:bundle`, `npx tsc --noEmit`, `npm test` and `npm run build`. Some tests fail on upstream itself, so run them on a checkout of `origin/main` too and compare the two lists of failures.
6. Deploy as described under "Deploying".

## Updating the Email plugin fork

Upstream moved the Email app into its own repository, `coworkinc/plugin-app-email`, and the build downloads it into `packages/plugin-app-email`. Our copy is `HarbourEdgeIntelligence/coworkinc-app-email`, branch `hei`. The repository name has to start with `coworkinc-`, because Mailflare strips that prefix from a non-official repository's name to get the plugin id `app-email`.

`mailflare.config.json` names it:

```json
"HarbourEdgeIntelligence/coworkinc-app-email": "1.0.100"
```

The fork's changes are the `NEW_MAILBOX_USE_ALL_DOMAINS` default in `src/routes/mailboxes/route.ts` and `src/routes/mailboxes/utils.ts`, plus two license tests adjusted for the unlocked plan. Its own test, `tests/mailbox-own-domain.test.mjs`, checks the first part.

To pick up a new upstream release:

1. Clone the fork, `git remote add upstream git@github.com:coworkinc/plugin-app-email.git`, `git fetch upstream --tags`.
2. On `hei`, run `git merge v<upstream version>` and keep our changes.
3. Choose the next HEI version. Our releases are `1.0.1xx`, so 1.0.100 was based on upstream 1.0.0. Mailflare accepts only plain `x.y.z` versions, and upstream already owns the low numbers, so a version like `1.0.3-hei` or a reused `1.0.3` will not work. Set the same version in `package.json` and in `src/index.ts`.
4. Commit, tag `v<version>` and push the branch and the tag. The build clones the tag, and it refuses a tag whose `package.json` holds a different id or version.
5. Change the version in `mailflare.config.json`, then run `npm run db:bundle` and `npm test`. Both the core tests and `packages/plugin-app-email/tests` should pass, apart from failures that upstream has too.

If upstream moves another feature we change into a plugin, fork that plugin the same way and record it here.

## Deploying

Deploys are manual. The Worker is not connected to Cloudflare's Git integration.

```bash
export CLOUDFLARE_ACCOUNT_ID=a12823016aa16d0a8dd2678b258bd751
npx wrangler d1 time-travel info hei-mailflare        # note the bookmark in case you need to restore
npm run deploy
npx wrangler d1 migrations apply DB --remote -c wrangler.jsonc   # core migrations
```

Then open the admin overview (`/admin`) and click **Update database** on the update card, which also runs the plugin migrations. Wrangler only applies the core ones. Do this right after the deploy: auto-update is off, so nothing else applies migrations, and incoming mail that needs a new table retries for only about an hour.

Wrangler lists several accounts on this machine, so set `CLOUDFLARE_ACCOUNT_ID` even though `wrangler.jsonc` names the account. A queue or other binding that upstream adds has to exist before the deploy. Name it with the `hei-mailflare` prefix and create it with `npx wrangler queues create <name>`.
