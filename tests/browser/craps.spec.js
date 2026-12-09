import { test, expect } from "@playwright/test";

const route = "/casino-games/craps";
const format = value => value.toLocaleString("en-AU", { style: "currency", currency: "AUD" });
const spot = (page, key) => page.locator(`[data-craps-bet="${key}"]`);

test.beforeEach(async ({ page }) => {
    page.crapsErrors = [];
    page.crapsWrites = [];
    page.allowBlackjackTracking = false;
    page.on("pageerror", error => page.crapsErrors.push(error.message));
    page.on("response", response => {
        if (!response.url().includes("/api/") && response.status() >= 400) page.crapsErrors.push(`${response.status()} ${response.url()}`);
    });
    await page.route("https://static.cloudflareinsights.com/**", request => request.fulfill({ contentType: "application/javascript", body: "" }));
    await page.route("**/api/**", request => {
        const url = new URL(request.request().url());
        if (request.request().method() === "POST") page.crapsWrites.push(url.pathname);
        if (url.pathname === "/api/auth/me") return request.fulfill({ status: 401, json: { error: "Not signed in" } });
        if (url.pathname === "/api/auth/config") return request.fulfill({ json: { googleClientId: "", turnstileSiteKey: "" } });
        return request.fulfill({ json: {} });
    });
    await page.goto(route);
    await expect(page.locator("#crapsHeading")).toBeVisible();
    await page.waitForFunction(() => Boolean(window.__CRAPS_TEST__));
    await setPace(page, "quick");
});

test.afterEach(async ({ page }) => {
    expect(page.crapsErrors).toEqual([]);
    if (!page.allowBlackjackTracking) expect(page.crapsWrites).toEqual([]);
});

async function settings(page, action) {
    await page.locator("#crapsDetailsOpen").click();
    await action();
    await page.locator("#crapsDetailsClose").click();
}
async function setPace(page, value) { await settings(page, () => page.locator("#crapsPace").selectOption(value)); }

async function state(page) {
    return page.evaluate(() => window.__CRAPS_TEST__.getState());
}

async function select(page, key, dollars) {
    await page.locator("#crapsBetSelect").selectOption(key);
    if (dollars !== undefined) await page.locator("#crapsBetAmount").fill(String(dollars));
}

async function add(page, key, dollars) {
    await select(page, key, dollars);
    const previous = (await state(page)).bets[key] || 0;
    await page.locator("#crapsAdd").click();
    await expect.poll(async () => (await state(page)).bets[key]).toBe(previous + dollars * 100);
    await expect(spot(page, key)).toHaveAttribute("data-stake", String(previous / 100 + dollars));
}

async function roll(page, dice) {
    await page.evaluate(dice => window.__CRAPS_TEST__.setRolls([dice]), dice);
    const previous = (await state(page)).rollCount;
    await page.locator("#crapsRoll").click();
    await expect.poll(async () => (await state(page)).rollCount).toBe(previous + 1);
    await expect(page.locator("#crapsPhase")).toHaveAttribute("data-phase", "betting", { timeout: 10000 });
    await expect(page.locator("#crapsDiceText")).toContainText(String(dice[0] + dice[1]));
}

async function balances(page, wealth, available, table) {
    await expect(page.locator("#crapsBankroll")).toHaveText(format(wealth));
    await expect(page.locator("#crapsAvailable")).toHaveText(format(available));
    await expect(page.locator("#crapsTotalBet")).toHaveText(format(table));
}

test("come-out natural pays Pass and does not change the shooter", async ({ page }) => {
    await add(page, "pass", 10);
    await balances(page, 1000, 990, 10);
    await roll(page, [3, 4]);
    await balances(page, 1010, 1010, 0);
    expect((await state(page)).point).toBeNull();
    expect((await state(page)).lastRoll.sevenOut).toBe(false);
    await expect(page.locator("#crapsShooter")).toHaveText("1");
    await expect(page.locator("#crapsCall")).toContainText(/come-out/i);
    await expect(page.locator("#crapsReasons")).toContainText(/pass.*win/i);
    await expect(page.locator("#crapsHistory li")).toHaveCount(1);
});

test("come-out craps loses Pass while Don't Pass wins; bar 12 pushes", async ({ page }) => {
    await add(page, "pass", 10);
    await add(page, "dontPass", 10);
    await roll(page, [1, 2]);
    await balances(page, 1000, 1000, 0);
    await expect(page.locator("#crapsReasons")).toContainText(/dontPass.*win|Don.t Pass.*win/i);
    await add(page, "pass", 10);
    await add(page, "dontPass", 10);
    await roll(page, [6, 6]);
    await balances(page, 990, 980, 10);
    await expect(spot(page, "dontPass")).toHaveAttribute("data-stake", "10");
    await expect(page.locator("#crapsReasons")).toContainText(/12.*push|push.*12/i);
    expect((await state(page)).point).toBeNull();
    await expect(page.locator("#crapsShooter")).toHaveText("1");
});

