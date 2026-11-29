# Automatic security updates

The security automation is disabled until the owner completes the setup below.
It handles individual Dependabot npm security PRs into `main` with an open
associated advisory, CVSS score at least 7, and a patch/minor version update.
It permits only changes to the root/backend package manifests and lockfiles.
Major releases, grouped updates, maintainer changes, unknown severity and other
ecosystems require review. Docker OS packages and Caddy's compiled Go overrides
still need scanner-driven maintenance; Dependabot does not repair every finding.

The privileged `pull_request_target` job checks out the trusted base commit,
never the candidate code. The pinned metadata action verifies Dependabot authors
and signed commits and looks up the linked security advisory. The merge script
checks native rules and waits up to 12 minutes for all nine checks on the exact
candidate head. Only successful GitHub Actions checks count; skipped, neutral,
failed and spoofed results cannot qualify. Native strict rules enforce that the
branch is current with `main`; no bypass or force option is used. The merge API
also requires the verified head SHA, so a changed PR cannot slip through.

An App-authenticated merge triggers the existing main push CI and production
deployment, including the deployment script's HTTPS health check. A separate
job opens a frozen security-sync PR into `dev`; review it after production is
healthy and resolve any conflicts before merging. It never automatically merges
`dev`. This avoids promoting unrelated development features to production.

## Owner setup

1. Register a GitHub App at <https://github.com/settings/apps/new>. Choose a
   unique name such as `blackjack-security-releases`, use the repository URL as
   its homepage, and disable webhooks (this App only needs installation tokens).
   Give it these repository permissions:

   | Permission | Access |
   | --- | --- |
   | Contents | Read and write |
   | Pull requests | Read and write |
   | Checks | Read only |
   | Dependabot alerts | Read only |
   | Metadata | Read only (automatic) |

   Install it on **only** `fst-data9/Blackjack-Training-Game`. Leave it out of
   ruleset bypass lists. It does not need administration, Actions write,
   workflow write, SSH credentials or server secrets.
2. Generate an App private key and store it privately. Under repository
   **Settings → Secrets and variables → Actions**, add:

   | Kind | Name | Value |
   | --- | --- | --- |
   | Variable | `SECURITY_APP_CLIENT_ID` | The App's client ID |
   | Secret | `SECURITY_APP_PRIVATE_KEY` | Full generated PEM private key |
   | Variable | `SECURITY_AUTOMERGE_ENABLED` | `false` during setup |

   Save the key directly in GitHub, never in chat, Git or an issue. These are
   Actions repository settings, not Dependabot secrets or environment secrets.
3. Enable Dependabot alerts and Dependabot security updates in repository code
   security settings. Security PRs target the default branch, `main`; the
   existing `target-branch: dev` entries control routine version updates only.
4. Land this automation PR into `main` through the reviewed release process.
   This main merge runs the existing production deployment. The automation stays
   disabled while the variable is `false`. First let the PR report all checks,
   including the newly distinct `Security scan dependency audit` name.
5. Edit the active `protect main` and `Protect dev` rulesets in repository
   settings. Keep pull requests required and add **Require status checks to pass**
   with **Require branches to be up to date before merging**. Add the following
   checks and select **GitHub Actions** as the expected source for every one:

   - `Checks and simulation`
   - `Desktop and mobile browser behaviour`
   - `Production dependency audit`
   - `API and PostgreSQL integration`
   - `Encrypted database backup and restore`
   - `Security scan dependency audit`
   - `Container scan (api)`
   - `Container scan (postgres)`
   - `Container scan (caddy)`

   The script refuses to merge if main's active rules lack any of these
   source-bound, strict checks. Keep both rulesets active. The general repository
   **Allow auto-merge** setting can remain off: this workflow directly merges a
   single exact commit after validation instead of leaving auto-merge queued.
6. Set `SECURITY_AUTOMERGE_ENABLED` to `true` only after the key, rules and default
   branch code are ready. For existing eligible PRs, close/reopen the PR or rerun
   its security automation run to evaluate it. A rebase/new commit also triggers
   a new evaluation. If an old run predates this workflow, close/reopen the PR.
   Check the first release's production CI, deployment health and dev sync PR.

Unattended deployment also requires the existing production GitHub environment
to allow the deployment job to proceed without a manual reviewer. Review that
setting separately if a production run waits for approval; the workflow does not
remove environment protections.

## Pause or investigate

The **Security automation setup check** workflow validates App authentication,
the requested token permissions, repository scope, main/dev rules, alert access
and PR/check reads without changing repository or deployment state. It runs on
the initial `codex/security-auto-deploy` setup branch. Once merged, run it from
Actions using **Run workflow** on `main` to recheck configuration. Its summary
reports whether the enable variable is true or false; credentials and advisory
details are never printed. A passing preflight does not claim that a real bot
merge or production deployment has occurred.

Set `SECURITY_AUTOMERGE_ENABLED=false` to prevent new merge jobs and cancel any
already-running **Security update automation** runs to stop an in-flight wait.
There are no queued native auto-merges to cancel. This does not undo a merge or
cancel an already-triggered production deployment; inspect the production run
before taking a recovery action.

The job summary explains eligibility skips. Metadata verification failures,
missing protections and timeouts fail the job. After fixing a failure, rerun the
automation on the current head; retrying a stale run cannot merge a new commit.
Major fixes and container scan failures follow the normal reviewed release
process. A failed production deployment remains a failed deployment; the merge
bot does not force retries, change secrets, roll back databases or suppress scans.

References: [Dependabot metadata and App permissions](https://github.com/dependabot/fetch-metadata),
[App token action](https://github.com/actions/create-github-app-token),
[token-triggered workflow behaviour](https://docs.github.com/en/actions/concepts/security/github_token),
[Dependabot target branches](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference#target-branch).
