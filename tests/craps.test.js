import assert from "node:assert/strict";
import test from "node:test";
import { POINTS, createGame, totalStake, betRules, placeBet, removeBet, moveBet, removeAllBets, resolveRoll, recommendedAmount, buyCommission } from "../craps-engine.js";

const dice = total => total <= 7 ? [1, total - 1] : [6, total - 6];
const roll = (state, total) => resolveRoll(state, dice(total));
const wealth = state => state.bankroll + totalStake(state);
const atPoint = number => roll(createGame(), number);
const result = (state, key) => state.settlements.find(item => item.key === key);
const add = (state, entries) => entries.reduce((current, [key, amount]) => placeBet(current, key, amount), state);

test("initial state and immutable placement/removal conserve available plus table chips", () => {
    const start = createGame();
    assert.equal(start.bankroll, 100000); assert.equal(start.point, null);
    assert.equal(totalStake(start), 0); assert.equal(start.shooterNumber, 1);
    const before = structuredClone(start);
    Object.freeze(start.bets); Object.freeze(start.messages); Object.freeze(start);
    const placed = placeBet(start, "pass", 1000);
    assert.equal(placed.bankroll, 99000); assert.equal(totalStake(placed), 1000);
    assert.deepEqual(start, before);
    assert.deepEqual(removeBet(placed, "pass").bets, {});
    assert.equal(removeBet(placed, "pass").bankroll, 100000);
    assert.equal(wealth(placed), wealth(start));
    assert.throws(() => createGame(-1)); assert.throws(() => createGame(1.5));
    assert.throws(() => placeBet(start, "pass", 50), /increments/);
    assert.throws(() => placeBet(start, "pass", 100100), /exceeds/);
    assert.throws(() => placeBet(start, "unknown", 100));
    assert.throws(() => removeBet(start, "pass"), /no stake/);
});

test("all 36 come-out combinations resolve Pass and Don't Pass bar 12 correctly", () => {
    for (let first = 1; first <= 6; first++) for (let second = 1; second <= 6; second++) {
        const total = first + second;
        const start = add(createGame(), [["pass", 1000], ["dontPass", 1000]]);
        const next = resolveRoll(start, [first, second]);
        assert.equal(next.rollCount, 1); assert.equal(next.shooterNumber, 1);
        assert.equal(next.lastRoll.comeOut, true); assert.equal(next.lastRoll.sevenOut, false);
        if (POINTS.includes(total)) {
            assert.equal(next.point, total);
            assert.deepEqual(next.bets, { pass: 1000, dontPass: 1000 });
            assert.equal(next.bankroll, 98000); assert.equal(next.settlements.length, 0);
        } else {
            assert.equal(next.point, null);
            assert.equal(result(next, "pass").outcome, [7, 11].includes(total) ? "win" : "lose");
            assert.equal(result(next, "dontPass").outcome, total === 12 ? "push" : [2, 3].includes(total) ? "win" : "lose");
            assert.equal(next.bankroll, total === 12 ? 98000 : 100000);
            assert.deepEqual(next.bets, total === 12 ? { dontPass: 1000 } : {});
            assert.equal(wealth(next) - wealth(start), total === 12 ? -1000 : 0);
        }
    }
});

test("each main point resolves independently of other totals; only seven-out passes the dice", () => {
    for (const point of POINTS) for (const total of Array.from({ length: 11 }, (_, i) => i + 2)) {
        const start = roll(add(createGame(), [["pass", 1000], ["dontPass", 1000]]), point);
        const next = roll(start, total);
        if (total === point || total === 7) {
            assert.equal(next.point, null); assert.deepEqual(next.bets, {});
            assert.equal(result(next, "pass").outcome, total === point ? "win" : "lose");
            assert.equal(result(next, "dontPass").outcome, total === 7 ? "win" : "lose");
            assert.equal(next.shooterNumber, total === 7 ? 2 : 1);
            assert.equal(next.lastRoll.sevenOut, total === 7);
        } else {
            assert.equal(next.point, point); assert.equal(next.bankroll, start.bankroll);
            assert.deepEqual(next.bets, start.bets); assert.equal(next.shooterNumber, 1);
        }
    }
});