test("making a point pays true odds and keeps the shooter; seven-out changes shooter", async ({ page }) => {
    await add(page, "pass", 10);
    await roll(page, [3, 3]);
    expect((await state(page)).point).toBe(6);
    await expect(page.locator("#crapsPuck")).toHaveText("ON");
    await add(page, "passOdds", 50);
    await roll(page, [4, 2]);
    await balances(page, 1070, 1070, 0);
    await expect(page.locator("#crapsPuck")).toHaveText("OFF");
    await expect(page.locator("#crapsCall")).toContainText(/same shooter/i);
    await expect(page.locator("#crapsShooter")).toHaveText("1");
    await add(page, "pass", 10);
    await roll(page, [1, 4]);
    await roll(page, [3, 4]);
    await balances(page, 1060, 1060, 0);
    await expect(page.locator("#crapsShooter")).toHaveText("2");
    await expect(page.locator("#crapsCall")).toContainText(/seven out/i);
    expect((await state(page)).lastRoll.sevenOut).toBe(true);
    await expect(page.locator("#crapsHistory li")).toHaveCount(4);
});

test("travelled Come odds turn off on a new come-out while Don't Come odds work", async ({ page }) => {
    await add(page, "pass", 10);
    await roll(page, [2, 4]);
    await add(page, "come", 10);
    await add(page, "dontCome", 10);
    await roll(page, [2, 3]);
    await expect(spot(page, "come:5")).toHaveAttribute("data-stake", "10");
    await expect(spot(page, "dontCome:5")).toHaveAttribute("data-stake", "10");
    await add(page, "comeOdds:5", 40);
    await add(page, "dontComeOdds:5", 60);
    await expect(spot(page, "comeOdds:5")).toHaveAttribute("data-working", "true");
    await roll(page, [3, 3]);
    await balances(page, 1010, 890, 120);
    await expect(spot(page, "come:5")).toHaveAttribute("data-working", "true");
    await expect(spot(page, "comeOdds:5")).toHaveAttribute("data-working", "false");
    await expect(spot(page, "dontComeOdds:5")).toHaveAttribute("data-working", "true");
    await roll(page, [3, 4]);
    await balances(page, 1050, 1050, 0);
    await expect(page.locator("#crapsShooter")).toHaveText("1");
    expect((await state(page)).lastRoll.sevenOut).toBe(false);
    await expect(page.locator("#crapsReasons")).toContainText(/OFF.*come-out|come-out.*OFF/i);
});

test("old Come contract is paid before a new Come travels onto the same number", async ({ page }) => {
    await add(page, "pass", 5);
    await roll(page, [2, 4]);
    await add(page, "come", 5);
    await roll(page, [2, 3]);
    await add(page, "come", 5);
    await roll(page, [1, 4]);
    await balances(page, 1005, 995, 10);
    await expect(spot(page, "come:5")).toHaveAttribute("data-stake", "5");
    expect((await state(page)).bets.come).toBeUndefined();
    await expect(page.locator("#crapsReasons")).toContainText(/travels to 5|moves to 5/i);
});

test("a fresh Come wins on seven-out even when older contracts lose", async ({ page }) => {
    await add(page, "pass", 10);
    await roll(page, [2, 4]);
    await add(page, "come", 10);
    await roll(page, [2, 3]);
    await add(page, "come", 10);
    await roll(page, [3, 4]);
    await balances(page, 990, 990, 0);
    await expect(page.locator("#crapsShooter")).toHaveText("2");
    expect((await state(page)).bets).toEqual({});
    await expect(page.locator("#crapsReasons")).toContainText(/come.*win/i);
});

test("Place bets are off on come-out, pay profit and stay up when working", async ({ page }) => {
    await add(page, "place:6", 6);
    await add(page, "pass", 5);
    await expect(spot(page, "place:6")).toHaveAttribute("data-working", "false");
    await roll(page, [3, 3]);
    await balances(page, 1000, 989, 11);
    await expect(spot(page, "place:6")).toHaveAttribute("data-working", "true");
    await roll(page, [4, 2]);
    await balances(page, 1012, 1006, 6);
    await expect(spot(page, "place:6")).toHaveAttribute("data-stake", "6");
    await expect(spot(page, "place:6")).toHaveAttribute("data-working", "false");
    await roll(page, [3, 4]);
    await balances(page, 1012, 1006, 6);
    await expect(page.locator("#crapsShooter")).toHaveText("1");
});

