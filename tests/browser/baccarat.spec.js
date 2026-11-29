import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
    page.baccaratErrors = [];
    page.trackingWrites = [];
    page.allowBlackjackTracking = false;
    page.on("pageerror", error => page.baccaratErrors.push(error.message));
    page.on("response", response => {
        if (!response.url().includes("/api/") && response.status() >= 400) page.baccaratErrors.push(`${response.status()} ${response.url()}`);
    });
    await page.route("https://static.cloudflareinsights.com/**", route => route.fulfill({ contentType: "application/javascript", body: "" }));
    await page.route("**/api/**", route => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (["/api/sessions", "/api/session-stats", "/api/hands"].includes(path) && request.method() === "POST") page.trackingWrites.push(path);
        if (path === "/api/auth/me") return route.fulfill({ status: 401, json: { error: "Not signed in" } });
        if (path === "/api/auth/config") return route.fulfill({ json: { googleClientId: "", turnstileSiteKey: "" } });
        return route.fulfill({ json: {} });
    });
    await page.goto("/casino-games");
    await expect(page.locator("#baccaratDeal")).toBeVisible();
    await page.waitForFunction(() => !!window.__BACCARAT_TEST__);
    await page.locator("#baccaratSqueeze").uncheck();
});

test.afterEach(async ({ page }) => {
    expect(page.baccaratErrors).toEqual([]);
    if (!page.allowBlackjackTracking) expect(page.trackingWrites).toEqual([]);
});

async function rig(page, ranks) {
    await page.locator("#baccaratSqueeze").uncheck();
    await page.evaluate(ranks => window.__BACCARAT_TEST__.setShoe(ranks.map((rank, index) => ({ rank, suit: ["S", "H", "D", "C"][index % 4] }))), ranks);
}

async function finish(page) {
    await expect(page.locator("#baccaratDeal")).toBeEnabled({ timeout: 10000 });
}

test("natural Banker win pays exact commission; reload resets without saved hands or sessions", async ({ page }) => {
    await rig(page, ["7", "9", "K", "Q", "2", "3"]);
    await page.getByRole("radio", { name: /Banker/ }).check();
    await page.locator("#baccaratBetAmount").fill("20");
    await page.locator("#baccaratDeal").click();
    await expect(page.locator("#baccaratReset")).toBeDisabled();
    await finish(page);
    await expect(page.locator("#baccaratStatus")).toContainText("Banker wins: Player 7, Banker 9");
    await expect(page.locator("#baccaratStatus")).toContainText("wins $19.00 after 5% commission; $39.00 returned");
    await expect(page.locator("#baccaratBankroll")).toHaveText("$1,019.00");
    await expect(page.locator("#baccaratPlayerCards img")).toHaveCount(2);
    await expect(page.locator("#baccaratBankerCards img")).toHaveCount(2);
    await expect(page.locator("#baccaratReasons li")).toHaveCount(1);
    await expect(page.locator('#statsHands')).not.toBeVisible();
    await page.reload();
    await expect(page.locator("#baccaratBankroll")).toHaveText("$1,000.00");
    await expect(page.locator("#baccaratReasons li")).toHaveCount(0);
});

test("signed-in baccarat and logout also avoid hand and session tracking", async ({ page }) => {
    await page.route("**/api/auth/me", route => route.fulfill({ json: { user: { displayName: "Baccarat learner", email: "learner@example.test" } } }));
    await page.reload();
    await expect(page.locator("#accountName")).toHaveText("Baccarat learner");
    await page.waitForFunction(() => !!window.__BACCARAT_TEST__);
    await rig(page, ["9", "7", "K", "Q", "2", "3"]);
    await page.locator("#baccaratDeal").click();
    await finish(page);
    await page.locator("#logoutBtn").click();
    await expect(page.locator("#openAuthBtn")).toBeVisible();
    await expect(page.locator("#baccaratBankroll")).toHaveText("$1,025.00");
    expect(page.trackingWrites).toEqual([]);
});

test("signing in from baccarat does not create a tracking session through authentication", async ({ page }) => {
    let loginBody;
    await page.route("**/api/auth/login", route => {
        loginBody = route.request().postDataJSON();
        return route.fulfill({ json: { user: { displayName: "Baccarat learner", email: "learner@example.test" } } });
    });
    await page.locator("#openAuthBtn").click();
    await page.locator('#loginForm input[name="email"]').fill("learner@example.test");
    await page.locator('#loginForm input[name="password"]').fill("practice-password");
    await page.locator('#loginForm button[type="submit"]').click();
    await expect(page.locator("#accountName")).toHaveText("Baccarat learner");
    expect(loginBody).not.toHaveProperty("sessionId");
    expect(page.trackingWrites).toEqual([]);
});