test("contract prerequisites and removal permissions are enforced", () => {
    const fresh = createGame();
    for (const key of ["come", "dontCome", "passOdds", "dontPassOdds", "come:6", "dontCome:6", "comeOdds:6", "dontComeOdds:6"]) assert.equal(betRules(fresh, key).allowed, false, key);
    let state = roll(add(fresh, [["pass", 1000], ["dontPass", 1000]]), 4);
    for (const key of ["pass", "dontPass"]) assert.throws(() => placeBet(state, key, 100), /come-out/);
    assert.equal(betRules(state, "pass").removable, false);
    assert.throws(() => removeBet(state, "pass"), /contract/);
    state = placeBet(state, "dontPassOdds", 600);
    const removed = removeBet(state, "dontPass");
    assert.deepEqual(removed.bets, { pass: 1000 });
    assert.equal(wealth(removed), wealth(state));
    state = add(state, [["come", 1000], ["dontCome", 1000]]);
    state = roll(state, 6);
    assert.throws(() => removeBet(state, "come:6"), /contract/);
    assert.throws(() => placeBet(state, "come:6", 100), /Traveled/);
    assert.throws(() => placeBet(state, "dontCome:6", 100), /Traveled/);
    state = placeBet(state, "dontComeOdds:6", 600);
    assert.equal(totalStake(state) - totalStake(removeBet(state, "dontCome:6")), 1600);
});

test("Place and Buy relocation preserves the entire stake, bankroll and working defaults", () => {
    for (const kind of ["place", "buy"]) for (const from of POINTS) for (const to of POINTS) {
        if (from === to) continue;
        for (const point of [null, from]) {
            // $30 is valid on every destination, even with no available chips.
            const start = point === null ? createGame(3000) : roll(createGame(3000), point);
            const source = `${kind}:${from}`, target = `${kind}:${to}`;
            const state = placeBet(start, source, 3000), snapshot = structuredClone(state);
            const next = moveBet(state, source, target);
            assert.deepEqual(next.bets, { [target]: 3000 });
            assert.equal(next.bankroll, 0);
            assert.equal(wealth(next), wealth(state));
            assert.equal(next.baseBet, state.baseBet);
            assert.equal(next.point, state.point);
            assert.equal(next.rollCount, state.rollCount);
            assert.equal(betRules(next, target).working, point !== null);
            assert.deepEqual(state, snapshot);
        }
    }
});

test("invalid moves cannot resize stakes, overwrite covered numbers or move contracts", () => {
    for (const [fromKey, toKey, entries, error] of [
        ["place:5", "place:6", [["place:5", 500]], /increments/],
        ["buy:4", "buy:5", [["buy:4", 500]], /increments/],
        ["buy:4", "place:5", [["buy:4", 500]], /same bet type/],
        ["place:5", "place:5", [["place:5", 500]], /different number/],
        ["place:5", "place:9", [["place:5", 500], ["place:9", 500]], /uncovered/],
        ["place:5", "place:9", [["place:5", 500], ["buy:9", 1000]], /uncovered/],
        ["buy:4", "buy:10", [], /no stake/],
        ["pass", "place:5", [["pass", 500]], /Place or Buy/],
        ["place:5", "pass", [["place:5", 500]], /same bet type/],
        ["place:5", "place:7", [["place:5", 500]], /supported craps bet/],
    ]) {
        const state = add(createGame(), entries), snapshot = structuredClone(state);
        assert.throws(() => moveBet(state, fromKey, toKey), error);
        assert.deepEqual(state, snapshot);
    }
    const state = roll(placeBet(atPoint(4), "come", 500), 6), snapshot = structuredClone(state);
    assert.throws(() => moveBet(state, "come:6", "come:8"), /Place or Buy/);
    assert.deepEqual(state, snapshot);
});

test("take down all refunds removable flats and odds once while locked Pass/Come contracts remain", () => {
    let state = roll(add(createGame(), [["pass", 1000], ["dontPass", 1000]]), 4);
    state = add(state, [["passOdds", 1000], ["dontPassOdds", 600], ["come", 1000], ["dontCome", 1000]]);
    state = roll(state, 6);
    state = add(state, [["comeOdds:6", 1000], ["dontComeOdds:6", 600], ["come", 500], ["dontCome", 500], ["field", 500], ["place:8", 600], ["buy:10", 500]]);
    const snapshot = structuredClone(state), available = state.bankroll;
    const next = removeAllBets(state);
    assert.deepEqual(next.bets, { pass: 1000, "come:6": 1000 });
    assert.equal(next.bankroll, available + totalStake(state) - 2000);
    assert.equal(wealth(next), wealth(state));
    assert.equal(next.point, 4);
    assert.equal(next.baseBet, state.baseBet);
    assert.equal(next.rollCount, state.rollCount);
    assert.deepEqual(state, snapshot);
    assert.equal(removeAllBets(next), next);

    // Associated odds can precede the removable Don't contract in the object.
    const reordered = { ...state, bets: Object.fromEntries(Object.entries(state.bets).reverse()) };
    const reversed = removeAllBets(reordered);
    assert.deepEqual(reversed.bets, { "come:6": 1000, pass: 1000 });
    assert.equal(reversed.bankroll, next.bankroll);
});