test("Field resolves for one roll with double payouts on 2 and 12", async ({ page }) => {
    for (const dice of [[1, 1], [6, 6]]) {
        const before = (await state(page)).bankroll;
        await add(page, "field", 5);
        await roll(page, dice);
        expect((await state(page)).bankroll).toBe(before + 1000);
        expect((await state(page)).bets.field).toBeUndefined();
        await expect(page.locator("#crapsTotalBet")).toHaveText("$0.00");
    }
    await add(page, "field", 5);
    await roll(page, [1, 4]);
    await balances(page, 1015, 1015, 0);
});

test("chip additions round to legal payout units and excessive odds remain rejected", async ({ page }) => {
    await select(page, "place:6", 5);
    const before = await state(page);
    await page.locator("#crapsAdd").click();
    expect((await state(page)).bets["place:6"]).toBe(600);
    await page.locator("#crapsUndo").click();
    expect(await state(page)).toEqual(before);
    await settings(page, () => page.locator("#crapsUseUnit").click());
    await expect(page.locator("#crapsBetAmount")).toHaveValue("6");
    await page.locator("#crapsAdd").click();
    await expect(spot(page, "place:6")).toHaveAttribute("data-stake", "6");
    await add(page, "pass", 5);
    await roll(page, [1, 4]);
    await select(page, "passOdds", 22);
    const established = await state(page);
    await page.locator("#crapsAdd").click();
    expect(await state(page)).toEqual(established);
    await expect(page.locator("#crapsStatus")).toContainText(/exceed|limit/i);
    await add(page, "passOdds", 20);
    await expect(page.locator("#crapsAdd")).toBeDisabled();
});

test("established Pass stays locked while removable Don't Pass returns attached lay odds", async ({ page }) => {
    await add(page, "pass", 10);
    await add(page, "dontPass", 10);
    await roll(page, [2, 4]);
    await add(page, "passOdds", 50);
    await add(page, "dontPassOdds", 60);
    await select(page, "pass");
    await expect(page.locator("#crapsRemoveSelected")).toBeDisabled();
    await expect(page.locator("#crapsAdd")).toBeDisabled();
    await select(page, "dontPass");
    await page.locator("#crapsRemove").click();
    await page.locator("#crapsRemoveSelected").click();
    await balances(page, 1000, 940, 60);
    expect((await state(page)).bets).toEqual({ pass: 1000, passOdds: 5000 });
    await select(page, "passOdds");
    await page.locator("#crapsRemove").click();
    await page.locator("#crapsRemoveSelected").click();
    await balances(page, 1000, 990, 10);
});

test("travelled Come stays locked while its odds and Don't Come contracts can come down", async ({ page }) => {
    await add(page, "pass", 10);
    await roll(page, [2, 4]);
    await add(page, "come", 10);
    await add(page, "dontCome", 10);
    await roll(page, [2, 3]);
    await add(page, "comeOdds:5", 40);
    await add(page, "dontComeOdds:5", 60);
    await select(page, "come:5");
    await expect(page.locator("#crapsRemoveSelected")).toBeDisabled();
    await select(page, "dontCome:5");
    await page.locator("#crapsRemove").click();
    await page.locator("#crapsRemoveSelected").click();
    expect((await state(page)).bets["dontComeOdds:5"]).toBeUndefined();
    await balances(page, 1000, 940, 60);
    await select(page, "comeOdds:5");
    await page.locator("#crapsRemove").click();
    await page.locator("#crapsRemoveSelected").click();
    await balances(page, 1000, 980, 20);
    await expect(page.locator("#crapsClear")).toBeDisabled();
    expect((await state(page)).bets).toEqual({ pass: 1000, "come:5": 1000 });
});

test("custom stakes and betting spots can be operated using the keyboard", async ({ page }) => {
    await page.locator("#crapsBetAmount").fill("6");
    await spot(page, "place:6").focus();
    await page.keyboard.press("Enter");
    await expect(spot(page, "place:6")).toHaveAttribute("data-stake", "6");
    await expect(spot(page, "place:6")).toHaveAttribute("aria-pressed", "true");
    await select(page, "place:8", 12);
    await page.locator("#crapsAdd").focus();
    await page.keyboard.press("Enter");
    await expect(spot(page, "place:8")).toHaveAttribute("data-stake", "12");
    await balances(page, 1000, 982, 18);
});