for (const fixture of [
    { name: "Player stands and Banker draws", ranks: ["7", "4", "K", "Q", "9", "2"], playerCards: 2, bankerCards: 3, rule: "Banker draws on 4. Player stood", row: "banker-4" },
    { name: "Banker 3 stands against Player third card 8", ranks: ["2", "3", "K", "Q", "8", "K"], playerCards: 3, bankerCards: 2, rule: "Banker stands on 3. Player’s third-card value is 8", row: "banker-3" },
    { name: "Banker 6 draws against Player third card 6", ranks: ["2", "6", "K", "Q", "6", "3"], playerCards: 3, bankerCards: 3, rule: "Banker draws on 6. Player’s third-card value is 6", row: "banker-6" },
]) {
    test(`${fixture.name} with a matching explanation and rule highlight`, async ({ page }) => {
        await rig(page, fixture.ranks);
        await page.locator("#baccaratDeal").click();
        await finish(page);
        await expect(page.locator("#baccaratPlayerCards img")).toHaveCount(fixture.playerCards);
        await expect(page.locator("#baccaratBankerCards img")).toHaveCount(fixture.bankerCards);
        await expect(page.locator("#baccaratReasons")).toContainText(fixture.rule);
        await expect(page.locator(`[data-baccarat-rule="${fixture.row}"]`)).toHaveClass(/baccarat-current-rule/);
    });
}

test("ties push main bets and pay the Tie bet at 8:1; each deal replaces its explanations", async ({ page }) => {
    for (const [choice, bankroll] of [["player", "$1,000.00"], ["banker", "$1,000.00"], ["tie", "$1,160.00"]]) {
        await rig(page, ["9", "9", "K", "Q", "2", "3"]);
        await page.locator(`input[name="baccaratBet"][value="${choice}"]`).check();
        await page.locator("#baccaratBetAmount").fill("20");
        await page.locator("#baccaratDeal").click();
        await finish(page);
        await expect(page.locator("#baccaratBankroll")).toHaveText(bankroll);
        await expect(page.locator("#baccaratStatus")).toContainText(choice === "tie" ? "wins $160.00" : "bet pushes");
        await expect(page.locator("#baccaratReasons li")).toHaveCount(1);
    }
    await page.locator("#baccaratReset").click();
    await expect(page.locator("#baccaratBankroll")).toHaveText("$1,000.00");
});

test("only third-card draws pause for peeling on mouse and touch", async ({ page }, testInfo) => {
    await rig(page, ["2", "2", "K", "Q", "6", "3"]);
    await page.locator("#baccaratSqueeze").check();
    await page.locator("#baccaratDeal").click();
    const card = page.locator(".squeeze-card");
    await expect(card).toHaveAttribute("aria-label", /Squeeze Player card 3/);
    await expect(page.locator("#baccaratPlayerCards .dealt")).toHaveCount(2);
    await expect(page.locator("#baccaratBankerCards .dealt")).toHaveCount(2);
    await expect(page.locator("#baccaratPlayerTotal")).toHaveText("Total: 2");
    await expect(page.locator("#baccaratBankerTotal")).toHaveText("Total: 2");
    await expect(card.locator("img")).toHaveAttribute("alt", "");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await card.scrollIntoViewIfNeeded();
    const box = await card.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height - 6;
    if (testInfo.project.use.hasTouch) {
        const session = await page.context().newCDPSession(page);
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - 35 }] });
        await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await session.detach();
    } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y - 35, { steps: 5 });
        await page.mouse.up();
    }
    expect(Number(await page.locator("#baccaratPeel").inputValue())).toBeGreaterThan(10);
    expect(Number(await page.locator("#baccaratPeel").inputValue())).toBeLessThan(100);
    await expect(page.locator("#baccaratPlayerTotal")).toHaveText("Total: 2");
    await page.locator("#baccaratPeel").focus();
    await page.keyboard.press("End");
    await expect(page.locator("#baccaratPlayerTotal")).toHaveText("Total: 8");
    await finish(page);
    await expect(page.locator("#baccaratBankerTotal")).toHaveText("Total: 5");
    await expect(page.locator("#baccaratBankerCards .dealt")).toHaveCount(3);
    await expect(page.locator("#baccaratStatus")).toContainText("Player wins");
    await expect(page.locator("#baccaratSqueeze")).toBeChecked();
});