test("take down all can clear a fresh table and return OFF bets without disturbing working Come contracts", () => {
    const fresh = add(createGame(), [["pass", 500], ["dontPass", 500], ["field", 500], ["place:6", 600], ["buy:4", 500]]);
    const cleared = removeAllBets(fresh);
    assert.deepEqual(cleared.bets, {});
    assert.equal(cleared.bankroll, 100000);
    assert.equal(cleared.baseBet, fresh.baseBet);
    assert.equal(removeAllBets(createGame()).bankroll, 100000);

    let state = roll(placeBet(atPoint(4), "come", 500), 6);
    state = add(state, [["comeOdds:6", 500], ["place:8", 600], ["buy:10", 500]]);
    state = roll(state, 4);
    const next = removeAllBets(state);
    assert.equal(next.point, null);
    assert.deepEqual(next.bets, { "come:6": 500 });
    assert.equal(betRules(next, "come:6").working, true);
    assert.equal(wealth(next), wealth(state));
});

test("waiting Come and Don't Come use their own next roll, including bar 12", () => {
    for (let total = 2; total <= 12; total++) {
        const before = add(atPoint(4), [["come", 1000], ["dontCome", 1000]]);
        const next = roll(before, total);
        if (POINTS.includes(total)) {
            assert.equal(next.bets[`come:${total}`], 1000); assert.equal(next.bets[`dontCome:${total}`], 1000);
            assert.equal(next.bets.come, undefined); assert.equal(next.bets.dontCome, undefined);
        } else {
            assert.equal(result(next, "come").outcome, [7, 11].includes(total) ? "win" : "lose");
            assert.equal(result(next, "dontCome").outcome, total === 12 ? "push" : [2, 3].includes(total) ? "win" : "lose");
            assert.equal(next.bets.dontCome, total === 12 ? 1000 : undefined);
        }
    }
});

test("all traveled Come and Don't Come points win/lose on their own number or seven", () => {
    for (const number of POINTS) {
        const tablePoint = number === 4 ? 10 : 4;
        const before = roll(add(atPoint(tablePoint), [["come", 1000], ["dontCome", 1000]]), number);
        for (let total = 2; total <= 12; total++) {
            const next = roll(before, total);
            if (total === number || total === 7) {
                assert.equal(result(next, `come:${number}`).outcome, total === number ? "win" : "lose");
                assert.equal(result(next, `dontCome:${number}`).outcome, total === 7 ? "win" : "lose");
                assert.equal(next.bets[`come:${number}`], undefined); assert.equal(next.bets[`dontCome:${number}`], undefined);
            } else {
                assert.equal(next.bets[`come:${number}`], 1000); assert.equal(next.bets[`dontCome:${number}`], 1000);
            }
        }
    }
});

test("old traveled contracts settle before a fresh same-number Come contract travels", () => {
    let state = roll(placeBet(atPoint(4), "come", 1000), 5);
    state = placeBet(state, "comeOdds:5", 200);
    state = roll(placeBet(state, "come", 700), 6);
    state = placeBet(state, "come", 300);
    const next = roll(state, 5);
    assert.equal(next.bets["come:5"], 300); assert.equal(next.bets["come:6"], 700);
    assert.equal(next.bets["comeOdds:5"], undefined);
    assert.equal(result(next, "come:5").stake, 1000);
    assert.equal(result(next, "comeOdds:5").net, 300);
    assert.equal(next.lastRoll.net, 1300);
});

test("old Don't Come contracts lose before a new Don't Come travels to the same number", () => {
    let state = roll(placeBet(atPoint(4), "dontCome", 1000), 5);
    state = placeBet(state, "dontComeOdds:5", 600);
    state = placeBet(state, "dontCome", 300);
    const next = roll(state, 5);
    assert.equal(next.bets["dontCome:5"], 300);
    assert.equal(next.bets["dontComeOdds:5"], undefined);
    assert.equal(result(next, "dontCome:5").stake, 1000);
    assert.equal(next.lastRoll.net, -1600);
});

