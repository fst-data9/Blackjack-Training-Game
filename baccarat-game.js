import { buildBigRoad, buildBeadPlate } from "./baccarat-scoreboard.js";
import { createShoe, createPracticeCards, dealRound, handTotal } from "./baccarat-engine.js";
import { SIDES, emptyBets, totalBets, validateBets, addChip, doubleBets, settleBets } from "./baccarat-bets.js";

const byId = id => document.getElementById(id);
const form = byId("baccaratBetForm");
const choices = byId("baccaratBetChoices");
const amount = byId("baccaratBetAmount");
const squeeze = byId("baccaratSqueeze");
const pace = byId("baccaratPace");
const peelNotice = byId("baccaratPeelNotice");
const phase = byId("baccaratPhase");
const scenario = byId("baccaratScenario");
const dealButton = byId("baccaratDeal");
const resetButton = byId("baccaratReset");
const doubleButton = byId("baccaratDouble");
const placeButton = byId("baccaratPlaceBet");
const clearButton = byId("baccaratClear");
const undoButton = byId("baccaratUndo");
const repeatButton = byId("baccaratRepeat");
const status = byId("baccaratStatus");
const squeezeControls = byId("baccaratSqueezeControls");
const peel = byId("baccaratPeel");
const revealButton = byId("baccaratReveal");
const revealAllButton = byId("baccaratRevealAll");
const reasons = byId("baccaratReasons");
const money = cents => (cents / 100).toLocaleString("en-AU", { style: "currency", currency: "AUD" });
const title = side => ({ player: "Player", banker: "Banker", tie: "Tie" })[side];
const cardName = card => `${({ A: "Ace", J: "Jack", Q: "Queen", K: "King" })[card.rank] || card.rank} of ${({ S: "spades", H: "hearts", D: "diamonds", C: "clubs" })[card.suit]}`;

// Baccarat is browser-local and independent of blackjack accounts and statistics.
let bankroll = 100000;
let shoe = [];
let round = null;
let pending = null;
let timer = null;
let resultTimer = null;
let focusNextCard = false;
let visibleHands = { player: [], banker: [] };
let handsPlayed = 0;
let bets = emptyBets(), lastBets = emptyBets();
let undo = [];
const wins = { player: 0, banker: 0, tie: 0 };
const history = [];

