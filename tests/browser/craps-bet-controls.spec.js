import { test, expect } from "@playwright/test";

const state = page => page.evaluate(() => window.__CRAPS_TEST__.getState());
const chip = (page, key) => page.locator(`.craps-placed-chip[data-bet-key="${key}"]:visible`);

test.beforeEach(async ({ page }) => {
    await page.route("https://static.cloudflareinsights.com/**", request => request.fulfill({ contentType: "application/javascript", body: "" }));
    await page.route("**/api/**", request => {
        const path = new URL(request.request().url()).pathname;
        if (path === "/api/auth/me") return request.fulfill({ status: 401, json: { error: "Not signed in" } });
        return request.fulfill({ json: path === "/api/auth/config" ? { googleClientId: "", turnstileSiteKey: "" } : {} });
    });
    await page.goto("/casino-games/craps");
    await page.waitForFunction(() => Boolean(window.__CRAPS_TEST__));
    await page.locator("#crapsDetailsOpen").click();
    await page.locator("#crapsPace").selectOption("quick");
    await page.locator("#crapsDetailsClose").click();
});

async function add(page, key, dollars) {
    await page.locator("#crapsBetSelect").selectOption(key);
    await page.locator("#crapsBetAmount").fill(String(dollars));
    await page.locator("#crapsAdd").click();
}
async function roll(page, dice) {
    await page.evaluate(dice => window.__CRAPS_TEST__.setRolls([dice]), dice);
    await page.locator("#crapsRoll").click();
    await expect(page.locator("#crapsRoll")).toBeEnabled();
}
async function dragPlaced(page, key, touch, target = "outside", cancel) {
    const box = await chip(page, key).boundingBox();
    const bounds = await page.locator(".craps-layout").boundingBox();
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const to = target === "outside" ? { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height + 12 } : { x: bounds.x + bounds.width / 2, y: bounds.y + 10 };
    if (touch) {
        const session = await page.context().newCDPSession(page);
        try {
            await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...from, id: 1 }] });
            for (let step = 1; step <= 8; step++) await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + (to.x - from.x) * step / 8, y: from.y + (to.y - from.y) * step / 8, id: 1 }] });
            await expect(page.locator(".craps-drag-placed")).toBeVisible();
            await session.send("Input.dispatchTouchEvent", { type: cancel ? "touchCancel" : "touchEnd", touchPoints: [] });
        } finally { await session.detach(); }
    } else {
        await page.mouse.move(from.x, from.y); await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 8 });
        await expect(page.locator(".craps-drag-placed")).toBeVisible();
        if (cancel) await page.keyboard.press("Escape");
        await page.mouse.up();
    }
    await expect(page.locator(".craps-drag-placed")).toHaveCount(0);
}

test("placed chips drag off the layout to refund the whole wager and Undo restores it", async ({ page }, info) => {
    await add(page, "place:6", 12);
    await add(page, "field", 5);
    const before = await state(page);
    await dragPlaced(page, "place:6", info.project.use.hasTouch);
    expect((await state(page)).bets).toEqual({ field: 500 });
    expect((await state(page)).bankroll).toBe(before.bankroll + 1200);
    await page.locator("#crapsUndo").click();
    expect(await state(page)).toEqual(before);
    await dragPlaced(page, "field", info.project.use.hasTouch);
    expect((await state(page)).bets).toEqual({ "place:6": 1200 });
});

test("cancelled drags and releases inside the layout preserve wagers", async ({ page }, info) => {
    await add(page, "buy:4", 10);
    const before = await state(page);
    await dragPlaced(page, "buy:4", info.project.use.hasTouch, "outside", true);
    expect(await state(page)).toEqual(before);
    await dragPlaced(page, "buy:4", info.project.use.hasTouch, "inside");
    expect(await state(page)).toEqual(before);
});

test("established Pass chip cannot be dragged away while removable odds can", async ({ page }, info) => {
    await add(page, "pass", 5);
    await roll(page, [3, 3]);
    await add(page, "passOdds", 10);
    const before = await state(page);
    await dragPlaced(page, "pass", info.project.use.hasTouch);
    expect(await state(page)).toEqual(before);
    await expect(page.locator("#crapsStatus")).toContainText("established contract");
    await dragPlaced(page, "passOdds", info.project.use.hasTouch);
    expect((await state(page)).bets).toEqual({ pass: 500 });
});

test("Take down dropdown returns selected or all removable wagers as one undoable action", async ({ page }) => {
    await add(page, "pass", 5);
    await roll(page, [3, 3]);
    await add(page, "come", 5);
    await roll(page, [1, 4]);
    await add(page, "passOdds", 10);
    await add(page, "place:8", 6);
    await add(page, "field", 5);
    await page.locator("#crapsRemove").click();
    await expect(page.locator("#crapsRemove")).toHaveAttribute("aria-expanded", "true");
    await page.locator("#crapsRemoveSelected").click();
    expect((await state(page)).bets.field).toBeUndefined();
    await expect(page.locator("#crapsTakeDownMenu")).toBeHidden();
    await page.locator("#crapsBetSelect").selectOption("pass");
    await page.locator("#crapsRemove").click();
    await expect(page.locator("#crapsRemoveSelected")).toBeDisabled();
    const before = await state(page);
    await page.locator("#crapsRemoveAll").click();
    expect((await state(page)).bets).toEqual({ pass: 500, "come:5": 500 });
    await page.locator("#crapsUndo").click();
    expect(await state(page)).toEqual(before);
});

test("Take down dropdown supports keyboard opening, dismissal and all-bet removal", async ({ page }) => {
    await add(page, "field", 5);
    await page.locator("#crapsRemove").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#crapsTakeDownMenu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#crapsTakeDownMenu")).toBeHidden();
    await page.locator("#crapsRemove").focus();
    await page.keyboard.press("Enter");
    await page.locator("#crapsRemoveAll").focus();
    await page.keyboard.press("Enter");
    expect((await state(page)).bets).toEqual({});
    await expect(page.locator("#crapsRemove")).toBeDisabled();
});

test("a placed chip keeps normal double-click and double-tap doubling", async ({ page }, info) => {
    await add(page, "field", 5);
    if (info.project.use.hasTouch) {
        const box = await chip(page, "field").boundingBox();
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    } else await chip(page, "field").dblclick();
    await page.waitForTimeout(600);
    expect((await state(page)).bets).toEqual({ field: 1000 });
    await expect(page.locator(".craps-drag-placed")).toHaveCount(0);
});

test("switching Place/Buy modes keeps both actual stakes visible and independently draggable", async ({ page }, info) => {
    await add(page, "buy:4", 10);
    await page.locator('[data-craps-mode="4"]').click();
    await expect(chip(page, "buy:4")).toBeVisible();
    expect((await state(page)).bets).toEqual({ "buy:4": 1000 });
    await add(page, "place:4", 5);
    await expect(chip(page, "buy:4")).toBeVisible();
    await expect(chip(page, "place:4")).toBeVisible();
    await dragPlaced(page, "buy:4", info.project.use.hasTouch);
    expect((await state(page)).bets).toEqual({ "place:4": 500 });
    await page.locator("#crapsUndo").click();
    await chip(page, "buy:4").click();
    await page.waitForTimeout(600);
    expect((await state(page)).bets).toEqual({ "buy:4": 1000, "place:4": 500 });
    await expect(page.locator("#crapsBetSelect")).toHaveValue("buy:4");
});