test("odds expose legal increments, 3x4x5x take caps, 6x lay caps and additional capacity", () => {
    for (const point of POINTS) {
        const takeIncrement = [4, 10].includes(point) ? 100 : [5, 9].includes(point) ? 200 : 500;
        const layIncrement = [4, 10].includes(point) ? 200 : [5, 9].includes(point) ? 300 : 600;
        const takeLimit = ([4, 10].includes(point) ? 3 : [5, 9].includes(point) ? 4 : 5) * 1000;
        let state = roll(add(createGame(), [["pass", 1000], ["dontPass", 1000]]), point);
        assert.equal(betRules(state, "passOdds").increment, takeIncrement);
        assert.equal(betRules(state, "dontPassOdds").increment, layIncrement);
        assert.equal(betRules(state, "passOdds").max, takeLimit);
        assert.equal(betRules(state, "dontPassOdds").max, 6000);
        state = placeBet(state, "passOdds", takeIncrement);
        assert.equal(betRules(state, "passOdds").max, takeLimit - takeIncrement);
        state = placeBet(state, "passOdds", takeLimit - takeIncrement);
        assert.equal(betRules(state, "passOdds").allowed, false);
        assert.throws(() => placeBet(state, "passOdds", takeIncrement), /limit/);
        assert.throws(() => placeBet(state, "dontPassOdds", layIncrement + 100), /increments/);
        state = placeBet(state, "dontPassOdds", 6000);
        assert.equal(betRules(state, "dontPassOdds").allowed, false);
    }
});

test("main line odds pay exact true odds and can be removed while flat contracts remain", () => {
    for (const point of POINTS) {
        const takeProfit = [4, 10].includes(point) ? 2000 : [5, 9].includes(point) ? 1500 : 1200;
        const layProfit = [4, 10].includes(point) ? 300 : [5, 9].includes(point) ? 400 : 500;
        let state = roll(add(createGame(), [["pass", 1000], ["dontPass", 1000]]), point);
        state = add(state, [["passOdds", 1000], ["dontPassOdds", 600]]);
        assert.equal(removeBet(state, "passOdds").bets.pass, 1000);
        const win = roll(state, point), seven = roll(state, 7);
        assert.equal(result(win, "passOdds").net, takeProfit); assert.equal(result(win, "dontPassOdds").net, -600);
        assert.equal(result(seven, "passOdds").net, -1000); assert.equal(result(seven, "dontPassOdds").net, layProfit);
        for (const next of [win, seven]) assert.equal(wealth(next) - wealth(state), next.lastRoll.net);
    }
});

test("Come odds are off on a table come-out; Don't Come odds keep working", () => {
    let state = roll(add(atPoint(4), [["come", 1000], ["dontCome", 1000], ["place:6", 600]]), 6);
    state = add(state, [["comeOdds:6", 1000], ["dontComeOdds:6", 600]]);
    state = roll(state, 4);
    assert.equal(state.point, null);
    assert.equal(betRules(state, "come:6").working, true);
    assert.equal(betRules(state, "dontCome:6").working, true);
    assert.equal(betRules(state, "comeOdds:6").working, false);
    assert.equal(betRules(state, "dontComeOdds:6").working, true);
    assert.equal(betRules(state, "place:6").working, false);
    for (const total of [6, 7]) {
        const next = roll(state, total);
        assert.equal(result(next, "comeOdds:6").outcome, "push");
        assert.equal(result(next, "comeOdds:6").returned, 1000);
        assert.equal(result(next, "comeOdds:6").net, 0);
        assert.equal(result(next, "dontComeOdds:6").net, total === 7 ? 500 : -600);
        assert.equal(next.bets["place:6"], 600);
        assert.equal(result(next, "place:6"), undefined);
        assert.equal(next.lastRoll.sevenOut, false);
        assert.equal(wealth(next) - wealth(state), next.lastRoll.net);
    }
    const unrelated = roll(state, 5);
    assert.equal(unrelated.bets["comeOdds:6"], 1000); assert.equal(unrelated.bets["dontComeOdds:6"], 600);
});

