# Blackjack Training Game

This is a small blackjack trainer for basic strategy practice. The browser game can run as a static page, and the optional backend records completed hands to PostgreSQL for later SQL practice and analysis.

Split aces receive one card each and cannot be hit, doubled or re-split. Other
split hands advance automatically at 21; the dealer plays after all player
hands finish. A split ace plus a ten-value card counts as regular 21, not a
natural blackjack, and pays 1:1 on a win. The displayed -0.5% expected return
is a rough estimate, not a calculation for the trainer's exact rules.

Completed rounds show a compact result overlay with the outcome, round net
(including insurance), and accuracy for that round's decisions. Split rounds
summarise every hand once they all finish. The overlay lets clicks pass through,
never moves keyboard focus, and clears after 3.5 seconds or immediately on the
next deal. The status area keeps the decision summary available afterwards.
Hands settled without a choice show “No decisions needed”.

Blackjack uses the same blue felt, padded rail and dealer rack as Baccarat.
Cards, actions, wager chips and shoe controls sit on the table; coaching and
statistics sit alongside it. The former strategy photograph has been replaced
with a link to the interactive Charts page. Existing split, insurance, surrender,
bankroll and account behaviour is preserved.

## Interactive learning

Use the top navigation to explore **Learn**, **Glossary**, and **Charts** without
ending an active practice round. Learn includes short lessons and a decision
quiz; Glossary filters blackjack terms; Charts lets you inspect hard totals,
soft totals and pairs, with affordability and surrender controls. Learning
challenges do not change your bankroll or gameplay statistics.

