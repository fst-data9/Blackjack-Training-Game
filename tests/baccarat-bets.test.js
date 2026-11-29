import assert from "node:assert/strict";
import test from "node:test";
import { SIDES, emptyBets, totalBets, validateBets, addChip, doubleBets, settleBets } from "../baccarat-bets.js";

test("empty bets are independent zero maps and accept a zero bankroll", () => {
    assert.deepEqual(SIDES, ["player", "banker", "tie"]);
    const first = emptyBets(), second = emptyBets();
    assert.deepEqual(first, { player: 0, banker: 0, tie: 0 });
    assert.notEqual(first, second);
    assert.equal(totalBets(first), 0);
    assert.equal(validateBets(first, 0), first);
    first.player = 100;
    assert.equal(second.player, 0);
});

test("separate chip drops preserve all sides and never mutate their input", () => {
    const initial = Object.freeze({ player: 500, banker: 0, tie: 100 });
    const banker = addChip(initial, "banker", 2500, 10000);
    const player = addChip(banker, "player", 500, 10000);
    const tie = addChip(player, "tie", 100, 10000);
    assert.deepEqual(initial, { player: 500, banker: 0, tie: 100 });
    assert.deepEqual(banker, { player: 500, banker: 2500, tie: 100 });
    assert.deepEqual(tie, { player: 1000, banker: 2500, tie: 200 });
    assert.equal(totalBets(tie), 3700);
    assert.notEqual(banker, initial);
});

test("whole-dollar stakes can consume available dollars from a bankroll containing commission cents", () => {
    assert.deepEqual(addChip(emptyBets(), "player", 1900, 1995), { player: 1900, banker: 0, tie: 0 });
    assert.throws(() => addChip({ player: 1900, banker: 0, tie: 0 }, "banker", 100, 1995), /bankroll/);
    assert.doesNotThrow(() => validateBets({ player: 1900, banker: 0, tie: 0 }, 1900));
});

test("invalid maps, unknown sides, inherited values and non-whole-dollar cents are rejected", () => {
    const inherited = Object.create({ player: 0 });
    Object.assign(inherited, { banker: 0, tie: 0 });
    const symbolKey = { ...emptyBets(), [Symbol("extra")]: 0 };
    for (const bets of [null, [], "bets", {}, { player: 0, banker: 0 }, { ...emptyBets(), other: 0 }, inherited, symbolKey]) {
        assert.throws(() => validateBets(bets, 10000));
        assert.throws(() => totalBets(bets));
    }
    for (const value of [-100, 1, 99, 101, 150, 100.5, "100", NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
        assert.throws(() => validateBets({ ...emptyBets(), player: value }, 10000));
    }
    const accessor = { banker: 0, tie: 0, get player() { throw new Error("must not evaluate accessor"); } };
    assert.throws(() => totalBets(accessor), /whole-dollar/);
    for (const side of ["Banker", "other", "__proto__", null, undefined]) {
        assert.throws(() => addChip(emptyBets(), side, 100, 10000), /Player, Banker or Tie/);
        assert.throws(() => doubleBets({ player: 100, banker: 0, tie: 0 }, side === null ? "other" : side, 10000), /Player, Banker or Tie/);
    }
});

test("invalid bankrolls and chip values cannot change wagers", () => {
    const bets = Object.freeze({ player: 100, banker: 0, tie: 0 });
    for (const bankroll of [-1, 1.5, NaN, Infinity, "10000", Number.MAX_SAFE_INTEGER + 1]) {
        assert.throws(() => validateBets(bets, bankroll));
    }
    for (const chip of [0, -100, 50, 100.5, NaN, Infinity, "100"]) assert.throws(() => addChip(bets, "player", chip, 10000));
    assert.throws(() => addChip(bets, "banker", 100, 100), /bankroll/);
    assert.deepEqual(bets, { player: 100, banker: 0, tie: 0 });
});

test("doubling one placed side leaves the others intact; doubling all affects every placed side", () => {
    const bets = Object.freeze({ player: 1000, banker: 2000, tie: 300 });
    assert.deepEqual(doubleBets(bets, "player", 10000), { player: 2000, banker: 2000, tie: 300 });
    assert.deepEqual(doubleBets(bets, "banker", 10000), { player: 1000, banker: 4000, tie: 300 });
    assert.deepEqual(doubleBets(bets, "tie", 10000), { player: 1000, banker: 2000, tie: 600 });
    assert.deepEqual(doubleBets(bets, null, 10000), { player: 2000, banker: 4000, tie: 600 });
    assert.deepEqual(bets, { player: 1000, banker: 2000, tie: 300 });
    assert.throws(() => doubleBets(bets, null, 6599), /bankroll/);
    assert.throws(() => doubleBets(bets, "banker", 5299), /bankroll/);
    assert.throws(() => doubleBets(emptyBets(), null, 10000), /before doubling/);
    assert.throws(() => doubleBets({ player: 100, banker: 0, tie: 0 }, "banker", 10000), /before doubling/);
});

const wagers = Object.freeze({ player: 1000, banker: 2000, tie: 300 });
test("multi-side Player win settles each wager independently", () => {
    assert.deepEqual(settleBets(wagers, "player"), {
        stake: 3300, returned: 2000, net: -1300,
        payouts: [
            { choice: "player", stake: 1000, returned: 2000, net: 1000, outcome: "win" },
            { choice: "banker", stake: 2000, returned: 0, net: -2000, outcome: "lose" },
            { choice: "tie", stake: 300, returned: 0, net: -300, outcome: "lose" },
        ],
    });
});
test("multi-side Banker win collects losing stakes and charges only the winning Banker commission", () => {
    assert.deepEqual(settleBets(wagers, "banker"), {
        stake: 3300, returned: 3900, net: 600,
        payouts: [
            { choice: "player", stake: 1000, returned: 0, net: -1000, outcome: "lose" },
            { choice: "banker", stake: 2000, returned: 3900, net: 1900, outcome: "win" },
            { choice: "tie", stake: 300, returned: 0, net: -300, outcome: "lose" },
        ],
    });
    assert.deepEqual(settleBets({ player: 0, banker: 100, tie: 0 }, "banker"), {
        stake: 100, returned: 195, net: 95,
        payouts: [{ choice: "banker", stake: 100, returned: 195, net: 95, outcome: "win" }],
    });
});
test("multi-side tie pushes both main bets and pays Tie at 8:1 plus its stake", () => {
    assert.deepEqual(settleBets(wagers, "tie"), {
        stake: 3300, returned: 5700, net: 2400,
        payouts: [
            { choice: "player", stake: 1000, returned: 1000, net: 0, outcome: "push" },
            { choice: "banker", stake: 2000, returned: 2000, net: 0, outcome: "push" },
            { choice: "tie", stake: 300, returned: 2700, net: 2400, outcome: "win" },
        ],
    });
    assert.equal(settleBets({ player: 1000, banker: 2000, tie: 0 }, "tie").net, 0);
});
test("settlement rejects empty wagers, unknown outcomes and unsafe monetary totals", () => {
    assert.throws(() => settleBets(emptyBets(), "player"), /before dealing/);
    assert.throws(() => settleBets(wagers, "other"), /Player, Banker or Tie/);
    const large = Math.floor(Number.MAX_SAFE_INTEGER / 100) * 100;
    assert.throws(() => totalBets({ player: large, banker: large, tie: 0 }), /too large/);
    assert.throws(() => settleBets({ player: 0, banker: 0, tie: large }, "tie"), /Settlement/);
    assert.deepEqual(wagers, { player: 1000, banker: 2000, tie: 300 });
});