test("all traveled odds obey their own caps and pay true odds during point-on play", () => {
    for (const number of POINTS) {
        const tablePoint = number === 4 ? 10 : 4;
        let state = roll(add(atPoint(tablePoint), [["come", 1000], ["dontCome", 1000]]), number);
        const takeLimit = ([4, 10].includes(number) ? 3 : [5, 9].includes(number) ? 4 : 5) * 1000;
        assert.equal(betRules(state, `comeOdds:${number}`).totalLimit, takeLimit);
        assert.equal(betRules(state, `dontComeOdds:${number}`).totalLimit, 6000);
        state = add(state, [[`comeOdds:${number}`, 1000], [`dontComeOdds:${number}`, 600]]);
        const won = roll(state, number), seven = roll(state, 7);
        assert.equal(result(won, `comeOdds:${number}`).net, [4, 10].includes(number) ? 2000 : [5, 9].includes(number) ? 1500 : 1200);
        assert.equal(result(won, `dontComeOdds:${number}`).net, -600);
        assert.equal(result(seven, `comeOdds:${number}`).net, -1000);
        assert.equal(result(seven, `dontComeOdds:${number}`).net, [4, 10].includes(number) ? 300 : [5, 9].includes(number) ? 400 : 500);
    }
});

test("Place bets pay exact odds, stay after wins and are off for the entire pre-roll come-out", () => {
    for (const number of POINTS) {
        const stake = [6, 8].includes(number) ? 600 : 500;
        const profit = [4, 10].includes(number) ? 900 : 700;
        const key = `place:${number}`, before = placeBet(createGame(), key, stake);
        assert.equal(betRules(before, key).increment, stake);
        assert.throws(() => placeBet(before, key, 100), /increments/);
        const offHit = roll(before, number), offSeven = roll(before, 7);
        assert.equal(offHit.bankroll, before.bankroll); assert.equal(offSeven.bankroll, before.bankroll);
        assert.equal(offHit.bets[key], stake); assert.equal(offSeven.bets[key], stake);
        assert.equal(offHit.point, number);
        const won = roll(offHit, number);
        assert.equal(won.bets[key], stake); assert.equal(won.bankroll - offHit.bankroll, profit);
        assert.deepEqual(result(won, key), { key, stake, returned: profit, net: profit, outcome: "win", remains: true });
        const lost = roll(offHit, 7);
        assert.equal(lost.bets[key], undefined); assert.equal(result(lost, key).net, -stake);
        assert.equal(removeBet(won, key).bankroll, won.bankroll + stake);
    }
});

test("Field is always one roll with double pay on 2 and 12", () => {
    for (const phase of [createGame(), atPoint(6)]) for (let total = 2; total <= 12; total++) {
        const before = placeBet(phase, "field", 500), next = roll(before, total);
        const profit = [2, 12].includes(total) ? 1000 : [3, 4, 9, 10, 11].includes(total) ? 500 : -500;
        assert.equal(result(next, "field").net, profit);
        assert.equal(next.bets.field, undefined);
        assert.equal(wealth(next) - wealth(before), profit);
    }
});

test("one seven-out settles main lines, traveled lines, fresh Come bets, Place and Field simultaneously", () => {
    let state = roll(placeBet(createGame(), "pass", 1000), 4);
    state = add(state, [["passOdds", 1000], ["come", 1000], ["dontCome", 1000], ["place:6", 600]]);
    state = roll(state, 6);
    state = add(state, [["comeOdds:6", 1000], ["dontComeOdds:6", 600], ["come", 500], ["dontCome", 500], ["field", 500]]);
    const before = structuredClone(state), next = roll(state, 7);
    assert.deepEqual(state, before);
    assert.equal(next.point, null); assert.equal(next.shooterNumber, 2); assert.deepEqual(next.bets, {});
    const nets = Object.fromEntries(next.settlements.map(item => [item.key, item.net]));
    assert.deepEqual(nets, { pass: -1000, passOdds: -1000, "come:6": -1000, "comeOdds:6": -1000, "dontCome:6": 1000, "dontComeOdds:6": 500, come: 500, dontCome: -500, field: -500, "place:6": -600 });
    assert.equal(next.lastRoll.net, -3600);
    assert.equal(wealth(next) - wealth(state), next.lastRoll.net);
});