test("navigation preserves only the backed hand's pending draw and keyboard reveal completes play", async ({ page }) => {
    await rig(page, ["2", "2", "K", "Q", "6", "3"]);
    await page.locator("#baccaratSqueeze").check();
    await page.locator("#baccaratDeal").click();
    await expect(page.locator(".squeeze-card")).toHaveAttribute("aria-label", /Player card 3/);
    await page.locator('.account-nav a[href="/learn"]').click();
    await expect(page.locator("#learnHeading")).toBeVisible();
    await page.locator('.account-nav a[href="/casino-games"]').click();
    await expect(page.locator(".squeeze-card")).toHaveAttribute("aria-label", /Player card 3/);
    await page.locator(".squeeze-card").focus();
    await page.keyboard.press("Enter");
    await finish(page);
    await expect(page.locator("#baccaratPlayerTotal")).toHaveText("Total: 8");
    await expect(page.locator("#baccaratBankerTotal")).toHaveText("Total: 5");
    expect(await page.locator("#statsHands").textContent()).toBe("0");
    expect(await page.evaluate(() => sessionStats.rounds)).toBe(0);
});

test("entering blackjack from baccarat starts its usual session and preserves its active round", async ({ page }) => {
    page.allowBlackjackTracking = true;
    await page.locator('.account-nav a[href="/"]').click();
    await expect.poll(() => page.trackingWrites.filter(path => path === "/api/sessions").length).toBe(1);
    await page.locator("#newGameBtn").click();
    const cards = await page.locator("#playerHandsUI").textContent();
    const bankroll = await page.locator("#bankrollAmt").textContent();
    await page.locator('.account-nav a[href="/casino-games"]').click();
    await expect(page.locator("#baccaratTable")).toBeVisible();
    await page.locator('.account-nav a[href="/"]').click();
    await expect(page.locator("#playerHandsUI")).toHaveText(cards);
    await expect(page.locator("#bankrollAmt")).toHaveText(bankroll);
    expect(page.trackingWrites.filter(path => path === "/api/sessions")).toHaveLength(1);
});

test("invalid bets do not deal or change the bankroll and mobile content fits", async ({ page }) => {
    for (const value of ["0", "1.5", "1001", ""]) {
        await page.locator("#baccaratBetAmount").fill(value);
        await page.locator("#baccaratDeal").click();
        await expect(page.locator("#baccaratPlayerCards img")).toHaveCount(0);
        await expect(page.locator("#baccaratBankroll")).toHaveText("$1,000.00");
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator(".baccarat-rule-table")).toBeVisible();
});

test("baccarat route serves rules and metadata even without JavaScript", async ({ browser }, testInfo) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: testInfo.project.use.viewport });
    try {
        const page = await context.newPage();
        await page.goto("http://127.0.0.1:3101/casino-games");
        await expect(page).toHaveTitle(/Baccarat Practice/);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://blackjack-trainer.co/casino-games");
        await expect(page.locator("#casino-gamesHeading")).toBeVisible();
        await expect(page.locator(".baccarat-rule-table tbody tr")).toHaveCount(6);
        await expect(page.locator("#gamePage")).toBeHidden();
    } finally {
        await context.close();
    }
});

test("normal play explains fixed draws and stands without asking for decisions", async ({ page }) => {
    await rig(page, ["2", "3", "K", "Q", "8", "K"]);
    await page.locator("#baccaratDeal").click();
    await finish(page);
    await expect(page.locator("#baccaratPlayerCards .dealt")).toHaveCount(3);
    await expect(page.locator("#baccaratBankerCards .dealt")).toHaveCount(2);
    await expect(page.locator("#baccaratCoachReason")).toContainText("Banker stands on 3");
    await expect(page.locator("#baccaratCoachReason")).toContainText("third-card value is 8");
    await expect(page.locator("#baccaratReasons")).toContainText("Player must draw on 0–5");
    await expect(page.locator('#baccaratDraw, #baccaratStand, #baccaratContinue, #baccaratMode')).toHaveCount(0);
});

test("fast play is the default and natural hands finish with an explanation", async ({ page }) => {
    await page.reload();
    await page.waitForFunction(() => !!window.__BACCARAT_TEST__);
    await expect(page.locator("#baccaratSqueeze")).not.toBeChecked();
    await rig(page, ["9", "7", "K", "Q", "2", "3"]);
    await page.locator("#baccaratDeal").click();
    await expect(page.locator("#baccaratDeal")).toBeEnabled({ timeout: 3000 });
    await expect(page.locator("#baccaratCoachReason")).toContainText("neither hand draws");
    await expect(page.locator("#baccaratPlayerWins")).toHaveText("1");
    await expect(page.locator("#baccaratBankerWins")).toHaveText("0");
});

