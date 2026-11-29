import assert from "node:assert/strict";
import test from "node:test";
import { cardValue, handTotal, bankerDraws, createShoe, dealRound, settleBet } from "../baccarat-engine.js";

const card = (rank, suit = "S") => ({ rank: String(rank === 0 ? "K" : rank), suit });
const deal = ranks => {
    const shoe = ranks.map(rank => card(rank)).reverse();
    return dealRound(() => shoe.pop());
};

test("baccarat points use ace one, faces zero and only the last digit", () => {
    assert.deepEqual(["A", 2, 9, 10, "J", "Q", "K"].map(rank => cardValue(card(rank))), [1, 2, 9, 0, 0, 0, 0]);
    assert.equal(handTotal([card(7), card(8)]), 5);
    assert.equal(handTotal([card(9), card(9), card(9)]), 7);
    assert.equal(handTotal([card("A"), card("K")]), 1);
});

// Independent third-card table: columns are Player third-card values 0 through 9.
const bankerTable = [
    "DDDDDDDDDD", "DDDDDDDDDD", "DDDDDDDDDD", "DDDDDDDDSD",
    "SSDDDDDDSS", "SSSSDDDDSS", "SSSSSSDDSS", "SSSSSSSSSS",
];
test("every Banker total and Player third-card value matches the drawing table", () => {
    for (let banker = 0; banker <= 7; banker++) {
        assert.equal(bankerDraws(banker, null), banker <= 5);
        for (let third = 0; third <= 9; third++) {
            assert.equal(bankerDraws(banker, third), bankerTable[banker][third] === "D", `Banker ${banker}, Player third ${third}`);
        }
    }
});

test("all opening totals respect naturals, deal order, Player draws and Banker rules", () => {
    for (let player = 0; player <= 9; player++) {
        for (let banker = 0; banker <= 9; banker++) {
            for (let third = 0; third <= 9; third++) {
                const events = deal([player, banker, "K", "Q", third, 9]);
                const cards = events.filter(event => event.type === "card");
                const natural = player >= 8 || banker >= 8;
                const playerDraw = !natural && player <= 5;
                const bankerDraw = !natural && (playerDraw ? bankerTable[banker][third] === "D" : banker <= 5);
                assert.deepEqual(cards.map(event => event.side), ["player", "banker", "player", "banker", ...(playerDraw ? ["player"] : []), ...(bankerDraw ? ["banker"] : [])]);
                const playerFinal = (player + (playerDraw ? third : 0)) % 10;
                const bankerFinal = (banker + (bankerDraw ? (playerDraw ? 9 : third) : 0)) % 10;
                assert.deepEqual(events.at(-1), { type: "result", player: playerFinal, banker: bankerFinal, winner: playerFinal === bankerFinal ? "tie" : playerFinal > bankerFinal ? "player" : "banker" });
                assert.equal(events.filter(event => event.type === "rule").length, natural ? 1 : 3);
            }
        }
    }
});

test("Banker uses a zero-valued face card as a drawn card, not as Player standing", () => {
    const events = deal([2, 4, "K", "Q", "J", 9]);
    assert.equal(events.filter(event => event.type === "card").length, 5);
    assert.match(events.find(event => event.id === "banker-4").text, /Banker stands on 4.*third-card value is 0/);
});

test("payouts return the stake, deduct Banker commission and push only main bets on ties", () => {
    assert.deepEqual(settleBet("player", "player", 2000), { net: 2000, returned: 4000, outcome: "win" });
    assert.deepEqual(settleBet("banker", "banker", 2000), { net: 1900, returned: 3900, outcome: "win" });
    assert.deepEqual(settleBet("banker", "banker", 100), { net: 95, returned: 195, outcome: "win" });
    assert.deepEqual(settleBet("tie", "tie", 2000), { net: 16000, returned: 18000, outcome: "win" });
    for (const choice of ["player", "banker"]) assert.deepEqual(settleBet(choice, "tie", 2000), { net: 0, returned: 2000, outcome: "push" });
    for (const [choice, winner] of [["tie", "player"], ["tie", "banker"], ["player", "banker"], ["banker", "player"]]) {
        assert.deepEqual(settleBet(choice, winner, 2000), { net: -2000, returned: 0, outcome: "lose" });
    }
});

test("eight-deck shoe contains eight of every card and does not lose cards in a shuffle", () => {
    const shoe = createShoe();
    assert.equal(shoe.length, 416);
    const counts = new Map();
    for (const { rank, suit } of shoe) counts.set(rank + suit, (counts.get(rank + suit) || 0) + 1);
    assert.equal(counts.size, 52);
    assert.ok([...counts.values()].every(count => count === 8));
    assert.throws(() => deal([]), /shoe/);
});

test("focused lessons always produce their promised opening totals and valid cards", async () => {
    const { createPracticeCards } = await import('../baccarat-engine.js');
    let seed = 20261129;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
    for (const focus of ['natural', 'player-stand', 'banker-3', 'banker-4', 'banker-5', 'banker-6']) {
        for (let repeat = 0; repeat < 100; repeat++) {
            const cards = createPracticeCards(focus, random);
            assert.equal(cards.length, 6);
            assert.ok(cards.every(card => Number.isInteger(cardValue(card)) && cardValue(card) >= 0 && cardValue(card) <= 9));
            const player = handTotal([cards[0], cards[2]]);
            const banker = handTotal([cards[1], cards[3]]);
            if (focus === 'natural') assert.ok(player >= 8 || banker >= 8);
            else if (focus === 'player-stand') assert.ok(player === 6 || player === 7);
            else { assert.ok(player <= 5); assert.equal(banker, Number(focus.at(-1))); }
        }
    }
});