test("dice validation, chip affordability and state validation reject invalid inputs without mutation", () => {
    const state = createGame(1000), snapshot = structuredClone(state);
    for (const value of [[], [1], [0, 6], [1, 7], [1.5, 2], ["1", 2], [1, 2, 3], null]) assert.throws(() => resolveRoll(state, value));
    for (const amount of [0, -100, 1.5, NaN, Infinity, "100", Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => placeBet(state, "pass", amount));
    assert.deepEqual(state, snapshot);
    const allIn = placeBet(state, "pass", 1000);
    assert.equal(betRules(allIn, "field").max, 0);
    assert.equal(betRules(allIn, "field").allowed, false);
    assert.throws(() => placeBet(allIn, "field", 100), /chips/);
    assert.throws(() => resolveRoll({ ...state, bets: { passOdds: 100 } }, [1, 1]), /contract/);
});

test("seeded mixed play preserves the settlement ledger over 1000 rounds", () => {
    let state = createGame(1000000), seed = 20261130;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
    for (let round = 0; round < 1000; round++) {
        const candidates = ["pass", "dontPass", "come", "dontCome", "field", "passOdds", "dontPassOdds", ...POINTS.flatMap(number => [`place:${number}`, `buy:${number}`, `comeOdds:${number}`, `dontComeOdds:${number}`])];
        for (const key of candidates) {
            const rule = betRules(state, key);
            if (rule.allowed && random() < .2) state = placeBet(state, key, rule.increment);
            else if (rule.removable && random() < .05) {
                const prior = wealth(state); state = removeBet(state, key); assert.equal(wealth(state), prior);
            }
        }
        const prior = wealth(state), input = state, previous = structuredClone(state);
        state = resolveRoll(state, [1 + Math.floor(random() * 6), 1 + Math.floor(random() * 6)]);
        assert.equal(wealth(state) - prior, state.lastRoll.net);
        assert.equal(state.lastRoll.net, state.settlements.reduce((net, item) => net + item.net, 0));
        assert.ok(Number.isSafeInteger(state.bankroll) && state.bankroll >= 0);
        assert.deepEqual(input, previous);
    }
});

test("line wager recommendations round up and survive settlement/removal without altering other bets", () => {
    for (const [base, outside, inside] of [[500, 500, 600], [1000, 1000, 1200], [1500, 1500, 1800], [2500, 2500, 3000]]) {
        for (const side of ["pass", "dontPass"]) {
            const placed = placeBet(createGame(), "place:6", 600);
            const line = placeBet(placed, side, base);
            assert.equal(line.baseBet, base);
            assert.equal(recommendedAmount(line, "place:5"), outside);
            assert.equal(recommendedAmount(line, "place:6"), inside);
            assert.equal(recommendedAmount(line, "place:8"), inside);
            assert.equal(recommendedAmount(line, "buy:4"), base);
            assert.equal(removeBet(line, side).baseBet, base);
            assert.equal(roll(line, 7).baseBet, base);
            assert.equal(line.bets["place:6"], 600);
        }
    }
    const line = placeBet(placeBet(createGame(), "pass", 500), "pass", 500);
    assert.equal(line.baseBet, 1000);
    assert.equal(recommendedAmount(line, "place:6", 2500), 3000);
    for (const invalid of [0, -1, Infinity, NaN]) assert.throws(() => recommendedAmount(line, "place:6", invalid));
});

test("Buy bets pay true odds less rounded win-only commission on all six numbers", () => {
    for (const number of POINTS) {
        const key = `buy:${number}`, ratio = [4, 10].includes(number) ? 2 : [5, 9].includes(number) ? 1.5 : 1.2;
        for (const stake of [1000, 2000, 3000, 10000]) {
            const before = placeBet(atPoint(number === 4 ? 10 : 4), key, stake);
            const snapshot = structuredClone(before);
            const won = roll(before, number), lost = roll(before, 7);
            const fee = Math.max(100, Math.ceil(stake / 2000) * 100);
            assert.equal(result(won, key).net, stake * ratio - fee);
            assert.equal(result(won, key).commission, fee);
            assert.equal(won.bets[key], stake);
            assert.equal(result(lost, key).net, -stake);
            assert.equal(result(lost, key).commission, undefined);
            assert.equal(lost.bets[key], undefined);
            for (const next of [won, lost]) assert.equal(wealth(next) - wealth(before), next.lastRoll.net);
            assert.deepEqual(before, snapshot);
        }
        const off = placeBet(createGame(), key, 1000);
        for (const total of [number, 7]) {
            const next = roll(off, total);
            assert.equal(next.bets[key], 1000);
            assert.equal(result(next, key), undefined);
            assert.equal(betRules(off, key).working, false);
        }
        assert.equal(removeBet(off, key).bankroll, 100000);
    }
    assert.equal(buyCommission(500), 100);
    assert.equal(buyCommission(2500), 200);
    assert.throws(() => placeBet(createGame(), "buy:5", 500), /increments/);
    assert.throws(() => placeBet(createGame(), "buy:6", 600), /increments/);
});