test("dice close betting and controls remain locked until settlement finishes", async ({ page }) => {
    await add(page, "field", 5);
    await setPace(page, "table");
    await page.evaluate(() => window.__CRAPS_TEST__.setRolls([[6, 6]]));
    const start = new Date();
    await page.clock.install({ time: start });
    await page.clock.pauseAt(new Date(start.getTime() + 1000));
    await page.locator("#crapsRoll").click();
    await expect(page.locator("#crapsPhase")).toHaveAttribute("data-phase", "closed");
    for (const id of ["crapsRoll", "crapsBetSelect", "crapsBetAmount", "crapsAdd", "crapsRemove", "crapsReset", "crapsPace"]) await expect(page.locator(`#${id}`)).toBeDisabled();
    for (const chip of await page.locator("[data-craps-chip]").all()) await expect(chip).toBeDisabled();
    await page.clock.runFor(10000);
    await expect(page.locator("#crapsPhase")).toHaveAttribute("data-phase", "betting", { timeout: 10000 });
    await expect(page.locator("#crapsReset")).toBeEnabled();
    await balances(page, 1010, 1010, 0);
});

test("reset starts a fresh practice table and a page reload does not save wagers", async ({ page }) => {
    await add(page, "pass", 5);
    await roll(page, [2, 4]);
    await settings(page, () => page.locator("#crapsReset").click());
    expect(await state(page)).toMatchObject({ bankroll: 100000, point: null, bets: {}, rollCount: 0, shooterNumber: 1 });
    await balances(page, 1000, 1000, 0);
    await expect(page.locator("#crapsHistory li")).toHaveCount(0);
    await add(page, "field", 25);
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__CRAPS_TEST__));
    await balances(page, 1000, 1000, 0);
    expect((await state(page)).bets).toEqual({});
});

test("Craps and Baccarat navigation preserves the table and blackjack starts tracking only when visited", async ({ page }) => {
    await add(page, "pass", 10);
    await roll(page, [2, 4]);
    const saved = await state(page);
    await page.locator('[data-placeholder-content="craps"] .casino-game-nav a[href="/casino-games"]').click();
    await expect(page.locator("#baccaratHeading")).toBeVisible();
    await page.locator('[data-placeholder-content="casino-games"] .casino-game-nav a[href="/casino-games/craps"]').click();
    await expect(page.locator("#crapsHeading")).toBeVisible();
    expect(await state(page)).toEqual(saved);
    await expectTableWithinViewport(page);
    expect(page.crapsWrites).toEqual([]);
    page.allowBlackjackTracking = true;
    await page.locator('[data-placeholder-content="craps"] .casino-game-nav a[href="/"]').click();
    await expect(page.locator("#newGameBtn")).toBeVisible();
    await expect.poll(() => page.crapsWrites.filter(path => path === "/api/sessions").length).toBe(1);
    await page.locator("#newGameBtn").click();
    const cards = await page.locator("#playerHandsUI").textContent();
    const bankroll = await page.locator("#bankrollAmt").textContent();
    await page.locator('.account-nav a[href="/casino-games"]').click();
    await page.locator('[data-placeholder-content="casino-games"] .casino-game-nav a[href="/casino-games/craps"]').click();
    expect(await state(page)).toEqual(saved);
    await page.locator('[data-placeholder-content="craps"] .casino-game-nav a[href="/"]').click();
    await expect(page.locator("#playerHandsUI")).toHaveText(cards);
    await expect(page.locator("#bankrollAmt")).toHaveText(bankroll);
    expect(page.crapsWrites.filter(path => path === "/api/sessions")).toHaveLength(1);
});

test("signed-in Craps also avoids account gameplay writes", async ({ page }) => {
    await page.route("**/api/auth/me", request => request.fulfill({ json: { user: { displayName: "Dice learner", email: "dice@example.test" } } }));
    await page.reload();
    await expect(page.locator("#accountName")).toHaveText("Dice learner");
    await page.waitForFunction(() => Boolean(window.__CRAPS_TEST__));
    await setPace(page, "quick");
    await add(page, "pass", 5);
    await roll(page, [5, 6]);
    await balances(page, 1005, 1005, 0);
});

test("Craps route has readable rules and canonical metadata without JavaScript", async ({ browser }, testInfo) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: testInfo.project.use.viewport });
    try {
        const page = await context.newPage();
        await page.goto(new URL(route, testInfo.project.use.baseURL || "http://127.0.0.1:3101").href);
        await expect(page).toHaveTitle(/Craps Practice Table/);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://blackjack-trainer.co/casino-games/craps");
        await expect(page.locator("#crapsHeading")).toBeVisible();
        await expect(page.locator("#crapsRules")).toContainText("Don’t Pass");
        await expect(page.locator("#crapsRules")).toContainText(/bar.?12/i);
        await expect(page.locator("#gamePage")).toBeHidden();
    } finally { await context.close(); }
});

