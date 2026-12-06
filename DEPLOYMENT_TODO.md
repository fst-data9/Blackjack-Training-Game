# Deployment Readiness TODO

This checklist tracks the work required to move the Blackjack Training Game from local development to staging and then to a public production deployment.

## Immediate deployment blockers

- [x] Upgrade the API container from the end-of-life Node.js 20 image to a supported Node.js 24 LTS image.
- [x] Choose the hosting platform and deployed domains (`staging.blackjack-trainer.co`, `blackjack-trainer.co`, and `www.blackjack-trainer.co`).
- [x] Put the API behind an HTTPS reverse proxy or a managed platform that terminates HTTPS.
- [x] Create separate staging and production environments.
- [x] Configure production environment variables and secrets outside the repository.
- [x] Set `NODE_ENV=production`.
- [x] Set `ALLOWED_ORIGINS` to the exact deployed HTTPS origin.
- [x] Set `ALLOW_FILE_ORIGIN=false`.
- [x] Configure `TRUST_PROXY_HOPS` for the actual proxy chain.
- [x] Generate unique database credentials and store them outside the repository.

## Database and migrations

- [x] Add a versioned migration runner instead of relying only on PostgreSQL initialization scripts.
- [x] Run pending migrations automatically or as an explicit release step before the new application starts.
- [x] Create a dedicated, least-privilege PostgreSQL role for the staging API. Separate release/runtime credentials are configured; the user confirmed the staging transition is working.
- [x] Create a dedicated, least-privilege PostgreSQL role for the production API. Verified on 2026-10-05: restricted login and application-table reads, runtime credential switch, health check, application smoke checks, and no database permission errors.
- [x] Keep PostgreSQL on a private network.
- [ ] Require certificate-verified TLS if PostgreSQL is hosted on another machine.
- [x] Configure encrypted automatic backups on staging and production. Staging setup was user-confirmed; production setup was verified on 2026-10-05, including a successful systemd backup, daily timer, verified offsite archives/key, recovery configuration copies, and temporary server-key cleanup. Retention is 30 days; ongoing offsite copies remain an operations task.
- [x] Perform and document a database restore test on staging and production. Staging restore was user-confirmed; production pre-transition and post-transition restores passed on 2026-10-05, with both generated databases removed. Evidence is recorded in private operations notes.
- [ ] Add monitoring for database availability, storage, and connection usage.

## CI and deployment pipeline

- [x] Add a GitHub Actions pull-request workflow.
- [x] Run the backend syntax check in CI.
- [x] Run the blackjack simulation in CI.
- [x] Run the production dependency audit in CI.
- [x] Add automated API and PostgreSQL integration tests.
- [x] Deploy pushes to `dev` into the staging environment.
- [x] Deploy merges to `main` into the production environment.
- [x] Configure separate GitHub staging and production environments and secrets.
- [ ] Require passing checks before merging into `dev` or `main`.
- [ ] Require manual approval for production deployment if appropriate.
- [x] Prevent concurrent deployments to the same environment.

## Container and runtime reliability

- [x] Add API and PostgreSQL container health checks.
- [x] Make API startup wait for a healthy database or retry failed initial connections.
- [x] Add suitable container restart policies.
- [x] Handle `SIGTERM` and `SIGINT` for graceful HTTP server and PostgreSQL pool shutdown.
- [ ] Confirm persistent database storage survives application redeployments.
- [ ] Pin or regularly update production container image versions.
- [ ] Test the complete production container configuration before launch.

## Security configuration

