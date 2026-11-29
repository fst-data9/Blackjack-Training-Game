// Standard eight-deck, commission baccarat. This module has no persistence.
export function cardValue(card) {
    if (card.rank === "A") return 1;
    return ["10", "J", "Q", "K"].includes(card.rank) ? 0 : Number(card.rank);
}

export function handTotal(cards) {
    return cards.reduce((total, card) => total + cardValue(card), 0) % 10;
}

export function bankerDraws(total, playerThird = null) {
    if (playerThird === null) return total <= 5;
    if (total <= 2) return true;
    if (total === 3) return playerThird !== 8;
    if (total === 4) return playerThird >= 2 && playerThird <= 7;
    if (total === 5) return playerThird >= 4 && playerThird <= 7;
    if (total === 6) return playerThird === 6 || playerThird === 7;
    return false;
}

export function createShoe(random = Math.random) {
    const cards = [];
    for (let deck = 0; deck < 8; deck++) {
        for (const suit of ["S", "H", "D", "C"]) {
            for (const rank of ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]) {
                cards.push({ rank, suit });
            }
        }
    }
    for (let index = cards.length - 1; index > 0; index--) {
        const swap = Math.floor(random() * (index + 1));
        [cards[index], cards[swap]] = [cards[swap], cards[index]];
    }
    return cards;
}

// Focused lessons are independent examples, rather than cards from the shoe.
export function createPracticeCards(focus, random = Math.random) {
    const integer = max => Math.min(max - 1, Math.floor(random() * max));
    const card = value => ({
        rank: value === 0 ? ["10", "J", "Q", "K"][integer(4)] : value === 1 ? "A" : String(value),
        suit: ["S", "H", "D", "C"][integer(4)],
    });
    let player = integer(6);
    let banker = integer(8);
    if (focus === "natural") {
        if (integer(2)) player = 8 + integer(2);
        else banker = 8 + integer(2);
    } else if (focus === "player-stand") player = 6 + integer(2);
    else if (/^banker-[3456]$/.test(focus)) banker = Number(focus.at(-1));
    else throw new Error("Choose a supported practice focus.");
    const firstPlayer = integer(10), firstBanker = integer(10);
    return [firstPlayer, firstBanker, (player - firstPlayer + 10) % 10,
        (banker - firstBanker + 10) % 10, integer(10), integer(10)].map(card);
}

// Produce the deal in table order; the view controls how quickly it is revealed.
export function dealRound(drawCard) {
    const hands = { player: [], banker: [] };
    const events = [];
    const deal = side => {
        const card = drawCard();
        if (!card) throw new Error("The shoe needs at least six cards before a deal.");
        hands[side].push(card);
        events.push({ type: "card", side, card });
    };
    const rule = (id, text) => events.push({ type: "rule", id, text });
    ["player", "banker", "player", "banker"].forEach(deal);
    const playerOpening = handTotal(hands.player);
    const bankerOpening = handTotal(hands.banker);

    if (playerOpening >= 8 || bankerOpening >= 8) {
        rule("natural", `Natural: Player has ${playerOpening}, Banker has ${bankerOpening}. At least one opening hand is 8 or 9, so neither hand draws.`);
    } else {
        rule("natural", `No natural: Player opens with ${playerOpening}, Banker with ${bankerOpening}. Neither has 8 or 9; apply the drawing rules.`);
        const playerDrew = playerOpening <= 5;
        rule("player", `Player ${playerDrew ? "draws" : "stands"} on ${playerOpening}: Player ${playerDrew ? "must draw on 0–5" : "must stand on 6–7"}.`);
        if (playerDrew) deal("player");
        const third = playerDrew ? cardValue(hands.player[2]) : null;
        const shouldDraw = bankerDraws(bankerOpening, third);
        const conditions = {
            3: "draw on any third-card value except 8",
            4: "draw only on third-card values 2–7",
            5: "draw only on third-card values 4–7",
            6: "draw only on third-card values 6 or 7",
            7: "always stand on 7",
        };
        const reason = third === null
            ? "Player stood, so Banker draws on 0–5 and stands on 6–7"
            : `Player’s third-card value is ${third}; ${bankerOpening <= 2 ? "Banker always draws on 0–2" : conditions[bankerOpening]}`;
        rule(`banker-${bankerOpening <= 2 ? "0-2" : bankerOpening}`, `Banker ${shouldDraw ? "draws" : "stands"} on ${bankerOpening}. ${reason}.`);
        if (shouldDraw) deal("banker");
    }

    const player = handTotal(hands.player);
    const banker = handTotal(hands.banker);
    const winner = player === banker ? "tie" : player > banker ? "player" : "banker";
    events.push({ type: "result", winner, player, banker });
    return events;
}

export function settleBet(choice, winner, stakeCents) {
    if (choice === winner) {
        const profit = Math.round(stakeCents * (choice === "tie" ? 8 : choice === "banker" ? 0.95 : 1));
        return { net: profit, returned: stakeCents + profit, outcome: "win" };
    }
    if (winner === "tie" && choice !== "tie") return { net: 0, returned: stakeCents, outcome: "push" };
    return { net: -stakeCents, returned: 0, outcome: "lose" };
}
