import { settleBet } from "./baccarat-engine.js";

export const SIDES = Object.freeze(["player", "banker", "tie"]);

export function emptyBets() { return { player: 0, banker: 0, tie: 0 }; }

function assertSide(side) {
    if (!SIDES.includes(side)) throw new TypeError("Choose Player, Banker or Tie.");
}

function inspectBets(bets) {
    if (!bets || typeof bets !== "object" || Array.isArray(bets)
        || ![Object.prototype, null].includes(Object.getPrototypeOf(bets))) {
        throw new TypeError("Bets must be a Player, Banker and Tie wager map.");
    }
    const keys = Reflect.ownKeys(bets);
    if (keys.length !== SIDES.length || keys.some(side => !SIDES.includes(side))) {
        throw new TypeError("Bets must contain exactly Player, Banker and Tie.");
    }
    let total = 0;
    for (const side of SIDES) {
        const value = Object.getOwnPropertyDescriptor(bets, side)?.value;
        if (!Number.isSafeInteger(value) || value < 0 || value % 100 !== 0) {
            throw new RangeError("Each wager must be a nonnegative whole-dollar amount in cents.");
        }
        total += value;
        if (!Number.isSafeInteger(total)) throw new RangeError("Total wager is too large.");
    }
    return total;
}

export function totalBets(bets) { return inspectBets(bets); }

// Bankroll may include cents from Banker commission; wagers use whole dollars.
// Validation returns the original map and never changes it.
export function validateBets(bets, bankrollCents) {
    const total = inspectBets(bets);
    if (!Number.isSafeInteger(bankrollCents) || bankrollCents < 0) {
        throw new RangeError("Practice bankroll must be a nonnegative amount in cents.");
    }
    if (total > bankrollCents) throw new RangeError("Total bet exceeds the available practice bankroll.");
    return bets;
}

export function addChip(bets, side, chipCents, bankrollCents) {
    validateBets(bets, bankrollCents);
    assertSide(side);
    if (!Number.isSafeInteger(chipCents) || chipCents <= 0 || chipCents % 100 !== 0) {
        throw new RangeError("Choose a positive whole-dollar chip amount in cents.");
    }
    const next = { ...bets, [side]: bets[side] + chipCents };
    return validateBets(next, bankrollCents);
}

export function doubleBets(bets, sideOrNull, bankrollCents) {
    validateBets(bets, bankrollCents);
    if (sideOrNull !== null) assertSide(sideOrNull);
    if ((sideOrNull === null ? totalBets(bets) : bets[sideOrNull]) === 0) {
        throw new RangeError("Place a bet before doubling it.");
    }
    const next = { ...bets };
    for (const side of SIDES) {
        if (sideOrNull === null || side === sideOrNull) next[side] *= 2;
    }
    return validateBets(next, bankrollCents);
}

export function settleBets(bets, winner) {
    validateBets(bets, Number.MAX_SAFE_INTEGER);
    assertSide(winner);
    const stake = totalBets(bets);
    if (stake === 0) throw new RangeError("Place a bet before dealing a hand.");
    const payouts = SIDES.filter(choice => bets[choice] > 0).map(choice => ({
        choice, stake: bets[choice], ...settleBet(choice, winner, bets[choice]),
    }));
    const returned = payouts.reduce((total, payout) => total + payout.returned, 0);
    const net = returned - stake;
    if (![returned, net, ...payouts.flatMap(payout => [payout.returned, payout.net])].every(Number.isSafeInteger)) {
        throw new RangeError("Settlement exceeds the supported amount in cents.");
    }
    return { stake, returned, net, payouts };
}