test("the full table and final dice fit a 320-pixel phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await expect(page.locator('[data-placeholder-content="craps"] .casino-game-nav a[href="/casino-games/craps"] svg')).toBeVisible();
    await add(page, "pass", 5);
    await roll(page, [2, 4]);
    await expect(page.locator("#crapsDiceText")).toContainText("6");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const table = await page.locator("#crapsTable").boundingBox();
    for (const id of ["crapsDie1", "crapsDie2"]) {
        const die = await page.locator(`#${id}`).boundingBox();
        expect(die.x).toBeGreaterThanOrEqual(table.x);
        expect(die.x + die.width).toBeLessThanOrEqual(table.x + table.width);
    }
});

async function dragChip(page, dollars, key, touch) {
    const chip = page.locator(`[data-craps-chip="${dollars}"]`);
    await chip.scrollIntoViewIfNeeded();
    const start = await chip.boundingBox(), end = await spot(page, key).boundingBox();
    const from = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
    const to = { x: end.x + end.width / 2, y: end.y + end.height / 2 };
    if (touch) {
        const session = await page.context().newCDPSession(page);
        try {
            await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...from, id: 1 }] });
            for (let step = 1; step <= 8; step++) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * step / 8, y: from.y + (to.y - from.y) * step / 8, id: 1 }] });
            await expect(spot(page, key)).toHaveClass(/craps-drop-target/);
            await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } finally { await session.detach(); }
    } else {
        await page.mouse.move(from.x, from.y); await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 8 });
        await expect(spot(page, key)).toHaveClass(/craps-drop-target/);
        await page.mouse.up();
    }
    await expect(page.locator('.craps-drag-chip, .craps-drop-target')).toHaveCount(0);
}

test('chip dragging and double gestures update only the chosen wager', async ({ page }, testInfo) => {
    await dragChip(page, 25, 'pass', testInfo.project.use.hasTouch);
    await dragChip(page, 5, 'dontPass', testInfo.project.use.hasTouch);
    expect((await state(page)).bets).toEqual({ pass: 2500, dontPass: 500 });
    if (testInfo.project.use.hasTouch) {
        await spot(page, 'pass').scrollIntoViewIfNeeded();
        const box = await spot(page, 'pass').boundingBox();
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    } else await spot(page, 'pass').dblclick();
    await page.waitForTimeout(600);
    expect((await state(page)).bets).toEqual({ pass: 5000, dontPass: 500 });
    await balances(page, 1000, 945, 55);
    await page.locator('#crapsUndo').click();
    expect((await state(page)).bets).toEqual({ pass: 2500, dontPass: 500 });
});

test('cancelled chip drags and off-table drops preserve all wagers', async ({ page }) => {
    await add(page, 'pass', 10);
    const chip = page.locator('[data-craps-chip="5"]');
    for (const cancel of ['escape', 'pointercancel', 'outside']) {
        await chip.scrollIntoViewIfNeeded();
        const start = await chip.boundingBox(), target = await spot(page, 'dontPass').boundingBox();
        const x = start.x + start.width / 2, y = start.y + start.height / 2;
        await page.mouse.move(x, y); await page.mouse.down();
        await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
        await expect(page.locator('.craps-drag-chip')).toHaveCount(1);
        if (cancel === 'escape') await page.keyboard.press('Escape');
        else if (cancel === 'pointercancel') await chip.dispatchEvent('pointercancel', { pointerId: 1, pointerType: 'mouse', isPrimary: true });
        else await page.mouse.move(2, 2, { steps: 3 });
        if (cancel !== 'outside') await page.mouse.move(x, y, { steps: 3 });
        await page.mouse.up();
        await expect(page.locator('.craps-drag-chip, .craps-drop-target')).toHaveCount(0);
        expect((await state(page)).bets).toEqual({ pass: 1000 });
    }
    await balances(page, 1000, 990, 10);
});

test('the outcome names the roll, leaves the dice visible and cannot intercept another roll', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await add(page, 'pass', 10);
    await roll(page, [3, 4]);
    await expect(page.locator('#crapsOutcomeTitle')).toHaveText('You won');
    await expect(page.locator('#crapsOutcomeNet')).toHaveText('+$10.00');
    await expect(page.locator('#crapsOutcome')).toHaveCSS('pointer-events', 'none');
    await expect(page.locator('#crapsOutcome')).toHaveAttribute('aria-hidden', 'true');
    const banner = await page.locator('#crapsOutcome').boundingBox();
    for (const id of ['crapsDie1', 'crapsDie2']) {
        const box = await page.locator(`#${id}`).boundingBox();
        expect(banner.y >= box.y + box.height || banner.x >= box.x + box.width || banner.y + banner.height <= box.y || banner.x + banner.width <= box.x).toBe(true);
    }
    await page.evaluate(() => window.__CRAPS_TEST__.setRolls([[3, 3]]));
    await page.locator('#crapsRoll').click();
    await expect(page.locator('#crapsOutcome')).toBeHidden();
    await expect(page.locator('#crapsOutcomeTitle')).toHaveText('No bets decided');
    await expect(page.locator('#crapsOutcomeDice')).toContainText('6 · Point 6 ON');
    await expect(page.locator('#crapsRoll')).toBeEnabled();
});