test("focused lessons show the selected Banker total without claiming a real shoe", async ({ page }) => {
    await page.locator("#baccaratScenario").selectOption("banker-6");
    await page.locator('[data-baccarat-chip="100"]').click();
    await expect(page.locator("#baccaratBetAmount")).toHaveValue("100");
    await page.locator("#baccaratDeal").click();
    await finish(page);
    await expect(page.locator("#baccaratReasons")).toContainText(/Banker (draws|stands) on 6/);
    await expect(page.locator("#baccaratShoeCount")).toContainText("independent hands");
});

test("extended navigation has consistent icons and stays within the viewport", async ({ page }, testInfo) => {
    const nav = page.locator('.account-bar');
    const box = await nav.boundingBox();
    expect(box.width).toBeLessThanOrEqual(page.viewportSize().width);
    if (testInfo.project.name.startsWith("desktop")) expect(box.width).toBeGreaterThan(1000);
    await expect(page.locator('.account-nav a[href="/strategies"] span[aria-hidden="true"]')).toHaveText("♜");
    await expect(page.locator('.account-nav a[href="/casino-games"]')).toContainText("Casino Games");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const legacy = await page.request.get('/other-games', { maxRedirects: 0 });
    expect(legacy.status()).toBe(301);
    expect(legacy.headers().location).toBe('/casino-games');
});

