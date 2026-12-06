import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    page.tableErrors = [];
    page.on('pageerror', error => page.tableErrors.push(error.message));
    page.on('response', response => {
        if (!response.url().includes('/api/') && response.status() >= 400) page.tableErrors.push(`${response.status()} ${response.url()}`);
    });
    await page.route('https://static.cloudflareinsights.com/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
    await page.route('**/api/**', route => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/auth/me') return route.fulfill({ status: 401, json: { error: 'Not signed in' } });
        if (path === '/api/auth/config') return route.fulfill({ json: { googleClientId: '', turnstileSiteKey: '' } });
        return route.fulfill({ json: {} });
    });
    await page.goto('/');
    await expect(page.locator('#blackjackTable')).toBeVisible();
    await page.waitForFunction(() => !!window.__BJ_TEST__);
});

test.afterEach(async ({ page }) => { expect(page.tableErrors).toEqual([]); });

async function rig(page, ranks) {
    await page.evaluate(ranks => {
        deck = ranks.map((rank, index) => ({ rank, suit: ['♠', '♥', '♦', '♣'][index % 4] })).reverse();
        shoeNeedsShuffle = false;
        cutCardRemaining = 0;
    }, ranks);
}

async function deal(page, ranks, bet = 20) {
    await page.locator('#betInput').fill(String(bet));
    await rig(page, ranks);
    await page.locator('#newGameBtn').click();
}