test('automatic units follow the latest line wager and default number modes recommend buying 4/10', async ({ page }) => {
    for (const number of [4, 10]) {
        await expect(spot(page, `buy:${number}`)).toBeVisible();
        await expect(spot(page, `place:${number}`)).toBeHidden();
    }
    await add(page, 'pass', 10);
    await page.locator('#crapsAuto').click();
    await spot(page, 'place:6').click();
    await expect(spot(page, 'place:6')).toHaveAttribute('data-stake', '12');
    await expect(page.locator('#crapsBetAmount')).toHaveValue('12');
    await roll(page, [3, 4]);
    await expect(page.locator('#crapsBaseBet')).toHaveText('$10.00');
    await spot(page, 'buy:4').click();
    await expect(spot(page, 'buy:4')).toHaveAttribute('data-stake', '10');
    expect((await state(page)).bets['place:6']).toBe(1200);
    await page.locator('[data-craps-mode="4"]').click();
    await expect(spot(page, 'place:4')).toBeVisible();
    await expect(spot(page, 'buy:4')).toHaveAttribute('data-stake', '10');
    await spot(page, 'place:4').click();
    await expect(spot(page, 'place:4')).toHaveAttribute('data-stake', '10');
    await add(page, 'dontPass', 25);
    await page.locator('#crapsAuto').click();
    await select(page, 'place:8');
    await expect(page.locator('#crapsBetAmount')).toHaveValue('30');
    await page.locator('#crapsUndo').click();
    await expect(page.locator('#crapsBaseBet')).toHaveText('$10.00');
});

test('dragged chips preview the adjusted amount and settle Buy commission', async ({ page }, testInfo) => {
    await dragChip(page, 5, 'place:6', testInfo.project.use.hasTouch);
    await expect(spot(page, 'place:6')).toHaveAttribute('data-stake', '6');
    await dragChip(page, 25, 'buy:4', testInfo.project.use.hasTouch);
    await expect(spot(page, 'buy:4')).toHaveAttribute('data-stake', '25');
    await roll(page, [2, 3]);
    await roll(page, [2, 2]);
    await balances(page, 1048, 1017, 31);
    await expect(page.locator('#crapsReasons')).toContainText('after $2.00 commission');
    await roll(page, [3, 4]);
    await balances(page, 1017, 1017, 0);
});

test('a drag announces its actual adjusted amount before release', async ({ page }) => {
    const chip = await page.locator('[data-craps-chip="5"]').boundingBox();
    const target = await spot(page, 'place:8').boundingBox();
    await page.mouse.move(chip.x + chip.width / 2, chip.y + chip.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
    await expect(page.locator('.craps-drag-chip')).toHaveText('$6.00');
    await expect(page.locator('#crapsStatus')).toContainText('Release to add $6.00 to Place 8');
    await page.mouse.up();
    expect((await state(page)).bets).toEqual({ 'place:8': 600 });
});

async function expectTableWithinViewport(page) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    for (const selector of ['#crapsTable', '#crapsRoll', '#crapsBetSelect', '#crapsBetAmount', '#crapsAdd', '#crapsRemove', '#crapsUndo', '#crapsClear', '#crapsDetailsOpen', '#crapsAuto', '[data-craps-chip="5"]', '[data-craps-bet="place:6"]', '[data-craps-bet="buy:10"]', '[data-craps-bet="pass"]', '[data-craps-bet="dontPass"]', '[data-craps-bet="field"]', '[data-craps-bet="come"]', '[data-craps-mode="4"]']) {
        if (await page.locator(selector).evaluate(element => Boolean(element.closest('dialog')))) continue;
        const box = await page.locator(selector).boundingBox();
        const viewport = page.viewportSize();
        expect(box, selector).not.toBeNull();
        expect(box.x, selector).toBeGreaterThanOrEqual(0);
        expect(box.y, selector).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, selector).toBeLessThanOrEqual(viewport.width + 1);
        expect(box.y + box.height, selector).toBeLessThanOrEqual(viewport.height + 1);
        const clear = await page.locator(selector).evaluate(element => {
            const r = element.getBoundingClientRect();
            const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return element === hit || element.contains(hit);
        });
        expect(clear, `${selector} must not be clipped or covered`).toBe(true);
    }
}