Charts use the trainer's fixed strategy functions. Changing shoe size does not
select a deck-specific strategy; single- and double-deck optimal play can differ.
The pages distinguish trainer rules from casino variations and link to the
[Wizard of Odds basics](https://wizardofodds.com/games/blackjack/basics/) and
[strategy calculator](https://wizardofodds.com/games/blackjack/strategy/calculator/)
used as research references. No external scripts or accounts are needed.

## Casino Games: Baccarat

**Casino Games** opens an eight-deck commission baccarat table. Bet on
Player, Banker or Tie with practice chips; Player wins pay 1:1, Banker wins pay
0.95:1 after commission, and Tie wins pay 8:1. Player and Banker bets push on ties.
The game follows fixed drawing rules automatically, with a visible betting-open,
no-more-bets, dealing, draw/squeeze and settlement sequence. Table pace spaces
cards 850 ms apart; Relaxed and Quick are optional. Table notes and the completed-hand explanation describe
why each hand drew or stood; there are no Draw/Stand quizzes or prompts.
Focus drills repeat naturals, Player standing and the Banker 3/4/5/6 exceptions
as labelled independent examples rather than cards from the random shoe.

Squeezing is optional and on by default. It pauses only third cards of the
Player/Banker hands you backed. Unbacked hands and all opening cards reveal automatically;
Tie-only bets reveal both hands automatically. A visible in-table prompt waits
without a timer, and explains naturals/standing hands when there is no draw to
squeeze. Bottom/right-edge mouse and touch
drags, a keyboard slider and skip buttons work within the playing surface.
Reveal timing never uses hidden card values or the predealt winner.

The board uses a casino-style dealer end, chip rack, curved Tie/Banker/Player
betting lanes and seat positions. Betting starts with empty spots. Select a chip
and tap a spot, or drag chips onto Player, Banker or Tie to add wagers without
erasing another spot. Double-click/tap doubles that spot's placed wager; Double
all, Undo, Clear and Repeat last bets operate only while betting is open. The
custom stake field and Set selected bet button provide a keyboard alternative.
Total/available chips reflect all spots; every wager settles independently and
chips clear before the next betting window.
An in-table outcome popup names Player/Banker/Tie, shows both totals and separates
the winning hand from the aggregate net result of your wagers. It passes clicks
through and fades after five seconds or clears on the next deal. The hand
highlight, phase summary and accessible result text remain after the popup.
Big Road and Bead Plate track completed results in
the sidebar, including ties, pairs, naturals and totals. Big Road stacks
streaks and handles six-row dragon tails; the displayed window scrolls while
session counts retain all outcomes. History records results, not predictions.
Visual references: [Hard Rock’s table](https://casino.hardrock.com/sacramento/blog/2023/02/history-of-baccarat)
and [Baccarat scoreboards](https://medium.com/@taaniel.sylla/baccarat-scoreboards-d994a22989d9).
Rules were checked against [MGM’s guide](https://www.mgmresorts.com/en/gamesense/guide-to-baccarat.html).
Table sequence follows [Crown's approved Baccarat rules](https://www.crownmelbourne.com.au/getsydmedia/6acbe378-a4c6-414e-9074-ab8e09d4f2aa/crown-melbourne-gaming-baccarat-rules.pdf?ext=.pdf),
with betting controls informed by [BetMGM Live Baccarat](https://help.betmgm.co.uk/hc/en-gb/articles/12186035197586-Live-Baccarat).
Third-card-only squeezing is this practice table's chosen interaction; casino
squeeze handling varies by table, and strict mini-baccarat may prohibit touching cards.

Baccarat uses only page memory: no database hands, sessions, statistics or
browser storage. Reloading resets its bankroll. Opening `/casino-games` directly
does not start a blackjack session; visiting blackjack afterwards starts its
normal session. Existing blackjack rounds remain intact when changing tabs.

Run `npm run test:baccarat` for the drawing and payout checks, and
`npx playwright test tests/browser/baccarat.spec.js` for desktop/mobile gameplay.

## Casino Games: Craps

Open **Casino Games → Craps**, or `/casino-games/craps`, for a matching felt table
with animated dice, an ON/OFF point puck, chip placement and roll explanations.
Play Pass/Don't Pass, Come/Don't Come, their true odds, Place or Buy numbers, or Field.
Click a chip then a spot, drag a chip, or use the labelled wager controls.
Double-click/tap doubles an existing spot. Drag a placed chip off the betting
layout to return that whole bet, or use the Take down menu for the selected bet
or all removable bets. Undo restores each chip change, including taking down all
bets in one action. Established Pass/Come contracts cannot be removed. Betting
locks while dice are out, and Undo cannot reverse a roll. Rolls can also be
watched without a wager.

This table uses bar 12 for Don't bets, double Field payouts on 2 and 12,
3×/4×/5× taking odds and a 6× flat-stake limit for lay odds. Place 6/8 require
$6 units; other Place numbers require $5 units. Come flats and Don't Come/lay
odds stay working on a new come-out; Place/Buy bets and Come odds are OFF.
New Pass/Don't Pass flats are accepted only on the come-out. These are stated
table choices; casino limits, Field payouts and working defaults vary.
Buy bets pay true odds less a win-only commission of 5% of the stake, rounded
up to whole dollars with a $1 minimum. Stakes stay up after wins. The default
number modes are Buy 4/10 and Place 5/6/8/9; each number can switch modes without
converting an existing wager. Both modes remain available in the betting editor.
Proposition, hardway and hop bets are outside this version.

Auto unit follows the latest successfully placed Pass/Don't Pass total, remembers
it after settlement/removal, and defaults to $5. Place 6/8 recommendations are
$6/$12/$18/$30 for $5/$10/$15/$25 bases. Selecting a chip or entering a custom
amount overrides Auto unit until it is reselected. Additions round up to legal
payout units; dragged chips preview their actual adjusted amount before release.
Existing wagers do not resize when the base changes. Undo also restores the base.

The playing view measures the browser's available width/height and responds to
resizing, mobile browser chrome and orientation changes without scrolling the
page during rolls. Rules, settings and compact-screen site navigation
open in Table details. Recent rolls sit directly below the table as miniature
two-die faces, newest first, with roll and net-result descriptions. On short
landscape screens, the custom betting editor also moves into that panel;
chips, numbers, line bets, Undo, Clear and Roll stay
on the table. Traveled contracts are marked C/DC over their number, listed in
Table details, and selected (including attached odds) through the betting editor.

Every roll shows a centred result popup over the betting layout: You won / You
lost with the net across all settled bets after Buy commission, No net change
for a zero-net settlement, or No bets decided for unresolved/watched rolls.
The dice total and point/seven-out call remain visible. The popup fades after
five seconds, clears on the next roll/reset and lets clicks pass through;
it never moves focus or scrolls the page. Its summary remains in the status
region and Table details after fading.

When a come-out establishes a point already covered by an OFF Place/Buy bet,
a small Bet options prompt offers to move that stake to an uncovered number,
take it down or keep it. Moving preserves the bet type and full stake; only
destinations that accept its legal payout increment are offered. It never moves
chips automatically. The point popup also explains that Pass wins by rolling
the point again before a 7. Field labels show this table's double payout on both
2 and 12.

Rules references are linked in the game: [MGM's guide](https://www.mgmresorts.com/en/gamesense/guide-to-craps.html),
[BCLC's rules](https://www.casinosbc.com/content/dam/casinosbc/about-games/how-to-play/craps/Rules-For-Play-Craps.pdf)
and [Massachusetts approved rules](https://massgaming.com/wp-content/uploads/Rules-Craps-and-Mini-Craps-10-08-2020.pdf).
Craps uses practice chips in page memory, writes no account statistics and resets
on reload. Changing pages preserves the current table and any blackjack round.
Run `npm run test:craps` for the integer-cent rules/settlement checks and
`npx playwright test tests/browser/craps.spec.js tests/browser/blackjack-table.spec.js`
for the new desktop/mobile table checks.

## Goals

- [ ] Practice PostgreSQL SQL syntax and features
- [x] Design and evolve database schemas
- [ ] Write and optimize analytical queries
- [ ] Experiment with indexes, constraints, and performance tuning
- [ ] Maintain a versioned library of reusable SQL queries
- [x] Connect a database to the Blackjack training application and store results
- [x] Create users under the blackjack app
- [ ] Automate testing of the UI and data in PostgreSQL

## Tech Stack

- **Game:** HTML, CSS, and JavaScript
- **API:** Node.js, Express, and `pg`
- **Database:** PostgreSQL
- **Local services:** Podman Compose

## Repository Structure

```text
.
├── index.html                 # Static browser UI
├── blackjack-game.js          # Game logic and API calls
├── images/                    # Strategy image and playing-card assets
├── backend/                   # Express API for recording sessions and hands
│   ├── server.js
│   ├── package.json
│   ├── Dockerfile
│   └── .env.example
├── database/
│   └── init/
│       └── 001_schema.sql     # Tables loaded into fresh Postgres volumes
├── docker-compose.yml         # Podman/Docker Compose services
└── .env.example               # Compose-level Postgres settings
```

## Local Setup

1. Copy the example env files and adjust values if needed.

   ```sh
   cp .env.example .env
   cp backend/.env.example backend/.env
   cp backend/.env.migrations.example backend/.env.migrations
   ```

   Use the same administrator credentials in `.env` and
   `backend/.env.migrations`. The API's `backend/.env` uses a separate role and
   password matching `DATABASE_APP_USER` / `DATABASE_APP_PASSWORD` in the
   migration file. Restrict the secret files to permission `600`.

2. Initialize the database, provision the API role, then start the API.

   ```sh
   podman-compose up -d postgres
   podman-compose build postgres api migrate
   bash scripts/migrate.sh
   podman-compose up -d api
   ```

3. Open `http://localhost:3001` in a browser to play the game.

The API serves the browser game at the same address so secure, HttpOnly login cookies work locally. Opening `index.html` directly is still useful for game-only development, but account cookies may be restricted by the browser in `file://` mode.

The SQL files in `database/init/` run automatically when Podman creates a new Postgres data volume. If `blackjack_pgdata` already exists, Podman will keep the current database as-is. Apply any pending migrations to an existing database with the versioned migration runner:

```sh
podman-compose run --rm migrate
```

The runner records applied files and their checksums in `schema_migrations`, prevents concurrent migration runs, and applies each pending migration transactionally. The release service also provisions the restricted API role. See [database/README.md](database/README.md) for the migration workflow, existing-server transition, and integration tests.

## Accounts and Google sign-in

Email/password accounts work without extra configuration. Passwords are stored as salted PBKDF2-SHA256 hashes, and login tokens are kept in expiring HttpOnly cookies. Anonymous sessions are linked to the account when a player signs in.

The stats card can switch between the current browser session and cumulative user totals. Session snapshots are stored in PostgreSQL and associated through `sessions.user_id`; saving the same snapshot again updates it rather than double-counting it.

Google sign-in is optional. To enable it:

1. Create an OAuth 2.0 **Web application** client in Google Cloud.
2. Add `http://localhost:3001` as an authorized JavaScript origin for local development, plus the deployed HTTPS origin later.
3. Set `GOOGLE_CLIENT_ID` in `backend/.env` to that web client ID.
4. Rebuild the API with `podman-compose up -d --build api`.

The Google button is enabled automatically when the API reports a configured client ID. Google ID tokens are verified by the backend with Google's official Node.js library before an account is created or a session is linked.

## Production security

See [SECURITY.md](SECURITY.md) for the threat checklist and deployment requirements. To protect account creation with Cloudflare Turnstile, set `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `TURNSTILE_EXPECTED_HOSTNAME`, and `REQUIRE_SIGNUP_CAPTCHA=true` in `backend/.env`. Keep PostgreSQL on a private network and use a dedicated least-privilege database role in production.

For local `file://` play, `backend/.env.example` enables `ALLOW_FILE_ORIGIN=true`. Before deploying publicly, set `ALLOW_FILE_ORIGIN=false` and set `ALLOWED_ORIGINS` to the deployed frontend origin only.

## Useful Commands

### Gameplay checks

Run `npm run test:sim` for deterministic gameplay regressions followed by 1,000
random rounds. `npm run test:sim:long` runs 10,000 random rounds. Every run checks
opening blackjack, insurance, win/loss/push, surrender, doubling, splits and
resplits, bankroll restrictions, monetary rounding, decision feedback, review,
shoe transitions, card scoring and strategy-chart fallbacks.

Random play is seeded so failures can be reproduced. Supply the round count and
seed directly, for example `node tests/blackjack-sim.js 10000 42`. The default
seed is `123456789`; try additional seeds for varied play. Output lists the
deterministic coverage and seed. The checker uses a mock DOM and mock API, so
real browser layout, navigation, account flows and persistence still require
browser/API integration checks. This is rule and transition coverage, not an
exhaustive enumeration of all possible shoes.

### Real browser checks

Install the browser-test dependencies once, then run the desktop and mobile
Chromium suites:

```sh
npm ci
npm ci --prefix backend
npx playwright install chromium
npm run test:browser
```

On Linux CI, use `npx playwright install --with-deps chromium` to install browser
system dependencies too. The suite starts a dedicated local Express server on
port 3101 and tests the actual served scripts, security headers, DOM events,
split-ace transitions, navigation, login-dialog focus/error recovery,
login/logout controls, session/user statistics tabs, review and
four-hand responsive layout. All `/api/` data requests are intercepted; no
PostgreSQL service or real accounts are used. Server-side authentication and
database persistence remain covered by the separate integration tests.

Failures save screenshots and Playwright traces under ignored `test-results/`.
The browser job runs on pull requests and blocks staging/production deployment
when it fails. Add scenarios here for browser-specific bugs, alongside simulation
cases for the underlying game rules.

### Services

```sh
podman-compose up --build
podman-compose down
podman ps
podman logs blackjack-api
podman logs blackjack-postgres
```

The same Compose file can also be used with Docker-compatible deployment tooling later because it builds standard container images.

Learning lessons, glossary terms and chart hand types now have individual URLs,
server-rendered explanations, canonical metadata and sitemap entries. In-page
navigation retains the practice game. Short glossary pages explain individual
terms; inclusion in the sitemap does not guarantee indexing.

AdSense placements and a consent-gated loader are prepared but live serving is
blocked pending account review, publisher IDs, privacy review and publication
of Google's consent message. The `/privacy` draft and Google CMP adapter are
prepared; the privacy wording and dashboard steps still need Aaron's review.
See [AdSense preparation](docs/adsense.md).

## Strategy simulations

Open **Simulation** (`/simulation`) to choose a betting and playing preset, edit
hand decisions for hard/soft totals and pairs, and run 1,000, 10,000 or 100,000
rounds. A round is one initial deal and may resolve multiple split hands. Runs
use an independent bankroll and never affect Practice statistics. Anonymous
visitors can run simulations; signed-in runs are associated with their account.

The server uses a six-deck shoe, the trainer's strategy recommendations and
settlements, S17, late surrender, doubles after splitting, and up to four hands
with one card per split ace. Half-bet payouts round down to whole dollars,
matching Practice. Unavailable custom actions fall back to the selected legal playing preset.
Martingale uses the whole round's net result (including insurance and splits):
double after loss, reset after profit, unchanged after break-even. Opening bets
are capped at the chosen table limit; stop when the bankroll cannot fund the
next required bet. Splits/doubles may increase total exposure above that limit.

`POST /api/simulations` accepts `rounds`, `bankroll`, `baseBet`, `tableLimit`,
`betting` (a preset ID), `playing` (a preset ID, default `basic`),
`insurance` (boolean), and `overrides` (for
example `{"hard:16:10":"stand"}`). Monetary API values are integer cents in
whole-dollar multiples. Amounts range from $1 to $1,000,000. Overrides use
`hard:4..20`, `soft:12..20`, or `pair:2..11`, followed by dealer value `2..11`;
11 means ace. Pair overrides precede total overrides. Actions are `hit`, `stand`,
`double`, `split` (pairs only), and `surrender`.

CPU work runs in worker threads: at most two active runs per API process, no
queue, three accepted runs per IP per minute, and a 20-second worker deadline.
Busy responses use 503, rate limits use 429, both with Retry-After. Limits are
per process and reset on restart; a multi-instance deployment needs shared
admission controls. Existing API Origin, JSON size and request limits apply.

Apply migration `005_simulation_runs.sql` and rerun role provisioning through
`db:prepare` before using the endpoint. One row stores the server-generated seed,
engine version, settings, aggregate outcomes and at most 502 sampled chart points.
No individual hands/cards/decisions are persisted. Results are returned only after
the summary is saved; database failures return an error. Run history/retrieval,
strategy persistence across reloads and retention scheduling are not implemented.
The chart samples can omit peaks; maximum drawdown uses every round boundary.
A single run is not an estimate of expected return or a profit guarantee.

Run `npm run test:simulation --prefix backend` for deterministic engine, browser
strategy parity, worker, and API tests (database writes are mocked in these API
tests). `npm run test:database --prefix backend` also checks migration/role access
against an explicitly configured isolated PostgreSQL instance. Browser tests cover
strategy editing, charts, early stopping, error recovery and navigation.

### Strategy guide and downloads

The **Strategies** page (`/strategies`) and individual `/strategies/<id>` pages
explain each preset with rules, examples, pros/cons and research links. Their
content is server-rendered and readable without JavaScript. The shared catalog
in `strategy-catalog.cjs` supplies the guide, selectors and server allowlists.

Betting IDs: `flat`, `martingale`, `paroli` (three profitable rounds per cycle),
`dalembert`, `fibonacci` (starts at the second 1), `wave`, and `pulse`.
Playing IDs: `basic`, `mimic`, `never-bust`, `chase20`, and `split-party`.
Wave, Pulse, Chase 20 and Split party are original experiments. The guide labels
known poor playing strategies explicitly. Custom decisions take priority over
presets; changing a preset preserves the overrides. Reset restores basic play
and clears overrides, while retaining the selected betting system.

All progression decisions use total round net. Break-even pauses established
progressions; Wave/Pulse advance each round. Every opening wager is capped.
Martingale/D’Alembert update from the capped wager. Fibonacci holds at the first
sequence entry reaching the cap, so no unbounded progression debt accumulates.
These simulator adaptations are specified in the guide. Engine version 2 records
the new playing-preset behavior; no schema change is needed for these settings.

Simulation results download as JSON (full response plus units/rule notes) or CSV
(section/metric/round/value/unit rows, including settings, overrides, outcomes and
sampled profit points). Money in both data formats is integer USD cents. Downloads
use the completed run snapshot even if form settings subsequently change. The
profit and round-outcome charts each export as standalone SVG or 2400-pixel-wide
PNG with settings, run ID, seed, engine version and chart caveats.

The **Charts** page exports its selected strategy table as CSV, SVG or PNG,
including the current hand type, double/split affordability and surrender toggle.
All files are generated locally in the browser; exports make no additional API
requests and do not save simulated hands. No new download dependencies or CSP
exceptions are required. PNG uses canvas drawing; SVG contains self-contained
shapes, labels and colors, without scripts or external images.

Research reviewed 26 October 2026: Wizard of Odds on
[betting systems](https://wizardofodds.com/gambling/betting-systems/),
[anti-Martingale](https://wizardofodds.com/gambling/anti-martingale/),
[Fibonacci](https://wizardofodds.com/gambling/fibonacci/) and
[blackjack basics](https://wizardofodds.com/games/blackjack/basics/), plus
Crane and Shafer’s [Risk is random](https://probabilityandfinance.com/articles/57.pdf).
Source analyses use their own game rules; the guide does not reuse their
numerical house-edge estimates as predictions for this trainer.

## Card counting training

**Card counting** (`/counting`) offers card-tag, running-count and true-count
arithmetic drills for Hi-Lo, KO, Red Seven, Hi-Opt I/II, Omega II, Zen and Wong
Halves. Configure 1/2/6/8 decks, paired reveals, penetration, hints and an optional
aces-seen side count. Answers receive immediate feedback, accuracy and streaks.
Changing settings resets the drill; in-page navigation preserves it. No account,
API writes or Practice bankroll changes are involved.

Balanced systems start at zero; true-count drills use exact remaining cards / 52
and truncate toward zero, stopping with at least one card left. KO and Red Seven
also start at zero **for arithmetic practice only**; their published starting
counts and indexes must not be applied to this practice total. Unbalanced systems
have no true-count drill. Lessons and linked research explain these distinctions;
this is not a full betting/index implementation or an exhaustive system catalog.
Run `node node_modules/@playwright/test/cli.js test tests/browser/counting.spec.js`
for desktop/mobile drill checks.