- [x] Create a Cloudflare Turnstile widget for the production hostname. Separate staging/production widgets were created and real browser signup passed on both environments on 2026-10-05.
- [x] Configure `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, and `TURNSTILE_EXPECTED_HOSTNAME`. Applied privately using the helper on both servers; configuration checks and real signup passed on 2026-10-05. Keys remain outside Git and are saved in separate 1Password entries.
- [x] Set `REQUIRE_SIGNUP_CAPTCHA=true` in production. Saved settings and running public configuration were verified; production browser signup passed on 2026-10-05.
- [ ] Configure the Google OAuth production origin and client ID if Google sign-in is enabled. Both deployed environments reported Google disabled on 2026-10-05; optional setup is documented.
- [x] Verify secure `__Host-` authentication cookies over the deployed HTTPS connection. User confirmed Secure/HttpOnly, SameSite=Lax, Path=/, retained login after refresh, logout, and login/statistics on staging and production on 2026-10-05; expiry/revocation are also covered by integration tests.
- [x] Confirm CSP, HSTS, CORS, Origin checks, and rate limiting in staging. Deployed HTTPS/header/CORS/blocked-write checks passed on 2026-10-05; a bounded public-GET check returned HTTP 429 on request 121 with Retry-After. Authentication limits and restart persistence are covered by isolated production-mode tests.
- [x] Add secret rotation and incident-response procedures. See `deploy/security/operations.md`.
- [x] Schedule regular dependency and container vulnerability scans. Weekly/manual npm and API/PostgreSQL/Caddy scans were merged into main via PR #34 on 2026-10-05. Scan findings/results still require ongoing review; scheduling does not establish that deployed images are vulnerability-free.

## Monitoring and operations

SEO/analytics investigation on 2026-10-11: public production sitemap and robots
returned 200 with valid XML/content types; all four sitemap pages returned 200
and matching production canonicals. HTTP and www redirected to the HTTPS apex
(308 and 301). User screenshots confirm the correct domain property
and submitted URL and an indexed homepage. The sitemap detail reports last read
2026-10-10 and “Sitemap could not be read”, without a specific fetch reason;
the user subsequently reported a successful live sitemap test. User-provided
Caddy logs show sitemap HTTP 200 responses to Google Inspection Tool at
2026-10-11 00:03:30–31 and 00:05:18 UTC, and to full Googlebot user agents at
00:04:33 and 00:04:54 UTC. Crawler source IPs were omitted and have not been
verified. Earlier short `Googlebot` user-agent entries were diagnostic probes.
The supplied logs do not establish the original failure cause or successful
sitemap processing in Search Console; no current HTTP fetch failure appears.
Analytics CSP blocked the existing manual beacon; a local fix and browser regression are
prepared; backend checks, security tests and all 62 browser tests passed, with
the final analytics test also passing on desktop/mobile after API mocking.
Review/deployment and dashboard verification remain pending. Staging public
responses lacked the configured Caddy `X-Robots-Tag`; the staging deployment
script now recreates Caddy to refresh its file mount, matching production.
Verify the public header after deployment. See
[Search Console diagnostics](docs/search-console.md).

- [x] Add structured application and request logging without recording passwords, tokens, or other secrets.
- [ ] Send production logs to persistent centralized storage.
- [ ] Add uptime monitoring for the website and `/api/health`.
- [ ] Add alerts for repeated server errors, database failures, and resource exhaustion.
- [ ] Define log-retention and database-retention policies.
- [ ] Document deployment, rollback, backup, and restore procedures.
- [ ] Test a rollback in staging.

## Account readiness

- [ ] Add email-address verification.
- [ ] Add a forgotten-password and password-reset flow.
- [ ] Add an account-deletion flow.
- [ ] Consider a “log out everywhere” option and session/device management.
- [ ] Publish a privacy policy and terms of use before collecting public account data.
- [ ] Document what user and gameplay data is stored and for how long.

## Test coverage

- [x] Test registration, login, logout, cookie expiry, and invalid credentials automatically. Production-mode security integration tests also verify host-cookie flags and restricted database writes.
- [ ] Test Google authentication with an appropriate test strategy.
- [x] Test session ownership and anonymous-session claiming. Tests verify claiming an anonymous session and reject cross-account claiming/statistics/hand writes.
- [x] Test authentication and global rate limits. Tests cover signup IP limits, login identity limits across different IPs and API restarts, and global Retry-After/window expiry.
- [x] Test Turnstile success, rejection, timeout, and unavailable-service behavior. Tests also cover hostname/action mismatches, replay/expiry responses, malformed responses, and log redaction.
- [x] Test migration of both a new database and an existing database, including repeat/concurrent runs, rollback, immutable history, and restricted API-role permissions.
- [ ] Add browser tests for the main game, split aces, responsive layout, and account/statistics flows. Initial desktop/mobile Chromium coverage now tests split aces, served navigation, login-dialog focus/error handling, login/logout controls, session/user statistics tabs, hints/review and four-hand layout with mocked API data; full account/statistics persistence and additional browser engines remain open.
- [ ] Run a staging smoke test after every deployment.

## Product trust boundary

- [ ] Keep the documented warning that gameplay results and statistics are supplied by the browser.
- [ ] Move game resolution and trusted statistics to the server before introducing rankings, prizes, financial use, or competitive results.

## Launch gates

### Staging

- [x] HTTPS staging URL is available.
- [x] Staging database and secrets are separate from production.
- [ ] Migrations, health checks, automated tests, logging, and backups are working.
- [x] Registration, login, gameplay, and user statistics pass a complete smoke test.

### Public beta

- [ ] All immediate blockers are complete.
- [ ] Turnstile and production rate limits are enabled.
- [ ] Monitoring, alerting, backups, and rollback are verified.
- [ ] Privacy policy, account deletion, and support contact are available.

### Production

- [ ] CI/CD deploys only reviewed and tested code from `main`.
- [ ] Restore and rollback procedures have been exercised successfully.
- [ ] Security configuration has been reviewed against `SECURITY.md`.
- [ ] Known limitations are documented and accepted.

## Learning URLs and AdSense preparation (2026-10-11)

- [x] Prepare individual lesson/term/chart-topic URLs with initial HTML, links and sitemap entries locally.
- [x] Prepare disabled manual learning-content ad slots and consent-gated loader; no live ads activated.
- [ ] Obtain publisher/display-unit IDs and confirm Google site review status.
- [ ] Publish accurate privacy disclosures, choose/configure a certified CMP, complete CSP/ads.txt integration and consent/browser verification before activation. See `docs/adsense.md`.
- [x] Review and deploy learning routes; verify public URLs after authorized deployment. Staging and production deployment and public smoke checks passed on 2026-10-11 via PRs #52/#53.

Local validation: backend checks and security tests passed; 70 desktop/mobile
browser tests passed, followed by 22 updated SEO checks covering all 31 topics
and direct nested-page asset loading. Database suites were not run (no database
changes). Google approval, live ad delivery, CMP and deployed URLs are unverified.

AdSense follow-up: owner supplied publisher ID and selected Google’s CMP.
Verification meta tag prepared locally; production publication and Google
verification/review remain pending. Display ad-unit ID is still needed.

Deployment evidence (2026-10-11): PR #52 merged to dev at `ea1a4c5`;
staging workflow `38101312332` succeeded. PR #53 merged to main at
`342de0b`; production workflow `38101432599` succeeded after all required
checks. HTTPS checks verified all 35 sitemap pages, canonical metadata,
initial topic content, the publisher verification meta tag, frontend assets,
disabled live ads and healthy API on both hosts; staging noindex was verified.
Production desktop/mobile Chromium smoke checks passed with data requests
mocked: active-round preservation, topic navigation, chart selection,
viewport fit, no JavaScript errors and no ad requests. Google verification
and approval have not been performed by this chat.

## Strategy simulation page (2026-10-26)

- [x] Implement `/simulation` locally with flat/Martingale betting, custom hard/soft/pair decisions, finite bankroll/table limits, 1k/10k/100k-round server runs and profit/loss/outcome charts.
- [x] Add bounded worker execution, per-IP admission limits, server-generated seeds/results and summary-only storage in `005_simulation_runs.sql`; no individual simulated hands enter the hands table.
- [x] Add deterministic engine/strategy-parity/API tests, desktop/mobile browser scenarios, CI checks and migration/role test coverage.
- [ ] Execute the migration and restricted-role integration suite against an isolated PostgreSQL 16 instance (no local test server or test administrator URL available in this session).
- [ ] Review and deploy through the authorized release process; run migration and role provisioning before enabling simulations, then verify persisted summaries on staging.

Local validation: backend syntax/migration-file checks, security tests, existing
51 deterministic gameplay scenarios plus 1,000 seeded rounds, and eight new
server engine/worker/API tests passed. Database writes in the new API tests are
mocked; this does not verify PostgreSQL persistence. Browser verification covers
both desktop and mobile Chromium. No deployment or changes to real databases
were performed. Run history, saved strategy retrieval and summary retention
scheduling remain future work.

### Strategy presets, guide and downloads (2026-10-26)

- [x] Research and implement Paroli, D’Alembert and Fibonacci alongside flat/Martingale bets; add the original Wave/Pulse betting experiments and basic/mimic/never-bust/Chase 20/Split party playing presets.
- [x] Add a server-rendered Strategies overview and 12 individual guide URLs with rules, examples, pros/cons, research links and explicit original-experiment labels.
- [x] Add browser-local JSON/CSV result downloads and PNG/SVG exports for both simulation charts; add CSV/PNG/SVG downloads for the selected basic-strategy table.
- [x] Validate documented betting sequences, caps, pushes, preset combinations and download content. All 11 engine/worker/API tests and the full 92 desktop/mobile browser tests passed; backend checks and `git diff --check` passed. PNG exports and the mobile guide were visually inspected.

Downloads preserve the completed run snapshot, units and settings, even after
form edits. Engine version is now 2. No additional migration is required by the
preset/export extension; the initial simulation migration and PostgreSQL
integration verification above remain prerequisites for release. No deployment
or real-database operations were performed.

## Card counting training (2026-10-26)

- [x] Add `/counting` with the existing table styling, beginner lessons, eight counting systems, tag/running/true-count drills, paired reveals, configurable shoe size/penetration, optional hints and aces-seen tracking.
- [x] Add navigation, canonical metadata, generated sitemap inclusion, explicit asset routes and Docker image copies. Preserve Practice state and keep drill results browser-local.
- [x] Verify desktop/mobile counting, gameplay and SEO (94 checks), then final counting scenarios including hidden hints, ace feedback and no-JavaScript lessons (10 checks). Backend checks, changed-script syntax and `git diff --check` passed; desktop/mobile screenshots inspected.
- [ ] Review and deploy through the authorized release process.

Research sources are linked on the page. Eight major systems are supported, not
all published techniques. Unbalanced drills use a documented zero-based practice
count, with no betting indexes; balanced true counts use exact decks remaining
and truncation toward zero. No wager recommendations or full deviation tables
are implemented. No database changes or deployment were performed.

## Weekly security investigation (2026-11-03)

The November 2 scheduled run `41432599542` failed only the Caddy scan:
CVE-2026-116587 affected go-jose v3.0.5 and v4.1.5. Production npm, API
and PostgreSQL scans passed. Pin the upstream v3 security backport
`0e502b87c7aa651155b11ae8e195ec33ce10230a` (no tagged v3 fix yet) and
released v4.1.6 in the existing Caddy build. Keep HIGH/CRITICAL failures
and unfixed-vulnerability reporting enabled.

- [x] Prepare the Caddy dependency fix on an isolated task branch.
- [ ] Verify the rebuilt image with the pull-request container scan.
- [ ] Release through staging and production, then verify HTTPS health.

Local Docker/Podman and Go are unavailable; container build/runtime validation
must run in CI. No deployed containers or databases were changed.

## Caddy patch upgrade (2026-11-29)

- [x] Align the compiled Caddy binary, runtime base, deployment image tags, Compose overlays and release checks on 2.11.9; use Go 1.27.4.
- [x] Preserve the x/net v0.62.0 and go-jose security overrides.
- [ ] Validate the rebuilt images and full CI suite, then deploy to staging.

## Casino Games and Baccarat trainer (2026-11-29)

- [x] Extend the navigation and add matching Strategies, Card counting and Casino Games icons.
- [x] Add eight-deck commission Baccarat, correct third-card rules, practice bets and payouts independent of blackjack tracking.
- [x] Add prediction coaching, accuracy/streaks, focused exception drills, outcome history, chip controls and accessible mouse/touch/keyboard card peeling.
- [x] Add server-rendered rules/metadata, explicit asset routes, Docker copies and sitemap integration; preserve /other-games as a redirect.
- [x] Complete visual review and all 246 desktop/mobile browser regressions, including 36 Baccarat checks; seven engine checks, backend checks, security checks and the 1,000-round blackjack simulation passed.
- [ ] Review and deploy through the authorized staging release process.

The feature is prepared in an isolated checkout based on current dev. Rules
reference: MGM Resorts’ Guide to Baccarat. No database schema changes.

### Baccarat deciding-card reveals (2026-11-29)

The four opening cards now reveal automatically. With peeling enabled, only
Player and Banker third-card draws wait for a manual reveal. Naturals and
two-card standing finishes require no card peeling. Draw-rule coaching is
preserved. The pause uses visible deal position, never hidden card values or
the predealt winner. All 42 desktop/mobile Baccarat checks and script syntax
checks passed. Prepared for review; no deployment performed.

### Normal casino table flow and results tracker (2026-11-29)

- [x] Move betting, chips, stake and Deal a hand onto the felt; arrange the board with a dealer end, chip rack, curved betting lanes and seat positions using the supplied Hard Rock reference.
- [x] Use fast automatic dealing with brief flip animations and passive explanations; remove Draw/Stand quizzes and prediction statistics.
- [x] Default squeezing off. When enabled, pause only the backed Player/Banker hand’s third card; opposing hands and Tie bets reveal automatically. Keep squeeze controls and animation on the table.
- [x] Add sidebar Big Road and Bead Plate trackers with streaks, ties, pairs, naturals and session totals, using the supplied scoreboard reference.
- [x] Pass all 264 desktop/mobile browser checks, 12 drawing/scoreboard checks, backend checks and whitespace checks. Review desktop/tablet/phone screenshots and verify controls stay within the table at 1440, 900, 390 and 320 pixels.
- [x] Merge PR #93 and verify its staging deployment, as authorized (CI/deploy run 46254078248; live desktop/mobile hands and HTTPS health passed).

## Automatic security releases (2026-11-29)

- [x] Prepare a disabled-by-default workflow for individual high/critical npm security patch/minor PRs into main, with signed Dependabot metadata verification, a manifest allowlist, strict source-bound required checks and exact-head merging.
- [x] Add failure/race coverage and a separate reviewed dev sync PR after bot merges; give the weekly audit a unique check name.
- [x] Complete GitHub App installation, Actions variable/secret setup and main/dev required status checks using `deploy/security/automatic-updates.md`.
- [x] Verify saved main/dev rules require all nine strict source-bound GitHub Actions checks; add a read-only App credential/configuration preflight for the owner-requested test.
- [x] Run the preflight against the saved App credentials: run 46257324526 attempt 3 passed with the enable variable true, App permissions/scope, alert access, both branch rules and all 29 safeguards verified.
- [x] Merge PR #94 into main and enable automation. Production CI/deploy run 46257796796 passed; live HTTPS health returned 200/ok.
- [ ] Sync the approved main security configuration into dev so its weekly audit reports the newly required unique check name.
- [ ] Observe the first eligible security PR through automatic merging, production health and its reviewed dev sync.

No repository settings, credentials, protected branches or production services
were changed while preparing the automation. The existing main deployment path
is reused; container remediation and major updates still require review.

## Baccarat table pace, squeeze and chip interaction (2026-11-29)

- [x] Research table flow with parallel reviews of approved Crown rules, MGM/OLG squeeze handling and BetMGM betting controls; retain fixed automatic draws and backed-third-card-only practice squeezing.
- [x] Add betting-open, no-more-bets, deal/draw/squeeze and settlement phases. Default cards to 850 ms spacing with optional Relaxed/Quick pace, and decrement the displayed shoe count only when a card is dealt.
- [x] Default squeezing on, make the waiting draw prompt visible and focused in the table, retain mouse/touch/keyboard reveal and skip options, and explain natural/standing hands with no eligible squeeze.
- [x] Start with empty betting spots; support independent Player/Banker/Tie wagers, mouse/touch chip dragging, selected-chip placement, per-spot double-click/tap, double-all, Clear, Undo and Repeat. Validate aggregate bankroll and settle every spot independently.
- [x] Verify 22 engine/scoreboard/wager checks, backend checks and four desktop/tablet/phone visual sizes; add browser regressions for pace, peels, multi-side settlement, chip cancellation, gestures and table phases.
- [x] Complete all 288 desktop/mobile browser checks and PR CI/security scans, merge PR #96 and deploy to dev for review. Staging run 46261050528 passed; live desktop/mobile health, asset, peel, payout and repeat checks passed.

This feature does not write Baccarat hands or wagers to accounts/database state.
The existing game rules and commission payouts are preserved; squeezing is the
practice table's interaction setting rather than a universal mini-baccarat rule.

## Baccarat outcome popup (2026-11-30)

- [x] Add a passive in-table popup with the winning hand, both totals, aggregate wager net and returned/committed chips. Keep the winner distinct from whether the player's combined wagers made a profit.
- [x] Fade the popup after five seconds and clear it on the next valid deal; retain winner/tie highlights and the phase/result summary. Preserve click-through controls and keyboard focus.
- [x] Review Player/Banker/Tie popup visuals at desktop, phone and narrow-phone sizes, including a winning hand with a negative aggregate wager result.
- [x] Complete all 300 desktop/mobile regressions and required PR checks, merge PR #98 into dev and verify the live desktop/mobile popup, payouts, expiry and HTTPS health. Staging deployment run 46346734412 passed.

## Blackjack casino table and Craps (2026-11-30)

- [x] Apply Baccarat's blue felt, padded rail and dealer rack to blackjack. Keep wagers, chips, actions and shoe controls on the table with coaching/statistics alongside. Remove the static basic-strategy photograph and link to interactive Charts.
- [x] Add a matching Craps table with animated dice, point puck, chip dragging, double-click/tap, keyboard wager controls, roll history and automatic rule explanations.
- [x] Implement integer-cent Pass/Don't Pass, Come/Don't Come, true odds, Place and Field settlements, contract removal rules, working/OFF defaults and shooter changes. Document this table's bar-12, double-Field and 3×/4×/5× odds choices.
- [x] Pass 39 combined casino engine/scoreboard/wager tests, the 1,000-round blackjack simulation, backend checks and new-script syntax checks.
- [x] Complete 62 focused desktop/mobile regressions after correcting narrow casino-tab overflow; inspect final tables at 1440, 900, 390 and 320 pixels. The broader local run passed 349 checks; its three failures passed after the narrow-screen fixes. Replace the new dice glyph with a platform-independent vector icon.
- [ ] Complete the full browser suite and required PR checks on the final commit, merge PR #100 into dev, deploy and verify the live tables.

Craps is page-memory practice only. It does not write hands, wagers or statistics
to accounts. Proposition, hardway, buy and hop bets are outside this version.


## Craps betting and viewport refinement (2026-12-06)

- [x] Implement adjustable chip drops, remembered line-wager recommendations, and Buy bets on all six numbers with Buy 4/10 as the default.
- [x] Implement win-only 5% Buy commission, rounded up to $1 chips with a $1 minimum, and document the chosen table rule.
- [x] Replace the tall playing page with a viewport-aware table and a details/settings dialog, including compact phone portrait and landscape arrangements.
- [x] Validate locally with Node 24: 19 Craps rules tests (including 1,000 seeded mixed rounds), the blackjack simulation, and 372 desktop/mobile browser scenarios across two batches. The mobile navigation scenario was updated for the details panel and passed on both projects when rerun. Layout checks cover 14 desktop/phone portrait/landscape sizes; live-bet previews were visually inspected.
- [x] Obtain user approval of the completed refinement and staging deployment (2026-12-06).
- [x] Obtain approval for the blocking PostgreSQL/Caddy package patches: upgrade existing BusyBox and OpenSSL packages within the current Alpine release. PR scans reported seven High findings in each image; no database schema or application-rule changes are required.
- [x] Merge PR #101 into dev as 367cce5 and deploy staging through successful CI run 47647470525 (2026-12-06). Both PR container scans passed after the approved package patches; both PR and release runs passed all 372 browser checks. Live HTTPS/API/database health, approved asset hashes, desktop mouse and mobile touch drops, automatic units, Buy mode, undo, bankroll accounting and portrait/landscape viewport checks passed. Practice checks made no account/gameplay API writes.


## Craps roll-result popup (2026-12-07)

- [x] Obtain approval for a prominent per-roll popup matching the other casino games: signed aggregate win/loss, neutral/unresolved results, dice and point information, five-second fade and click-through controls.
- [x] Implement the popup over the betting layout, leaving dice and primary controls visible and preserving the accessible status summary.
- [x] Pass all 96 Craps/blackjack-table desktop/mobile browser regressions, including mixed net results, Buy commission, five-second expiry, accessible summary/focus, immediate reroll, click-through betting and 14 viewport sizes. Confirm full-opacity fade-in in 16 result-state checks and inspect win/loss/neutral previews at 1366×768, 375×812, 320×568 and 667×375.
- [x] Obtain approval of the completed popup and its staging deployment (2026-12-07).
- [ ] Publish the popup through a pull request into dev, pass required checks, deploy staging and verify the live popup.
