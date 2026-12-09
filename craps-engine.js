// Standard craps with win-only Buy commission: bar 12, double Field on 2/12, 3/4/5x
// taking odds and maximum 6x flat laying odds. All money is integer cents.
// Come odds and Place/Buy bets are off on a come-out; Don't Come odds work.
export const POINTS = Object.freeze([4, 5, 6, 8, 9, 10]);

const FLATS = ["pass", "dontPass", "come", "dontCome", "field"];
const takeRatio = number => [4, 10].includes(number) ? [2, 1] : [5, 9].includes(number) ? [3, 2] : [6, 5];
const placeRatio = number => [4, 10].includes(number) ? [9, 5] : [5, 9].includes(number) ? [7, 5] : [7, 6];
const takeMultiple = number => [4, 10].includes(number) ? 3 : [5, 9].includes(number) ? 4 : 5;
const dollars = cents => `$${(cents / 100).toFixed(2)}`;

function cents(value, label = "Amount") {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${label} must be nonnegative integer cents.`);
    return value;
}
function sum(values) {
    return values.reduce((total, value) => cents(total + cents(value), "Total"), 0);
}
function descriptor(state, key) {
    if (FLATS.includes(key)) return { kind: key, increment: 100 };
    if (key === "passOdds" || key === "dontPassOdds") return oddsDescriptor(key, key === "passOdds" ? "pass" : "dontPass", state.point, key === "dontPassOdds");
    const match = /^(come|dontCome|comeOdds|dontComeOdds|place|buy):(4|5|6|8|9|10)$/.exec(key);
    if (!match) throw new TypeError("Choose a supported craps bet.");
    const kind = match[1], number = Number(match[2]);
    if (kind === "buy") return { kind, number, increment: ([4, 10].includes(number) ? 1 : [5, 9].includes(number) ? 2 : 5) * 100 };
    if (kind === "place") return { kind, number, increment: ([6, 8].includes(number) ? 6 : 5) * 100 };
    if (kind === "come" || kind === "dontCome") return { kind: `${kind}Point`, number, increment: 100 };
    return oddsDescriptor(key, `${kind === "comeOdds" ? "come" : "dontCome"}:${number}`, number, kind === "dontComeOdds");
}
function oddsDescriptor(key, flatKey, number, laying) {
    const [numerator, denominator] = number ? takeRatio(number) : [1, 1];
    return { kind: "odds", key, flatKey, number, laying, increment: (laying ? numerator : denominator) * 100 };
}
function checkState(state) {
    if (!state || typeof state !== "object" || (state.point !== null && !POINTS.includes(state.point))) throw new TypeError("Invalid craps point.");
    cents(state.bankroll, "Bankroll");
    if (!Number.isSafeInteger(state.baseBet) || state.baseBet < 100 || state.baseBet % 100) throw new RangeError("Invalid base wager.");
    if (!state.bets || typeof state.bets !== "object" || Array.isArray(state.bets)) throw new TypeError("Invalid craps wagers.");
    for (const [key, amount] of Object.entries(state.bets)) {
        cents(amount, "Stake");
        const bet = descriptor(state, key);
        if (amount <= 0 || amount % bet.increment) throw new RangeError("Stake does not match its legal chip increment.");
        if (bet.kind === "odds") {
            if (!bet.number || !state.bets[bet.flatKey]) throw new Error("Odds require an established flat contract.");
            const limit = state.bets[bet.flatKey] * (bet.laying ? 6 : takeMultiple(bet.number));
            if (!Number.isSafeInteger(limit) || amount > limit) throw new RangeError("Odds exceed the table limit.");
        }
    }
    sum([state.bankroll, ...Object.values(state.bets)]);
    if (!Number.isSafeInteger(state.rollCount) || state.rollCount < 0 || !Number.isSafeInteger(state.shooterNumber) || state.shooterNumber < 1) throw new TypeError("Invalid craps session.");
    return state;
}

export function createGame(bankroll = 100000) {
    cents(bankroll, "Bankroll");
    return { bankroll, baseBet: 500, point: null, bets: {}, rollCount: 0, shooterNumber: 1, lastRoll: null, messages: ["Come-out roll. Place your bets."], settlements: [] };
}

// Recommendations affect new additions only; settled line wagers remain the base.
export function recommendedAmount(state, key, requested = state.baseBet) {
    checkState(state);
    cents(requested, "Chip amount");
    if (!requested) throw new RangeError("Choose a positive chip amount.");
    const { increment } = descriptor(state, key);
    return cents(Math.ceil(requested / increment) * increment, "Recommended amount");
}

// 5% of the stake, collected only on a win, rounded up to $1 chips (minimum $1).
export function buyCommission(stake) {
    cents(stake, "Buy stake");
    if (!stake) throw new RangeError("Buy stake must be positive.");
    return Math.max(100, Math.ceil(stake / 2000) * 100);
}

export function totalStake(state) { checkState(state); return sum(Object.values(state.bets)); }

// max is the maximum ADDITIONAL stake that placeBet accepts now, not the
// maximum final slot stake. totalLimit is the uncapped-by-bankroll odds limit.
export function betRules(state, key) {
    checkState(state);
    const bet = descriptor(state, key);
    let reason = "", totalLimit = null;
    if (["pass", "dontPass"].includes(bet.kind) && state.point !== null) reason = "Line flat bets are placed only before a come-out roll; use odds after the point.";
    if (["come", "dontCome"].includes(bet.kind) && state.point === null) reason = "Come and Don't Come bets need an established table point.";
    if (["comePoint", "dontComePoint"].includes(bet.kind)) reason = "Traveled flat contracts are created by a roll, not by placing chips on their number.";
    if (bet.kind === "odds") {
        if (!bet.number || !state.bets[bet.flatKey]) reason = "First establish the corresponding line or Come contract.";
        else totalLimit = state.bets[bet.flatKey] * (bet.laying ? 6 : takeMultiple(bet.number));
    }
    const capacity = totalLimit === null ? state.bankroll : Math.max(0, totalLimit - (state.bets[key] || 0));
    const max = Math.floor(Math.min(state.bankroll, capacity) / bet.increment) * bet.increment;
    if (!reason && max < bet.increment) reason = totalLimit !== null && capacity < bet.increment ? "The odds limit has been reached." : "Not enough available chips for this bet's increment.";
    const removable = Boolean(state.bets[key]) && !(key === "pass" && state.point !== null) && bet.kind !== "comePoint";
    const working = Boolean(state.bets[key]) && !(state.point === null && (["place", "buy"].includes(bet.kind) || key.startsWith("comeOdds:")));
    return { allowed: !reason, min: bet.increment, increment: bet.increment, max: reason ? 0 : max, totalLimit, removable, working, reason };
}

export function placeBet(state, key, amount) {
    cents(amount, "Chip amount");
    const rule = betRules(state, key);
    if (!rule.allowed) throw new Error(rule.reason);
    if (!amount || amount % rule.increment) throw new RangeError(`Use ${dollars(rule.increment)} increments for this bet.`);
    if (amount > rule.max) throw new RangeError("That addition exceeds the available chips or odds limit.");
    const next = { ...state, bankroll: state.bankroll - amount, baseBet: ["pass", "dontPass"].includes(key) ? (state.bets[key] || 0) + amount : state.baseBet, bets: { ...state.bets, [key]: (state.bets[key] || 0) + amount }, settlements: [], messages: [`Added ${dollars(amount)} to ${key}.`] };
    return checkState(next);
}

export function removeBet(state, key) {
    const rule = betRules(state, key);
    if (!state.bets[key]) throw new Error("There is no stake to remove from that bet.");
    if (!rule.removable) throw new Error("An established Pass or Come flat contract must stay until it wins or loses.");
    const bets = { ...state.bets };
    let refund = bets[key]; delete bets[key];
    const oddsKey = key === "pass" ? "passOdds" : key === "dontPass" ? "dontPassOdds" : key.startsWith("dontCome:") ? key.replace("dontCome:", "dontComeOdds:") : null;
    if (oddsKey && bets[oddsKey]) { refund += bets[oddsKey]; delete bets[oddsKey]; }
    return checkState({ ...state, bankroll: cents(state.bankroll + refund), bets, settlements: [], messages: [`Removed ${key}; ${dollars(refund)} returned to available chips.`] });
}

// Relocate a whole Place/Buy stake without resizing it or changing its kind.
// Releasing the source first also permits moves when all chips are on the table.
export function moveBet(state, fromKey, toKey) {
    checkState(state);
    const from = descriptor(state, fromKey), to = descriptor(state, toKey);
    if (!["place", "buy"].includes(from.kind) || to.kind !== from.kind) throw new Error("Move a Place or Buy bet to another number of the same bet type.");
    if (from.number === to.number) throw new Error("Choose a different number for this bet.");
    const stake = state.bets[fromKey];
    if (!stake) throw new Error("There is no stake to move from that bet.");
    if (state.bets[`place:${to.number}`] || state.bets[`buy:${to.number}`]) throw new Error("Choose an uncovered number without a Place or Buy bet.");
    const next = placeBet(removeBet(state, fromKey), toKey, stake);
    return { ...next, messages: [`Moved ${dollars(stake)} from ${fromKey} to ${toKey}.`] };
}

// Removing a flat may also return its odds. Check the evolving bets so those
// associated odds are refunded once while established Pass/Come flats stay put.
export function removeAllBets(state) {
    checkState(state);
    let next = state;
    for (const key of Object.keys(state.bets)) {
        if (next.bets[key] && betRules(next, key).removable) next = removeBet(next, key);
    }
    if (next === state) return state;
    return { ...next, messages: [`Removed all removable bets; ${dollars(next.bankroll - state.bankroll)} returned to available chips. Established Pass/Come contracts stay until decided.`] };
}

export function resolveRoll(state, dice) {
    checkState(state);
    if (!Array.isArray(dice) || dice.length !== 2 || dice.some(die => !Number.isInteger(die) || die < 1 || die > 6)) throw new RangeError("Roll exactly two dice valued 1 through 6.");
    const total = dice[0] + dice[1], comeOut = state.point === null, sevenOut = !comeOut && total === 7;
    const next = { ...state, bets: { ...state.bets }, rollCount: state.rollCount + 1, shooterNumber: state.shooterNumber + (sevenOut ? 1 : 0), messages: [], settlements: [], lastRoll: { dice: [...dice], total, comeOut, sevenOut, pointBefore: state.point, shooterNumber: state.shooterNumber, net: 0 } };
    function settle(key, outcome, numerator = 1, denominator = 1, remains = false, commission = 0) {
        const stake = state.bets[key];
        if (!stake) return;
        const profit = outcome === "win" ? stake * numerator / denominator - commission : outcome === "lose" ? -stake : 0;
        if (!Number.isSafeInteger(profit)) throw new RangeError("Payout requires legal chip increments and supported amounts.");
        const returned = outcome === "lose" ? 0 : remains ? profit : stake + profit;
        cents(returned, "Returned chips");
        next.bankroll = cents(next.bankroll + returned, "Bankroll");
        if (!remains) delete next.bets[key];
        next.settlements.push({ key, stake, returned, net: profit, outcome, remains, ...(commission ? { commission } : {}) });
        next.messages.push(`${key}: ${outcome === "win" ? `wins ${dollars(profit)}` : outcome === "lose" ? `loses ${dollars(stake)}` : remains ? "push" : "stake returned"}${commission ? ` after ${dollars(commission)} commission` : ""}${remains ? "; stake stays on the table" : ""}.`);
    }
    function odds(flatKey, oddsKey, won, number, off = false) {
        if (!state.bets[flatKey]) return;
        settle(flatKey, won ? "win" : "lose");
        if (!state.bets[oddsKey]) return;
        if (off) { settle(oddsKey, "push"); return; }
        const [n, d] = takeRatio(number), laying = flatKey.startsWith("dont");
        settle(oddsKey, won ? "win" : "lose", laying ? d : n, laying ? n : d);
    }
    if (comeOut) {
        if ([7, 11].includes(total)) { settle("pass", "win"); settle("dontPass", "lose"); next.messages.unshift(`${total}: natural on the come-out.`); }
        else if ([2, 3, 12].includes(total)) {
            settle("pass", "lose");
            if (total !== 12) settle("dontPass", "win");
            else if (state.bets.dontPass) { settle("dontPass", "push", 1, 1, true); next.messages.push("Don't Pass bars 12: push; the stake stays for the next come-out."); }
            next.messages.unshift(`${total}: craps on the come-out.`);
        } else { next.point = total; next.messages.unshift(`Point ${total} is ON. Make ${total} before a 7.`); }
    } else if (total === state.point || total === 7) {
        odds("pass", "passOdds", total === state.point, state.point);
        odds("dontPass", "dontPassOdds", total === 7, state.point);
        next.point = null;
        next.messages.unshift(sevenOut ? "Seven out. The dice pass to the next shooter; point OFF." : `Point ${state.point} made. Same shooter; point OFF.`);
    } else next.messages.unshift(`${total} rolled. Point ${state.point} stays ON.`);

    // Resolve traveled contracts from the pre-roll ledger before moving new Come
    // bets. A same-number roll can pay an old contract and create a fresh one.
    for (const number of POINTS) {
        if (total === number || total === 7) {
            odds(`come:${number}`, `comeOdds:${number}`, total === number, number, comeOut);
            odds(`dontCome:${number}`, `dontComeOdds:${number}`, total === 7, number);
        }
    }
    for (const [key, against] of [["come", false], ["dontCome", true]]) {
        if (!state.bets[key]) continue;
        if (POINTS.includes(total)) {
            const target = `${key}:${total}`;
            next.bets[target] = (next.bets[target] || 0) + state.bets[key];
            delete next.bets[key];
            next.messages.push(`${key} travels to ${total}; it now follows its own point.`);
        } else if (against && total === 12) { settle(key, "push", 1, 1, true); next.messages.push("Don't Come bars 12: push; the stake stays in Don't Come."); }
        else settle(key, ([7, 11].includes(total) !== against) ? "win" : "lose");
    }
    if (state.bets.field) {
        const won = [2, 3, 4, 9, 10, 11, 12].includes(total);
        settle("field", won ? "win" : "lose", [2, 12].includes(total) ? 2 : 1);
    }
    if (!comeOut) {
        for (const number of POINTS) {
            if (total === number) { const [n, d] = placeRatio(number); settle(`place:${number}`, "win", n, d, true); }
            else if (total === 7) settle(`place:${number}`, "lose");
            if (total === number && state.bets[`buy:${number}`]) {
                const [n, d] = takeRatio(number);
                settle(`buy:${number}`, "win", n, d, true, buyCommission(state.bets[`buy:${number}`]));
            } else if (total === 7) settle(`buy:${number}`, "lose");
        }
    } else if (Object.keys(state.bets).some(key => key.startsWith("place:") || key.startsWith("buy:") || key.startsWith("comeOdds:"))) next.messages.push("Place/Buy bets and Come odds are OFF for this come-out roll. Don't Come odds work.");
    next.lastRoll.net = next.settlements.reduce((net, result) => net + result.net, 0);
    if (!Number.isSafeInteger(next.lastRoll.net)) throw new RangeError("Net result exceeds the supported amount.");
    return checkState(next);
}
