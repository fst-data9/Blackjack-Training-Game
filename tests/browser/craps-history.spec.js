import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
    page.historyErrors = [];
    page.on("pageerror", error => page.historyErrors.push(error.message));
    await page.route("https://static.cloudflareinsights.com/**", request => request.fulfill({ contentType: "application/javascript", body: "" }));
    await page.route("**/api/**", request => {
        const path = new URL(request.request().url()).pathname;
        if (path === "/api/auth/me") return request.fulfill({ status: 401, json: { error: "Not signed in" } });
        if (path === "/api/auth/config") return request.fulfill({ json: { googleClientId: "", turnstileSiteKey: "" } });
        return request.fulfill({ json: {} });
    });
    await page.goto("/casino-games/craps");
    await page.waitForFunction(() => Boolean(window.__CRAPS_TEST__));
    await settings(page, () => page.locator("#crapsPace").selectOption("quick"));
});

test.afterEach(async ({ page }) => { expect(page.historyErrors).toEqual([]); });

async function settings(page, action) {
    await page.locator("#crapsDetailsOpen").click();
    await action();
    await page.locator("#crapsDetailsClose").click();
}
async function roll(page, dice) {
    const count = await page.evaluate(() => window.__CRAPS_TEST__.getState().rollCount);
    await page.evaluate(dice => window.__CRAPS_TEST__.setRolls([dice]), dice);
    await page.locator("#crapsRoll").click();
    await expect.poll(() => page.evaluate(() => window.__CRAPS_TEST__.getState().rollCount)).toBe(count + 1);
    await expect(page.locator("#crapsPhase")).toHaveAttribute("data-phase", "betting");
}

test("roll history shows the actual mini dice below the table, newest first, and resets", async ({ page }) => {
    await expect(page.locator("#crapsHistoryEmpty")).toBeVisible();
    await roll(page, [1, 5]);
    await roll(page, [4, 3]);
    const recent = page.locator("#crapsHistory li").first();
    await expect(page.locator("#crapsHistory li")).toHaveCount(2);
    await expect(recent).toHaveAttribute("aria-label", /4 \+ 3 = 7.*seven-out/);
    await expect(recent.locator(".craps-mini-die")).toHaveCount(2);
    await expect(recent.locator('.craps-mini-die[data-value="4"] .pip')).toHaveCount(4);
    await expect(recent.locator('.craps-mini-die[data-value="3"] .pip')).toHaveCount(3);
    await expect(page.locator("#crapsHistory li").nth(1)).toHaveAttribute("aria-label", /1 \+ 5 = 6.*come-out/);
    await expect(page.locator("#crapsHistoryEmpty")).toBeHidden();
    const table = await page.locator("#crapsTable").boundingBox();
    const history = await page.locator(".craps-history-strip").boundingBox();
    expect(history.y).toBeGreaterThanOrEqual(table.y + table.height);
    await settings(page, () => page.locator("#crapsReset").click());
    await expect(page.locator("#crapsHistory li")).toHaveCount(0);
    await expect(page.locator("#crapsHistoryEmpty")).toBeVisible();
});

test("new point popup explains the Pass winning roll and clears that advice on later throws", async ({ page }) => {
    await roll(page, [2, 4]);
    await expect(page.locator("#crapsOutcomePoint")).toBeVisible();
    await expect(page.locator("#crapsOutcomePoint")).toHaveText("Roll 6 again before a 7 to win on Pass.");
    await expect(page.locator("#crapsStatus")).toContainText("Roll 6 again before a 7 to win on Pass.");
    await roll(page, [1, 3]);
    await expect(page.locator("#crapsOutcomePoint")).toBeHidden();
    await roll(page, [3, 4]);
    await expect(page.locator("#crapsOutcomePoint")).toBeHidden();
});

test("Field labels and dice history remain visible in narrow and landscape views", async ({ page }) => {
    await roll(page, [5, 6]);
    for (const [width, height] of [[1280, 900], [1366, 768], [1024, 768], [768, 768], [1280, 600], [375, 812], [320, 568], [667, 375], [844, 390]]) {
        await page.setViewportSize({ width, height });
        await expect(page.locator(".craps-field-payout")).toBeVisible();
        await expect(page.locator(".craps-field-payout")).toHaveText("2 & 12 pay double");
        await expect(page.locator("#crapsHistory .craps-mini-die")).toHaveCount(2);
        for (const selector of [".craps-history-strip", ".craps-field-payout", "#crapsRoll"]) {
            const box = await page.locator(selector).boundingBox();
            expect(box, `${selector} at ${width}×${height}`).not.toBeNull();
            expect(box.y).toBeGreaterThanOrEqual(0);
            expect(box.y + box.height, `${selector} at ${width}×${height}`).toBeLessThanOrEqual(height + 1);
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    }
});