test('table actions fit browser resizing and phone rotation without scrolling', async ({ page }) => {
    for (const [width, height] of [[1366, 768], [1024, 768], [768, 768], [1280, 600], [1280, 900], [1920, 1080], [768, 1024], [375, 812], [390, 844], [320, 740], [375, 667], [320, 568], [844, 390], [667, 375]]) {
        await page.setViewportSize({ width, height });
        await expect.poll(() => page.locator('[data-placeholder-content="craps"]').evaluate(element => Math.round(element.getBoundingClientRect().bottom))).toBeLessThanOrEqual(height + 1);
        await expectTableWithinViewport(page);
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await roll(page, [3, 3]);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await expectTableWithinViewport(page);
    await page.locator('#crapsDetailsOpen').click();
    await expect(page.locator('#crapsDetails')).toBeVisible();
    await expect(page.locator('#crapsDetailsClose')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#crapsDetails')).toBeHidden();
    await expect(page.locator('#crapsDetailsOpen')).toBeFocused();
});


test('compact table navigation can open and close the account dialog', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.locator('#crapsDetailsOpen').click();
    await page.locator('#crapsSiteMenu #openAuthBtn').click();
    await expect(page.locator('#crapsDetails')).toBeHidden();
    await expect(page.locator('#authOverlay')).toBeVisible();
    await expect(page.locator('#loginForm input[name="email"]')).toBeFocused();
    await page.locator('#loginForm input[name="email"]').fill('learner@example.test');
    await page.locator('#closeAuthBtn').click();
    await expect(page.locator('#authOverlay')).toBeHidden();
    await expectTableWithinViewport(page);
});

test('invalid custom amounts report an error without breaking the table', async ({ page }) => {
    for (const value of ['', '-1', '1.5', '9007199254740991']) {
        const before = await state(page);
        await page.locator('#crapsBetAmount').fill(value);
        await page.locator('#crapsAdd').click();
        expect(await state(page)).toEqual(before);
        await expect(page.locator('#crapsStatus')).toContainText(/whole-dollar|positive|available|exceed/i);
    }
    await page.locator('#crapsAuto').click();
    await spot(page, 'place:6').click();
    await expect(spot(page, 'place:6')).toHaveAttribute('data-stake', '6');
});


test('landscape results stay inside the table and leave the Roll control unobscured', async ({ page }) => {
    for (const [width, height] of [[844, 390], [667, 375]]) {
        await page.setViewportSize({ width, height });
        await roll(page, [2, 4]);
        const banner = await page.locator('#crapsOutcome').boundingBox();
        const table = await page.locator('#crapsTable').boundingBox();
        const rollControl = await page.locator('#crapsRoll').boundingBox();
        expect(banner.y).toBeGreaterThanOrEqual(table.y);
        expect(banner.y + banner.height).toBeLessThanOrEqual(rollControl.y);
        await expectTableWithinViewport(page);
    }
});


for (const scenario of [
    { name: 'winning Pass wager', bets: [['pass', 10]], dice: [3, 4], title: 'You won', net: '+$10.00', result: 'win' },
    { name: 'losing Pass wager', bets: [['pass', 10]], dice: [1, 1], title: 'You lost', net: '-$10.00', result: 'lose' },
    { name: 'mixed wagers with positive net', bets: [['pass', 10], ['dontPass', 5]], dice: [3, 4], title: 'You won', net: '+$5.00', result: 'win' },
    { name: 'mixed wagers with negative net', bets: [['pass', 5], ['dontPass', 10]], dice: [3, 4], title: 'You lost', net: '-$5.00', result: 'lose' },
    { name: 'offsetting wins and losses', bets: [['pass', 10], ['dontPass', 10]], dice: [3, 4], title: 'No net change', net: '$0.00', result: 'push' },
    { name: 'bar-12 push', bets: [['dontPass', 10]], dice: [6, 6], title: 'No net change', net: '$0.00', result: 'push' },
    { name: 'unresolved wagers', bets: [['place:6', 6]], dice: [2, 3], title: 'No bets decided', net: '$0.00', result: 'push', detail: 'Unresolved wagers stay on the table.' },
    { name: 'watching without wagers', bets: [], dice: [3, 4], title: 'No bets decided', net: '$0.00', result: 'push', detail: 'Watching this roll' },
]) test(`roll popup reports ${scenario.name}`, async ({ page }) => {
    for (const [key, dollars] of scenario.bets) await add(page, key, dollars);
    await roll(page, scenario.dice);
    await expect(page.locator('#crapsOutcome')).toBeVisible();
    await expect(page.locator('#crapsOutcome')).toHaveAttribute('data-net', scenario.result);
    await expect(page.locator('#crapsOutcome')).toHaveCSS('opacity', '1');
    await expect(page.locator('#crapsOutcomeTitle')).toHaveText(scenario.title);
    await expect(page.locator('#crapsOutcomeNet')).toHaveText(scenario.net);
    await expect(page.locator('#crapsOutcomeDice')).toContainText(`${scenario.dice.join(' + ')} = ${scenario.dice[0] + scenario.dice[1]}`);
    if (scenario.detail) await expect(page.locator('#crapsOutcomeDetail')).toContainText(scenario.detail);
    expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('roll popup includes Buy commission in the combined net', async ({ page }) => {
    await roll(page, [2, 3]);
    await add(page, 'buy:4', 25);
    await add(page, 'field', 10);
    await roll(page, [2, 2]);
    await expect(page.locator('#crapsOutcomeTitle')).toHaveText('You won');
    await expect(page.locator('#crapsOutcomeNet')).toHaveText('+$58.00');
    await expect(page.locator('#crapsOutcomeDetail')).toHaveText('2 bet results · $2.00 commission included');
    await balances(page, 1058, 1033, 25);
});

test('roll popup fades after five seconds and preserves focus and the accessible summary', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    await add(page, 'pass', 10);
    await roll(page, [3, 4]);
    const focused = await page.evaluate(() => document.activeElement.id);
    await page.clock.runFor(4300);
    await expect(page.locator('#crapsOutcome')).toBeVisible();
    await page.clock.runFor(1000);
    await expect(page.locator('#crapsOutcome')).toBeHidden();
    await expect(page.locator('#crapsStatus')).toContainText('Net this roll: $10.00');
    expect(await page.evaluate(() => document.activeElement.id)).toBe(focused);
});

test('chips can still be placed through the visible roll popup', async ({ page }, testInfo) => {
    await roll(page, [3, 4]);
    const target = await page.evaluate(() => {
        const overlay = document.getElementById('crapsOutcome').getBoundingClientRect();
        for (const button of document.querySelectorAll('.craps-layout [data-craps-bet]')) {
            if (button.hidden || button.dataset.unavailable === 'true') continue;
            const box = button.getBoundingClientRect();
            const left = Math.max(box.left, overlay.left), right = Math.min(box.right, overlay.right);
            const top = Math.max(box.top, overlay.top), bottom = Math.min(box.bottom, overlay.bottom);
            if (right - left > 10 && bottom - top > 10) return { key: button.dataset.crapsBet, x: (left + right) / 2, y: (top + bottom) / 2 };
        }
    });
    expect(target).toBeTruthy();
    const before = await state(page);
    if (testInfo.project.use.hasTouch) await page.touchscreen.tap(target.x, target.y);
    else await page.mouse.click(target.x, target.y);
    await expect.poll(async () => (await state(page)).bets[target.key] || 0).toBeGreaterThan(before.bets[target.key] || 0);
    await expect(page.locator('#crapsOutcome')).toBeVisible();
});

test('roll popup stays centred on the layout and clear of dice and primary controls at all viewport sizes', async ({ page }) => {
    const start = new Date();
    await page.clock.install({ time: start });
    await page.clock.pauseAt(new Date(start.getTime() + 1000));
    await page.evaluate(() => window.__CRAPS_TEST__.setRolls([[3, 4]]));
    await page.locator('#crapsRoll').click();
    await page.clock.runFor(700);
    for (const [width, height] of [[1366, 768], [1024, 768], [768, 768], [1280, 600], [1280, 900], [1920, 1080], [768, 1024], [375, 812], [390, 844], [320, 740], [375, 667], [320, 568], [844, 390], [667, 375]]) {
        await page.setViewportSize({ width, height });
        await expect(page.locator('#crapsOutcome')).toBeVisible();
        // Resize observers can apply the compact layout between browser calls.
        // Measure every element in the same frame and allow the resize to settle.
        await expect(async () => {
            const { popup, layout, controls } = await page.evaluate(() => {
                const rect = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
                return {
                    popup: rect('#crapsOutcome'),
                    layout: rect('.craps-layout'),
                    controls: ['#crapsDie1', '#crapsDie2', '#crapsRoll', '#crapsAuto'].map(rect),
                };
            });
            expect(popup.left).toBeGreaterThanOrEqual(layout.left);
            expect(popup.top).toBeGreaterThanOrEqual(layout.top);
            expect(popup.right).toBeLessThanOrEqual(layout.right);
            expect(popup.bottom).toBeLessThanOrEqual(layout.bottom);
            expect(Math.abs(popup.left + popup.width / 2 - (layout.left + layout.width / 2))).toBeLessThan(1);
            expect(Math.abs(popup.top + popup.height / 2 - (layout.top + layout.height / 2))).toBeLessThan(1);
            for (const box of controls) {
                expect(popup.right <= box.left || popup.left >= box.right || popup.bottom <= box.top || popup.top >= box.bottom).toBe(true);
            }
        }, `Popup geometry at ${width}×${height}`).toPass({ timeout: 3000 });
        await expectTableWithinViewport(page);
    }
});