test("right-edge peeling curls inward and a cancelled drag can still be revealed", async ({ page }) => {
    await rig(page, ["7", "4", "K", "Q", "9", "2"]);
    await page.getByRole("radio", { name: /Banker/ }).check();
    await page.locator("#baccaratSqueeze").check();
    await page.locator("#baccaratDeal").click();
    const card = page.locator('.squeeze-card');
    await expect(card).toHaveAttribute("aria-label", /Banker card 3/);
    await card.scrollIntoViewIfNeeded();
    const box = await card.boundingBox();
    // Third cards are rotated; stay inside the actual face, not its bounding-box corner.
    const edgeX = box.x + box.width * .8;
    await page.mouse.move(edgeX, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(edgeX - 18, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect(card).toHaveAttribute('data-peel-edge', 'right');
    expect(Number(await page.locator('#baccaratPeel').inputValue())).toBeGreaterThan(0);
    await expect(page.locator('#baccaratBankerTotal')).toHaveText('Total: 4');
    await card.dispatchEvent('pointercancel');
    await page.locator('#baccaratRevealAll').click();
    await finish(page);
    await expect(page.locator('#baccaratHandsPlayed')).toHaveText('1');
});

test("a six-card deal stays inside a narrow phone table", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await rig(page, ["2", "2", "K", "Q", "6", "3"]);
    await page.locator('#baccaratDeal').click();
    await finish(page);
    await expect(page.locator('.baccarat-card')).toHaveCount(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const table = await page.locator('.baccarat-felt').boundingBox();
    for (const card of await page.locator('.baccarat-card').all()) {
        const box = await card.boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(table.x);
        expect(box.x + box.width).toBeLessThanOrEqual(table.x + table.width);
    }
});

for (const ranks of [["9", "7", "K", "Q", "2", "3"], ["7", "6", "K", "Q", "2", "3"]]) {
    test(`opening cards complete ${ranks[0] === "9" ? "a natural" : "a standing hand"} without manual reveals`, async ({ page }) => {
        await rig(page, ranks);
        await page.locator('#baccaratSqueeze').check();
        // Observe every UI state, not just the completed hand.
        await page.evaluate(() => {
            window.revealPauses = [];
            window.revealObserver = new MutationObserver(() => {
                if (!document.getElementById('baccaratSqueezeControls').hidden) window.revealPauses.push('manual reveal');
            });
            window.revealObserver.observe(document.getElementById('baccaratSqueezeControls'), { attributes: true, attributeFilter: ['hidden'] });
        });
        await page.locator('#baccaratDeal').click();
        await finish(page);
        expect(await page.evaluate(() => { window.revealObserver.disconnect(); return window.revealPauses; })).toEqual([]);
        await expect(page.locator('.squeeze-card')).toHaveCount(0);
        await expect(page.locator('#baccaratPlayerCards .dealt')).toHaveCount(2);
        await expect(page.locator('#baccaratBankerCards .dealt')).toHaveCount(2);
        await expect(page.locator('#baccaratSqueezeControls')).toBeHidden();
    });
}

test("Player's only third card is peeled while Banker stands", async ({ page }) => {
    await rig(page, ['2', '3', 'K', 'Q', '8', 'K']);
    await page.locator('#baccaratSqueeze').check();
    await page.locator('#baccaratDeal').click();
    await expect(page.locator('.squeeze-card')).toHaveAttribute('aria-label', /Player card 3/);
    await expect(page.locator('#baccaratBankerCards .dealt')).toHaveCount(2);
    await page.locator('#baccaratReveal').click();
    await finish(page);
    await expect(page.locator('#baccaratBankerCards .dealt')).toHaveCount(2);
    await expect(page.locator('#baccaratHandsPlayed')).toHaveText('1');
});

for (const bet of ['player', 'banker', 'tie']) {
    test(`squeeze is restricted to the backed ${bet} hand and never pauses the opponent`, async ({ page }) => {
        await rig(page, ['2', '2', 'K', 'Q', '6', '3']);
        await page.locator(`input[name="baccaratBet"][value="${bet}"]`).check();
        await page.locator('#baccaratSqueeze').check();
        await page.evaluate(() => {
            window.squeezeSides = [];
            window.squeezeObserver = new MutationObserver(() => {
                if (!document.getElementById('baccaratSqueezeControls').hidden) {
                    const label = document.querySelector('.squeeze-card')?.getAttribute('aria-label');
                    if (label) window.squeezeSides.push(label);
                }
            });
            window.squeezeObserver.observe(document.getElementById('baccaratSqueezeControls'), { attributes: true, attributeFilter: ['hidden'] });
        });
        await page.locator('#baccaratDeal').click();
        if (bet !== 'tie') {
            await expect(page.locator('.squeeze-card')).toHaveAttribute('aria-label', new RegExp(`${bet === 'player' ? 'Player' : 'Banker'} card 3`));
            if (bet === 'banker') await expect(page.locator('#baccaratPlayerTotal')).toHaveText('Total: 8');
            await page.locator('#baccaratReveal').click();
        }
        await finish(page);
        const paused = await page.evaluate(() => { window.squeezeObserver.disconnect(); return window.squeezeSides; });
        if (bet === 'tie') expect(paused).toEqual([]);
        else { expect(paused.length).toBeGreaterThan(0); expect(paused.every(label => label.includes(bet === 'player' ? 'Player card 3' : 'Banker card 3'))).toBe(true); }
        await expect(page.locator('.baccarat-card.dealt')).toHaveCount(6);
        await expect(page.locator('#baccaratHandsPlayed')).toHaveText('1');
    });
}

for (const [bet, ranks] of [['player', ['7', '4', 'K', 'Q', '9', '2']], ['banker', ['2', '3', 'K', 'Q', '8', 'K']]]) {
    test(`no squeeze when ${bet} stands and only the other hand draws`, async ({ page }) => {
        await rig(page, ranks);
        await page.locator(`input[name="baccaratBet"][value="${bet}"]`).check();
        await page.locator('#baccaratSqueeze').check();
        await page.locator('#baccaratDeal').click();
        await finish(page);
        await expect(page.locator('#baccaratSqueezeControls')).toBeHidden();
        await expect(page.locator('.baccarat-card.dealt')).toHaveCount(5);
    });
}

test('results tracker records bead order, streaks, ties and totals after completed hands', async ({ page }) => {
    for (const ranks of [['9','7','K','Q','2','3'],['9','7','K','Q','2','3'],['9','9','K','Q','2','3'],['7','9','K','Q','2','3']]) {
        await rig(page,ranks); await page.locator('#baccaratDeal').click(); await finish(page);
    }
    await expect(page.locator('#baccaratRoad li')).toHaveCount(4);
    await expect(page.locator('#baccaratBigRoad li')).toHaveCount(3);
    await expect(page.locator('#baccaratTrackerPlayer')).toHaveText('2');
    await expect(page.locator('#baccaratTrackerBanker')).toHaveText('1');
    await expect(page.locator('#baccaratTrackerTie')).toHaveText('1');
    await expect(page.locator('#baccaratBigRoad li').nth(1)).toHaveAttribute('aria-label', /1 tie/);
    await expect(page.locator('#baccaratRoad li').nth(2)).toHaveAttribute('data-winner','tie');
    await expect(page.locator('#baccaratBigRoad li').nth(0).locator('.road-natural')).toHaveCount(1);
    await expect(page.locator('#baccaratHistoryCount')).toHaveText('4 dealt');
});