function updateBankroll() {
    byId("baccaratBankroll").textContent = money(bankroll);
    amount.max = String(Math.floor(bankroll / 100));
}
function updateMetrics() {
    byId("baccaratPlayerWins").textContent = wins.player;
    byId("baccaratBankerWins").textContent = wins.banker;
    byId("baccaratHandsPlayed").textContent = handsPlayed;
}
function lockControls(locked) {
    for (const control of [choices, amount, squeeze, pace, scenario, resetButton, doubleButton, placeButton, clearButton, undoButton, repeatButton, dealButton, ...document.querySelectorAll("[data-baccarat-chip]")]) control.disabled = locked;
    if (!locked) updateBetMarkers();
}
function lockReveal(locked) {
    peel.disabled = revealButton.disabled = revealAllButton.disabled = locked;
}
function announce(text) { status.textContent = text; }
function setPhase(state, text) { phase.dataset.phase = state; phase.textContent = text; }
function hideOutcome() {
    clearTimeout(resultTimer); resultTimer = null;
    byId("baccaratResult").hidden = true;
}
function showOutcome(event, settlement) {
    hideOutcome();
    const popup = byId("baccaratResult");
    popup.dataset.winner = event.winner;
    popup.dataset.net = settlement.net > 0 ? "win" : settlement.net < 0 ? "lose" : "push";
    byId("baccaratResultTitle").textContent = event.winner === "tie" ? "Tie" : `${title(event.winner)} wins`;
    byId("baccaratResultTotals").textContent = `Player ${event.player} · Banker ${event.banker}`;
    byId("baccaratResultNet").textContent = `${settlement.net > 0 ? "+" : ""}${money(settlement.net)}`;
    byId("baccaratResultReturn").textContent = `${money(settlement.returned)} returned · ${money(settlement.stake)} wagered`;
    for (const side of ["player", "banker"]) document.querySelector(`.baccarat-${side}`).dataset.result = event.winner === "tie" ? "tie" : event.winner === side ? "win" : "lose";
    popup.hidden = false;
    if (isVisible()) popup.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    resultTimer = setTimeout(hideOutcome, 5000);
}
function isVisible() { return !document.querySelector('[data-placeholder-content="casino-games"]').hidden; }
function showTotal(side) { byId(`baccarat${title(side)}Total`).textContent = `Total: ${handTotal(visibleHands[side])}`; }
function cardFace(card) {
    const image = document.createElement("img");
    image.src = `/images/cards/${card.rank}${card.suit}.svg`;
    image.alt = cardName(card);
    image.draggable = false;
    return image;
}
function scheduleNext(delay = round.delay) { clearTimeout(timer); timer = setTimeout(nextEvent, delay); }
function revealPending() {
    if (!pending) return;
    const { element, card, side, manual } = pending;
    const wasFocused = document.activeElement === element || squeezeControls.contains(document.activeElement);
    const face = document.createElement("div");
    face.className = "baccarat-card dealt";
    face.append(cardFace(card));
    element.replaceWith(face);
    visibleHands[side].push(card);
    showTotal(side);
    pending = null;
    if (manual) round.peeled = true;
    if (manual) setPhase("dealing", `${title(side)} draw revealed`);
    lockReveal(true);
    squeezeControls.hidden = true;
    announce(`${title(side)} reveals ${cardName(card)}. Total: ${handTotal(visibleHands[side])}.`);
    if (wasFocused) focusNextCard = true;
    scheduleNext();
}
function setPeel(value) {
    if (!pending) return;
    const progress = Math.max(0, Math.min(100, Number(value)));
    peel.value = String(progress);
    const edge = pending.element.dataset.peelEdge || "bottom";
    pending.element.style.setProperty("--peel", `${progress}%`);
    pending.element.style.setProperty("--peel-x", edge === "right" ? `${progress}%` : "0%");
    pending.element.style.setProperty("--peel-y", edge === "bottom" ? `${progress}%` : "0%");
    pending.element.style.setProperty("--curl", `${Math.min(24, progress * .65)}px`);
    pending.element.style.setProperty("--fold-visible", progress > 0 ? "1" : "0");
    if (progress >= 100) revealPending();
}
function showCard(event) {
    if (round.cardsLeft !== null) byId("baccaratShoeCount").textContent = `${--round.cardsLeft} / 416 cards left`;
    setPhase("dealing", visibleHands[event.side].length === 2 ? `${title(event.side)} draws` : "Opening deal · Player, Banker, Player, Banker");
    const container = byId(`baccarat${title(event.side)}Cards`);
    container.querySelector(".baccarat-empty")?.remove();
    const element = document.createElement("button");
    element.type = "button";
    element.className = "baccarat-card squeeze-card";
    element.dataset.peelEdge = "bottom";
    element.setAttribute("aria-label", `Squeeze ${title(event.side)} card ${visibleHands[event.side].length + 1}. Drag an edge to peek, or press Enter to reveal.`);
    const face = cardFace(event.card);
    // Hidden values neither enter the accessible name nor visible hand totals.
    face.alt = "";
    face.setAttribute("aria-hidden", "true");
    const back = document.createElement("span"); back.className = "baccarat-card-back"; back.setAttribute("aria-hidden", "true");
    const fold = document.createElement("span"); fold.className = "baccarat-card-fold"; fold.setAttribute("aria-hidden", "true");
    element.append(face, back, fold);
    container.append(element);
    pending = { ...event, element };
    // Only the backed hand’s third card gets a suspense reveal; all other cards turn over automatically.
    // Use the visible deal position, never the predealt winner or future card values.
    const peelDraw = round.squeeze && round.bets[event.side] > 0 && visibleHands[event.side].length === 2;
    pending.manual = peelDraw;
    if (!peelDraw) return revealPending();
    peel.value = "0";
    lockReveal(false);
    squeezeControls.hidden = false;
    setPhase("squeeze", `Your ${title(event.side)} draw · peel or reveal`);
    peelNotice.textContent = `Your ${title(event.side)} draw is ready. Drag the face-down card’s edge to peel, use the slider, or select Reveal card.`;
    if (isVisible()) {
        element.focus({ preventScroll: true }); focusNextCard = false;
        element.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
    announce(`${title(event.side)} card ${visibleHands[event.side].length + 1} is face down. Peel an edge or select Reveal card.`);
    let drag = null;
    element.addEventListener("pointerdown", event => {
        if (event.button !== 0 || event.isPrimary === false || drag || !pending || pending.element !== element) return;
        const box = element.getBoundingClientRect();
        const fromRight = (box.right - event.clientX) / box.width;
        const fromBottom = (box.bottom - event.clientY) / box.height;
        element.dataset.peelEdge = fromRight < fromBottom ? "right" : "bottom";
        drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, progress: Number(peel.value) };
        element.setPointerCapture(event.pointerId);
        setPeel(peel.value);
    });
    element.addEventListener("pointermove", event => {
        if (!drag || event.pointerId !== drag.pointerId || !pending || pending.element !== element) return;
        const horizontal = element.dataset.peelEdge === "right";
        const distance = horizontal ? drag.x - event.clientX : drag.y - event.clientY;
        const size = horizontal ? element.offsetWidth : element.offsetHeight;
        setPeel(drag.progress + distance / size * 140);
    });
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) element.addEventListener(name, event => { if (event.pointerId === drag?.pointerId) drag = null; });
    element.addEventListener("click", event => { if (event.detail === 0 && pending?.element === element) revealPending(); });
}
function showRule(event) {
    setPhase("dealing", event.id === "natural" ? "Checking opening totals" : `${event.id === "player" ? "Player" : "Banker"} drawing rule`);
    const item = document.createElement("li"); item.textContent = event.text; reasons.append(item);
    byId("baccaratRuleIntro").hidden = true;
    document.querySelectorAll("[data-baccarat-rule]").forEach(element => element.classList.toggle("baccarat-current-rule", element.dataset.baccaratRule === event.id));
    byId("baccaratCoachHeading").textContent = event.id === "natural"
        ? (event.text.startsWith("Natural:") ? "A natural ends the deal." : "No natural. Apply the draw rules.")
        : event.id === "player" ? "Player’s drawing rule" : "Banker’s drawing rule";
    byId("baccaratCoachReason").textContent = event.text;
    announce(event.text);
}
function renderScoreboards() {
    for (const side of ["player", "banker", "tie"]) byId(`baccaratTracker${side[0].toUpperCase() + side.slice(1)}`).textContent = wins[side];
    const bigRoad = buildBigRoad(history);
    const offset = Math.max(0, ...bigRoad.map(cell => cell.column - 11));
    for (const [id, cells, shift] of [["baccaratBigRoad", bigRoad.filter(cell => cell.column >= offset), offset], ["baccaratRoad", buildBeadPlate(history), 0]]) {
        byId(id).replaceChildren(...cells.map(cell => {
            const item = document.createElement("li");
            item.dataset.winner = cell.winner || "tie";
            item.style.gridRow = String(cell.row + 1); item.style.gridColumn = String(cell.column - shift + 1);
            const marker = document.createElement("span"); marker.className = "road-marker";
            if (id === "baccaratRoad") marker.textContent = String(cell.winner === "banker" ? cell.banker : cell.player);
            else if (cell.ties) { marker.textContent = cell.ties > 1 ? String(cell.ties) : ""; marker.classList.add("has-ties"); }
            item.append(marker);
            for (const [flag, name] of [[cell.playerPair, "player-pair"], [cell.bankerPair, "banker-pair"], [cell.natural, "natural"]]) {
                if (flag) { const dot = document.createElement("i"); dot.className = `road-${name}`; dot.setAttribute("aria-hidden", "true"); item.append(dot); }
            }
            const description = `Hand ${cell.hand}: ${cell.winner ? (cell.winner === "tie" ? "Tie" : title(cell.winner)) : "Leading ties"}${cell.player === undefined ? "" : `, Player ${cell.player}, Banker ${cell.banker}`}${cell.ties ? `, ${cell.ties} ${cell.ties === 1 ? "tie" : "ties"}` : ""}${cell.natural ? ", natural" : ""}${cell.playerPair ? ", Player pair" : ""}${cell.bankerPair ? ", Banker pair" : ""}`;
            item.setAttribute("aria-label", description); item.title = description; return item;
        }));
    }
}
function updateBetMarkers() {
    const current = round?.bets || bets, total = totalBets(current);
    for (const label of choices.querySelectorAll("label")) {
        const side = label.querySelector("input").value;
        label.dataset.stake = String(current[side] / 100);
        label.dataset.placed = String(current[side] > 0);
        const payout = round?.settlement?.payouts.find(payout => payout.choice === side);
        label.dataset.result = payout?.outcome || "";
        label.dataset.returned = payout ? String(payout.returned / 100) : "";
    }
    byId("baccaratTotalBet").textContent = money(total);
    byId("baccaratAvailable").textContent = money(bankroll - (round ? 0 : total));
    for (const button of document.querySelectorAll("[data-baccarat-chip]")) button.setAttribute("aria-pressed", String(button.dataset.baccaratChip === amount.value));
    if (!round) {
        dealButton.disabled = total === 0;
        doubleButton.disabled = clearButton.disabled = total === 0;
        undoButton.disabled = undo.length === 0;
        repeatButton.disabled = total > 0 || totalBets(lastBets) === 0 || totalBets(lastBets) > bankroll;
    }
}
amount.addEventListener("input", updateBetMarkers);
updateBetMarkers();
squeeze.addEventListener("change", () => {
    squeeze.nextElementSibling.querySelector("small").textContent = squeeze.checked ? "On · turn off for automatic reveals" : "Off · turn on to peel your draw";
    peelNotice.textContent = squeeze.checked ? "Squeeze is on. If your Player or Banker hand draws a third card, it waits here for you to peel." : "Automatic reveal is on. Enable Squeeze my draw to peel your hand’s third card.";
});
function finish(event) {
    setPhase("settling", "Hand complete · collecting and paying bets");
    const settlement = settleBets(round.bets, event.winner);
    round.settlement = settlement;
    bankroll += settlement.returned; updateBankroll();
    updateBetMarkers();
    handsPlayed++; wins[event.winner]++; updateMetrics();
    history.push({ ...event, natural: handTotal(visibleHands.player.slice(0, 2)) >= 8 || handTotal(visibleHands.banker.slice(0, 2)) >= 8,
        playerPair: visibleHands.player[0].rank === visibleHands.player[1].rank, bankerPair: visibleHands.banker[0].rank === visibleHands.banker[1].rank });
    renderScoreboards();
    byId("baccaratHistoryEmpty").hidden = true;
    byId("baccaratHistoryCount").textContent = `${handsPlayed} dealt`;
    const outcome = event.winner === "tie" ? "Tie" : `${title(event.winner)} wins`;
    const payout = settlement.payouts.map(payout => payout.outcome === "push" ? `Your ${title(payout.choice)} bet pushes; ${money(payout.stake)} returned.`
        : payout.outcome === "win" ? `Your ${title(payout.choice)} bet wins ${money(payout.net)}${payout.choice === "banker" ? " after 5% commission" : ""}; ${money(payout.returned)} returned including your stake.`
            : `Your ${title(payout.choice)} bet loses ${money(payout.stake)}.`).join(" ");
    status.className = `status round-result result-${settlement.net > 0 ? "win" : settlement.net < 0 ? "lose" : "push"}`;
    announce(`${outcome}: Player ${event.player}, Banker ${event.banker}. ${payout}`);
    showOutcome(event, settlement);
    peelNotice.textContent = round.peeled ? "Your draw is revealed. Place your next bet when ready."
        : !round.bets.player && !round.bets.banker ? "No squeeze on Tie bets: both hands reveal automatically."
        : !round.squeeze ? "Automatic reveal is on. Enable Squeeze my draw to peel your next draw."
        : "No squeeze this hand: your backed hands did not draw a third card. Naturals and standing hands reveal automatically.";
    const returnFocus = focusNextCard || squeezeControls.contains(document.activeElement);
    focusNextCard = false; squeezeControls.hidden = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
        round = null; lockControls(false); setPhase("betting", `${outcome}: ${event.player}–${event.banker} · Bets open`);
        if (returnFocus && isVisible()) (repeatButton.disabled ? amount : repeatButton).focus({ preventScroll: true });
    }, round.delay);
}
function nextEvent() {
    if (!round || pending) return;
    const event = round.events.shift();
    if (!event) return;
    if (event.type === "card") return showCard(event);
    if (event.type === "result") return finish(event);
    showRule(event); scheduleNext(Math.round(round.delay * .6));
}
form.addEventListener("submit", event => {
    event.preventDefault(); if (round) return;
    flushSpotTap();
    cancelChipDrag(true);
    try { validateBets(bets, bankroll); if (totalBets(bets) === 0) throw new Error("Place at least one chip before dealing."); }
    catch (error) { announce(error.message); return; }
    hideOutcome();
    for (const side of ["player", "banker"]) delete document.querySelector(`.baccarat-${side}`).dataset.result;
    let events, cardsLeft = null;
    if (scenario.value === "random") {
        if (shoe.length < 6) shoe = createShoe();
        cardsLeft = shoe.length;
        events = dealRound(() => shoe.pop());
        byId("baccaratShoeCount").textContent = `${cardsLeft} / 416 cards left`;
    } else {
        const example = createPracticeCards(scenario.value);
        events = dealRound(() => example.shift());
        byId("baccaratShoeCount").textContent = "Focused drill · independent hands";
    }
    lastBets = { ...bets };
    round = { stake: totalBets(bets), bets: { ...bets }, squeeze: squeeze.checked, delay: ({ table: 850, relaxed: 1150, quick: 350 })[pace.value] || 850, events, cardsLeft };
    bets = emptyBets(); undo = [];
    peelNotice.textContent = round.squeeze && (round.bets.player || round.bets.banker) ? "Squeeze is on for your backed hands. Opening cards reveal automatically; your third-card draws will wait for you." : "This hand reveals automatically.";
    bankroll -= round.stake; updateBankroll(); lockControls(true);
    updateBetMarkers();
    status.className = "status"; reasons.replaceChildren(); byId("baccaratRuleIntro").hidden = false;
    byId("baccaratCoachHeading").textContent = "The opening deal";
    byId("baccaratCoachReason").textContent = "Two cards are dealt to each hand. The table then checks for a natural 8 or 9 before applying the fixed drawing rules.";
    visibleHands = { player: [], banker: [] };
    for (const side of ["player", "banker"]) { byId(`baccarat${title(side)}Cards`).replaceChildren(); byId(`baccarat${title(side)}Total`).textContent = "Total: —"; }
    document.querySelectorAll(".baccarat-current-rule").forEach(element => element.classList.remove("baccarat-current-rule"));
    if (isVisible() && matchMedia("(max-width: 820px)").matches) document.querySelector(".baccarat-hands").scrollIntoView({ block: "center", behavior: "instant" });
    setPhase("closed", "No more bets");
    scheduleNext(Math.min(1000, round.delay));
});
peel.addEventListener("input", () => setPeel(peel.value));
revealButton.addEventListener("click", revealPending);
revealAllButton.addEventListener("click", () => { if (!round) return; round.squeeze = false; squeezeControls.hidden = true; revealPending(); });
let chipDrag = null;
const suppressedChipClicks = new WeakSet();
function cancelChipDrag(cancelled = false) {
    const drag = chipDrag; chipDrag = null;
    if (cancelled && drag?.ghost) suppressedChipClicks.add(drag.button);
    drag?.ghost?.remove();
    choices.querySelectorAll(".baccarat-drop-target").forEach(label => label.classList.remove("baccarat-drop-target"));
    if (drag?.button.hasPointerCapture(drag.pointerId)) drag.button.releasePointerCapture(drag.pointerId);
}
function betAt(x, y) {
    if (round || !isVisible()) return null;
    const label = document.elementFromPoint(x, y)?.closest(".baccarat-bets label");
    return label && choices.contains(label) && !label.querySelector("input").disabled ? label : null;
}
function editBets(edit, message) {
    if (round) return false;
    try {
        const next = validateBets(edit(), bankroll);
        if (SIDES.some(side => next[side] !== bets[side])) { undo.push({ ...bets }); bets = { ...next }; }
        status.className = "status";
        updateBetMarkers(); announce(message || `${money(totalBets(bets))} on the table. Ready to deal.`);
        return true;
    } catch (error) { announce(error.message); return false; }
}
function chipValue() {
    const value = Number(amount.value);
    if (!Number.isSafeInteger(value) || value < 1) throw new Error("Choose a positive whole-dollar chip amount.");
    return value * 100;
}
function placeChip(side, value) { return editBets(() => addChip(bets, side, value, bankroll)); }
function doubleBet(side = null) { editBets(() => doubleBets(bets, side, bankroll)); }
placeButton.addEventListener("click", () => {
    flushSpotTap();
    editBets(() => ({ ...bets, [form.elements.baccaratBet.value]: chipValue() }));
});
doubleButton.addEventListener("click", () => { flushSpotTap(); doubleBet(); });
clearButton.addEventListener("click", () => { flushSpotTap(); editBets(emptyBets, "Bets cleared. Betting remains open."); });
undoButton.addEventListener("click", () => {
    flushSpotTap(); if (round || !undo.length) return;
    bets = undo.pop(); status.className = "status"; updateBetMarkers(); announce("Last chip placement undone.");
});
repeatButton.addEventListener("click", () => {
    flushSpotTap(); if (totalBets(bets)) return;
    editBets(() => ({ ...lastBets }), "Last wagers repeated. Review the chips, then deal when ready.");
});
let spotTap = null;
function cancelSpotTap() { if (spotTap) clearTimeout(spotTap.timer); spotTap = null; }
function flushSpotTap() {
    const tap = spotTap; cancelSpotTap();
    if (tap) placeChip(tap.side, tap.value);
}
let lastTouch = null;
let lastBetPointer = "mouse";
let skipSpotClick = false;
choices.addEventListener("click", event => {
    const input = event.target.closest("label")?.querySelector("input");
    if (!input || round) return;
    // A label may forward a second click to its input. Only count the input click.
    if (event.target !== input) return;
    if (skipSpotClick) { skipSpotClick = false; return; }
    if (event.detail > 1) return;
    flushSpotTap();
    try { spotTap = { side: input.value, value: chipValue(), timer: setTimeout(flushSpotTap, 500) }; }
    catch (error) { announce(error.message); }
});
choices.addEventListener("pointerup", event => {
    lastBetPointer = event.pointerType;
    const label = event.target.closest("label");
    if (event.pointerType !== "touch" || !label || round) { lastTouch = null; return; }
    const side = label.querySelector("input").value, now = performance.now();
    if (lastTouch?.side === side && now - lastTouch.time < 400) { cancelSpotTap(); doubleBet(side); lastTouch = null; skipSpotClick = true; }
    else lastTouch = { side, time: now };
});
choices.addEventListener("dblclick", event => {
    if (lastBetPointer === "touch") return; // Touch double-taps are handled above.
    const input = event.target.closest("label")?.querySelector("input");
    if (input && !round) { event.preventDefault(); cancelSpotTap(); doubleBet(input.value); }
});
for (const button of document.querySelectorAll("[data-baccarat-chip]")) {
    button.draggable = false;
    button.addEventListener("click", event => {
        if (suppressedChipClicks.has(button) && event.detail !== 0) { suppressedChipClicks.delete(button); event.preventDefault(); return; }
        if (!round) { flushSpotTap(); amount.value = button.dataset.baccaratChip; updateBetMarkers(); }
    });
    button.addEventListener("pointerdown", event => {
        if (round || event.button !== 0 || event.isPrimary === false) return;
        flushSpotTap(); cancelChipDrag(true); lastTouch = null; suppressedChipClicks.delete(button);
        chipDrag = { button, pointerId: event.pointerId, x: event.clientX, y: event.clientY, value: Number(button.dataset.baccaratChip), ghost: null };
        button.setPointerCapture(event.pointerId);
    });
    button.addEventListener("pointermove", event => {
        const drag = chipDrag;
        if (!drag || drag.button !== button || drag.pointerId !== event.pointerId) return;
        if (!drag.ghost && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) return;
        if (!drag.ghost) {
            drag.ghost = document.createElement("span"); drag.ghost.className = "baccarat-drag-chip";
            drag.ghost.textContent = String(drag.value); drag.ghost.setAttribute("aria-hidden", "true");
            drag.ghost.style.backgroundColor = getComputedStyle(button).backgroundColor;
            document.body.append(drag.ghost);
        }
        drag.ghost.style.left = `${Math.max(0, Math.min(innerWidth - 48, event.clientX - 24))}px`;
        drag.ghost.style.top = `${Math.max(0, Math.min(innerHeight - 48, event.clientY - 24))}px`;
        const target = betAt(event.clientX, event.clientY);
        choices.querySelectorAll("label").forEach(label => label.classList.toggle("baccarat-drop-target", label === target));
    });
    button.addEventListener("pointerup", event => {
        const drag = chipDrag;
        if (!drag || drag.button !== button || drag.pointerId !== event.pointerId) return;
        if (drag.ghost) {
            suppressedChipClicks.add(button);
            const label = betAt(event.clientX, event.clientY);
            if (label) {
                const side = label.querySelector("input").value;
                form.elements.baccaratBet.value = side;
                placeChip(side, drag.value * 100);
            }
        }
        cancelChipDrag();
    });
    for (const event of ["pointercancel", "lostpointercapture"]) button.addEventListener(event, () => {
        if (chipDrag?.button === button) cancelChipDrag(true);
    });
}
document.addEventListener("keydown", event => { if (event.key === "Escape" && chipDrag) cancelChipDrag(true); });
resetButton.addEventListener("click", () => {
    if (round) return;
    cancelSpotTap(); cancelChipDrag(true); bets = emptyBets(); undo = [];
    hideOutcome();
    bankroll = 100000; updateBankroll(); status.className = "status";
    updateBetMarkers();
    announce("Practice bankroll reset to $1,000.00. Place a bet to deal again.");
});
if (["localhost", "127.0.0.1"].includes(location.hostname) || location.protocol === "file:") {
    window.__BACCARAT_TEST__ = { setShoe(cards) {
        if (round) throw new Error("Finish the current hand before replacing the shoe.");
        if (cards.length < 6) throw new Error("Provide at least six cards.");
        shoe = cards.map(card => ({ ...card })).reverse();
    } };
}