async function expectCardsInsideTable(page) {
    const geometry = await page.locator('#blackjackTable').evaluate(table => {
        const felt = table.getBoundingClientRect();
        return [...table.querySelectorAll('#playerHandsUI .hand-panel, #dealerCards img, #playerHandsUI .cards img')].map(element => {
            const box = element.getBoundingClientRect();
            const panel = element.closest('#playerHandsUI .hand-panel');
            const parent = panel?.getBoundingClientRect();
            return { label: element.tagName === 'IMG' ? element.alt : element.querySelector('.hand-header')?.textContent,
                image: element.tagName === 'IMG', width: box.width,
                insideFelt: box.left >= felt.left - 1 && box.right <= felt.right + 1 && box.top >= felt.top - 1 && box.bottom <= felt.bottom + 1,
                insidePanel: !parent || (box.left >= parent.left - 1 && box.right <= parent.right + 1 && box.top >= parent.top - 1 && box.bottom <= parent.bottom + 1) };
        });
    });
    for (const item of geometry) {
        expect(item.insideFelt, `${item.label} stays on the felt`).toBe(true);
        expect(item.insidePanel, `${item.label} stays in its hand`).toBe(true);
        if (item.image) expect(item.width, `${item.label} remains readable`).toBeGreaterThanOrEqual(60);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const width of [null, 320]) test(`blackjack uses an on-table layout ${width ? 'at 320px' : 'at the project viewport'}`, async ({ page }) => {
    if (width) await page.setViewportSize({ width, height: 840 });
    await expect(page.locator('#gamePage img[src*="basic_strategy"]')).toHaveCount(0);
    await expect(page.locator('#gamePage .table-image')).toHaveCount(0);
    await expect(page.locator('#blackjackTable .blackjack-dealer-rack i')).toHaveCount(7);
    await expect(page.locator('#blackjackTable .blackjack-table-brand')).toContainText('BLACKJACK');
    for (const selector of ['#dealerCards', '#playerHandsUI', '.blackjack-actions', '#bankrollRow', '.blackjack-chips', '#deckCountSelect']) {
        await expect(page.locator(`#blackjackTable ${selector}`)).toHaveCount(1);
    }
    await expect(page.locator('.blackjack-side #strategyLog')).toBeVisible();
    await expect(page.locator('.blackjack-side .stats-panel')).toBeVisible();
    const shape = await page.locator('#blackjackTable').evaluate(table => {
        const image = getComputedStyle(table).backgroundImage;
        const colors = [...image.matchAll(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/g)].map(match => match.slice(1).map(Number));
        return { radial: image.includes('radial-gradient'), blueFelt: colors.some(([red, green, blue]) => blue > red && green > red && blue >= green),
            outerGridIsDirectChild: document.querySelector('.chart-stats.blackjack-play-layout').parentElement.id === 'gamePage',
            sidebarOutsideFelt: !document.querySelector('.blackjack-side').closest('#blackjackTable') };
    });
    expect(shape).toEqual({ radial: true, blueFelt: true, outerGridIsDirectChild: true, sidebarOutsideFelt: true });
    const felt = await page.locator('#blackjackTable').boundingBox();
    for (const control of await page.locator('#blackjackTable button, #blackjackTable input, #blackjackTable select').all()) {
        if (!await control.isVisible()) continue;
        const box = await control.boundingBox(), id = await control.getAttribute('id') || await control.textContent();
        expect(box.height, `${id} has a touch target`).toBeGreaterThanOrEqual(44);
        expect(box.x, `${id} starts inside the felt`).toBeGreaterThanOrEqual(felt.x);
        expect(box.x + box.width, `${id} ends inside the felt`).toBeLessThanOrEqual(felt.x + felt.width + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('chip controls set the next wager and remain locked through an active round', async ({ page }) => {
    const chips = page.locator('[data-blackjack-chip]');
    await page.locator('[data-blackjack-chip="100"]').click();
    await expect(page.locator('#betInput')).toHaveValue('100');
    await expect(page.locator('[data-blackjack-chip="100"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => window.__BJ_TEST__.state().inRound)).toBe(false);
    await rig(page, ['10', '9', '6', '8']);
    await page.locator('#newGameBtn').click();
    for (const chip of await chips.all()) await expect(chip).toBeDisabled();
    await expect(page.locator('#betInput')).toBeDisabled();
    expect(await page.evaluate(() => window.__BJ_TEST__.state().currentBet)).toBe(100);
    await page.locator('#standBtn').click();
    for (const chip of await chips.all()) await expect(chip).toBeEnabled();
    await expect(page.locator('#betInput')).toBeEnabled();
    await page.locator('[data-blackjack-chip="5"]').click();
    await expect(page.locator('#betInput')).toHaveValue('5');
    await expect(page.locator('[data-blackjack-chip="5"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-blackjack-chip="100"]')).toHaveAttribute('aria-pressed', 'false');
});

for (const width of [null, 320]) test(`one through four split hands stay readable ${width ? 'on a narrow phone' : 'at the project viewport'} and settle normally`, async ({ page }) => {
    if (width) await page.setViewportSize({ width, height: 840 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await deal(page, ['8', '9', '8', '8', '8', '8', '8', '8', '8', '8']);
    for (let count = 1; count <= 4; count++) {
        await expect(page.locator('#playerHandsUI > .hand-panel')).toHaveCount(count);
        await expectCardsInsideTable(page);
        await expect(page.locator('#dealerCards img').nth(1)).toHaveAttribute('alt', 'Hidden card');
        if (count < 4) await page.locator('#splitBtn').click();
    }
    await expect(page.locator('#splitBtn')).toBeDisabled();
    await expect(page.locator('#newGameBtn')).toBeDisabled();
    for (let count = 0; count < 4; count++) {
        await expect(page.locator('#standBtn')).toBeEnabled();
        await page.locator('#standBtn').click();
        if (count < 3) {
            await expect(page.locator('#dealerCards img').nth(1)).toHaveAttribute('alt', 'Hidden card');
            await expect(page.locator('#newGameBtn')).toBeDisabled();
        }
    }
    await expect(page.locator('#newGameBtn')).toBeEnabled();
    await expect(page.locator('#dealerTotal')).toHaveText('Total: 17');
    await expect(page.locator('#statsHands')).toHaveText('4');
    await expect(page.locator('#bankrollAmt')).toHaveText('920');
    await expect(page.locator('#roundResultTitle')).toHaveText('Split results');
    await expect(page.locator('#roundResultDetails')).toHaveText('4 lost');
    await expectCardsInsideTable(page);
});

test('an extended hand wraps its cards without clipping their faces on a 320px table', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 840 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await deal(page, ['A', '9', 'A', '8', 'A', 'A', 'A', 'A', 'A', 'A']);
    for (let count = 0; count < 6; count++) await page.locator('#hitBtn').click();
    await expect(page.locator('#playerHandsUI .cards img')).toHaveCount(8);
    await expectCardsInsideTable(page);
    await page.locator('#standBtn').click();
    await expect(page.locator('#newGameBtn')).toBeEnabled();
    await expect(page.locator('#dealerTotal')).toHaveText('Total: 17');
    await expect(page.locator('#roundResultTitle')).toHaveText('You won!');
});

test('the result stays inside the card area, remains visible and does not intercept input or steal focus', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await deal(page, ['10', '9', '8', '8']);
    const statsTab = page.locator('#sessionStatsTab');
    await statsTab.evaluate(element => element.focus({ preventScroll: true }));
    await page.locator('#standBtn').dispatchEvent('click');
    const result = page.locator('#roundResult');
    await expect(result).toBeVisible();
    await expect(result).toBeInViewport({ ratio: 0.9 });
    await expect(page.locator('.blackjack-card-area #roundResult')).toHaveCount(1);
    await expect(result).toHaveAttribute('aria-hidden', 'true');
    await expect(result).toHaveCSS('position', 'absolute');
    await expect(result).toHaveCSS('pointer-events', 'none');
    await expect(statsTab).toBeFocused();
    await expect(page.locator('#status')).toContainText('All decisions correct');
    const geometry = await result.evaluate(toast => {
        const box = toast.getBoundingClientRect(), area = toast.closest('.blackjack-card-area').getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return { inside: box.left >= area.left - 1 && box.right <= area.right + 1 && box.top >= area.top - 1 && box.bottom <= area.bottom + 1,
            passesThrough: hit !== toast && !toast.contains(hit) };
    });
    expect(geometry).toEqual({ inside: true, passesThrough: true });
    await deal(page, ['10', '9', '6', '8']);
    await expect(result).toBeHidden();
    await expect(page.locator('#standBtn')).toBeEnabled();
});

test('casino and chart navigation preserve the blackjack cards, wager and next action', async ({ page }) => {
    await deal(page, ['10', '9', '6', '8']);
    const cards = await page.locator('#playerHandsUI').textContent();
    const bankroll = await page.locator('#bankrollAmt').textContent();
    await page.locator('.account-nav [data-placeholder-page="casino-games"]').click();
    await page.locator('[data-placeholder-content="casino-games"] .casino-game-nav a[href="/casino-games/craps"]').click();
    await expect(page.locator('#crapsHeading')).toBeVisible();
    await expect(page.locator('#gamePage')).toBeHidden();
    const practiceLink = page.locator('.account-nav [data-placeholder-page="practice"]');
    if (!await practiceLink.isVisible()) await page.locator('#crapsDetailsOpen').click();
    await practiceLink.click();
    await expect(page.locator('#playerHandsUI')).toHaveText(cards);
    await expect(page.locator('#bankrollAmt')).toHaveText(bankroll);
    await expect(page.locator('#standBtn')).toBeEnabled();
    await page.locator('.blackjack-chart-link').click();
    await expect(page.locator('#chartsHeading')).toBeVisible();
    await page.locator('.account-nav [data-placeholder-page="practice"]').click();
    await expect(page.locator('#playerHandsUI')).toHaveText(cards);
    await expect(page.locator('#bankrollAmt')).toHaveText(bankroll);
    await expect(page.locator('#dealerCards img').nth(1)).toHaveAttribute('alt', 'Hidden card');
    await expect(page.locator('#standBtn')).toBeEnabled();
});
