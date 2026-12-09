import { test, expect } from "@playwright/test";

const state = page => page.evaluate(() => window.__CRAPS_TEST__.getState());
const panel = page => page.locator("#crapsPointChoice");

test.beforeEach(async ({ page }) => {
    page.pointChoiceErrors = [];
    page.on("pageerror", error => page.pointChoiceErrors.push(error.message));
    await page.route("https://static.cloudflareinsights.com/**", request => request.fulfill({ contentType: "application/javascript", body: "" }));
    await page.route("**/api/**", request => {
        const path = new URL(request.request().url()).pathname;
        if (path === "/api/auth/me") return request.fulfill({ status: 401, json: { error: "Not signed in" } });
        if (path === "/api/auth/config") return request.fulfill({ json: { googleClientId: "", turnstileSiteKey: "" } });
        return request.fulfill({ json: {} });
    });
    await page.goto("/casino-games/craps");
    await page.waitForFunction(() => Boolean(window.__CRAPS_TEST__));
    await page.locator("#crapsDetailsOpen").click();
    await page.locator("#crapsPace").selectOption("quick");
    await page.locator("#crapsDetailsClose").click();
});

test.afterEach(async ({ page }) => expect(page.pointChoiceErrors).toEqual([]));

async function add(page, key, dollars) {
    await page.locator("#crapsBetSelect").selectOption(key);
    await page.locator("#crapsBetAmount").fill(String(dollars));
    await page.locator("#crapsAdd").click();
    await expect.poll(async () => (await state(page)).bets[key]).toBe(dollars * 100);
}

async function roll(page, dice) {
    const count = (await state(page)).rollCount;
    await page.evaluate(dice => window.__CRAPS_TEST__.setRolls([dice]), dice);
    await page.locator("#crapsRoll").click();
    await expect.poll(async () => (await state(page)).rollCount).toBe(count + 1);
    await expect(page.locator("#crapsPhase")).toHaveAttribute("data-phase", "betting");
}

test("a covered point offers a whole-stake move without stealing roll focus", async ({ page }) => {
    await add(page, "place:6", 6);
    await add(page, "buy:4", 10);
    const bankroll = (await state(page)).bankroll;
    await roll(page, [3, 3]);
    await expect(panel(page)).toBeVisible();
    await expect(page.locator("#crapsRoll")).toBeFocused();
    await expect(page.locator("#crapsPointChoiceText")).toContainText("Point 6 is covered");
    expect(await page.locator("#crapsPointMoveTarget option").evaluateAll(options => options.map(option => option.value))).toEqual(["place:8"]);
    await page.locator("#crapsPointMove").click();
    await expect(panel(page)).toBeHidden();
    expect((await state(page)).bets).toEqual({ "buy:4": 1000, "place:8": 600 });
    expect((await state(page)).bankroll).toBe(bankroll);
    await page.locator("#crapsUndo").click();
    expect((await state(page)).bets).toEqual({ "place:6": 600, "buy:4": 1000 });
    expect((await state(page)).bankroll).toBe(bankroll);
});

test("take down returns the covered Buy stake and preserves the established Pass contract", async ({ page }) => {
    await add(page, "pass", 10);
    await add(page, "buy:4", 5);
    await add(page, "buy:10", 5);
    await roll(page, [2, 2]);
    await expect(panel(page)).toBeVisible();
    expect(await page.locator("#crapsPointMoveTarget option").evaluateAll(options => options.map(option => option.value))).toEqual(["buy:6", "buy:8"]);
    const before = await state(page);
    await page.locator("#crapsPointTakeDown").click();
    expect((await state(page)).bets).toEqual({ pass: 1000, "buy:10": 500 });
    expect((await state(page)).bankroll).toBe(before.bankroll + 500);
    await expect(panel(page)).toBeHidden();
});

test("keep leaves wagers unchanged and heading options reopen with touch, mouse and keyboard", async ({ page }, testInfo) => {
    await add(page, "place:6", 6);
    await roll(page, [3, 3]);
    const before = await state(page);
    await expect(panel(page)).toBeVisible();
    await page.locator("#crapsPointKeep").click();
    await expect(panel(page)).toBeHidden();
    expect(await state(page)).toEqual(before);
    const trigger = page.getByRole("button", { name: "Bet options for covered point 6" });
    if (testInfo.project.use.hasTouch) await trigger.tap();
    else await trigger.hover();
    await expect(panel(page)).toBeVisible();
    await page.locator("#crapsPointKeep").click();
    await trigger.focus();
    await trigger.press("Enter");
    await expect(panel(page)).toBeVisible();
    await page.locator("#crapsPointTakeDown").focus();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await trigger.press("Enter");
    await expect(panel(page)).toBeVisible();
    expect(await state(page)).toEqual(before);
});

test("an uncovered point and later point rolls do not offer duplicate-bet decisions", async ({ page }) => {
    await add(page, "place:6", 6);
    await roll(page, [2, 2]);
    await expect(panel(page)).toBeHidden();
    await expect(page.locator(".craps-point-choice-trigger")).toHaveCount(0);
    await roll(page, [3, 3]);
    await expect(panel(page)).toBeHidden();
    await expect(page.locator(".craps-point-choice-trigger")).toHaveCount(0);
});

test("no legal whole-stake destination keeps Take down and Keep available", async ({ page }) => {
    await add(page, "place:6", 6);
    await add(page, "place:8", 6);
    await roll(page, [3, 3]);
    await expect(panel(page)).toBeVisible();
    await expect(page.locator("#crapsPointMove")).toBeDisabled();
    await expect(page.locator("#crapsPointMoveTarget")).toBeHidden();
    await expect(panel(page)).toContainText("No uncovered number accepts this whole stake");
    await page.locator("#crapsPointTakeDown").click();
    expect((await state(page)).bets).toEqual({ "place:8": 600 });
    expect((await state(page)).bankroll).toBe(99400);
});

test("new rolls, navigation and reset invalidate old point choices", async ({ page }) => {
    await add(page, "place:6", 6);
    await roll(page, [3, 3]);
    await expect(panel(page)).toBeVisible();
    await page.locator("#crapsPointKeep").click();
    await roll(page, [1, 2]);
    await expect(page.locator(".craps-point-choice-trigger")).toHaveCount(0);
    const before = await state(page);
    await page.locator("#crapsPointTakeDown").dispatchEvent("click");
    expect(await state(page)).toEqual(before);

    await page.locator("#crapsDetailsOpen").click();
    await page.locator("#crapsReset").click();
    await page.locator("#crapsDetailsClose").click();
    await add(page, "place:6", 6);
    await roll(page, [3, 3]);
    await expect(panel(page)).toBeVisible();
    await page.locator("#crapsPointKeep").click();
    await page.locator('[data-placeholder-content="craps"] .casino-game-nav a[href="/casino-games"]').click();
    await expect(panel(page)).toBeHidden();
    await expect(page.locator(".craps-point-choice-trigger")).toHaveCount(0);
});
