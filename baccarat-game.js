import { createShoe, createPracticeCards, dealRound, handTotal, cardValue, bankerDraws, settleBet } from "./baccarat-engine.js";

const byId = id => document.getElementById(id);
const form = byId("baccaratBetForm");
const choices = byId("baccaratBetChoices");
const amount = byId("baccaratBetAmount");
const squeeze = byId("baccaratSqueeze");
const mode = byId("baccaratMode");
const scenario = byId("baccaratScenario");
const dealButton = byId("baccaratDeal");
const resetButton = byId("baccaratReset");
const status = byId("baccaratStatus");
const squeezeControls = byId("baccaratSqueezeControls");
const peel = byId("baccaratPeel");
const revealButton = byId("baccaratReveal");
const revealAllButton = byId("baccaratRevealAll");
const reasons = byId("baccaratReasons");
const coach = byId("baccaratCoach");
const decisionButtons = byId("baccaratDecisionButtons");
const drawButton = byId("baccaratDraw");
const standButton = byId("baccaratStand");
const continueButton = byId("baccaratContinue");
const feedback = byId("baccaratDecisionFeedback");
const money = cents => (cents / 100).toLocaleString("en-AU", { style: "currency", currency: "AUD" });
const title = side => side === "player" ? "Player" : "Banker";
const cardName = card => `${({ A: "Ace", J: "Jack", Q: "Queen", K: "King" })[card.rank] || card.rank} of ${({ S: "spades", H: "hearts", D: "diamonds", C: "clubs" })[card.suit]}`;

// Baccarat is browser-local and independent of blackjack accounts and statistics.
let bankroll = 100000;
let shoe = [];
let round = null;
let pending = null;
let decision = null;
let timer = null;
let focusNextCard = false;
let visibleHands = { player: [], banker: [] };
let attempts = 0, correct = 0, streak = 0, handsPlayed = 0;
const history = [];

function updateBankroll() {
    byId("baccaratBankroll").textContent = money(bankroll);
    amount.max = String(bankroll / 100);
}
function updateMetrics() {
    byId("baccaratAccuracy").textContent = attempts ? `${Math.round(correct / attempts * 100)}%` : "—";
    byId("baccaratCorrect").textContent = `${correct} / ${attempts} correct`;
    byId("baccaratStreak").textContent = streak;
    byId("baccaratHandsPlayed").textContent = handsPlayed;
}
function lockControls(locked) {
    for (const control of [choices, amount, squeeze, mode, scenario, resetButton, dealButton, ...document.querySelectorAll("[data-baccarat-chip]")]) control.disabled = locked;
}
function lockReveal(locked) {
    peel.disabled = revealButton.disabled = revealAllButton.disabled = locked;
}
function announce(text) { status.textContent = text; }
function isVisible() { return !document.querySelector('[data-placeholder-content="casino-games"]').hidden; }
function showTotal(side) { byId(`baccarat${title(side)}Total`).textContent = `Total: ${handTotal(visibleHands[side])}`; }
function cardFace(card) {
    const image = document.createElement("img");
    image.src = `/images/cards/${card.rank}${card.suit}.svg`;
    image.alt = cardName(card);
    image.draggable = false;
    return image;
}
function scheduleNext(delay = 350) { clearTimeout(timer); timer = setTimeout(nextEvent, delay); }
function revealPending() {
    if (!pending) return;
    const { element, card, side } = pending;
    const wasFocused = document.activeElement === element || squeezeControls.contains(document.activeElement);
    const face = document.createElement("div");
    face.className = "baccarat-card dealt";
    face.append(cardFace(card));
    element.replaceWith(face);
    visibleHands[side].push(card);
    showTotal(side);
    pending = null;
    lockReveal(true);
    squeezeControls.hidden = true;
    announce(`${title(side)} reveals ${cardName(card)}. Total: ${handTotal(visibleHands[side])}.`);
    if (wasFocused) focusNextCard = true;
    scheduleNext(round.squeeze ? 220 : 280);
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
    // Only third-card draws get a suspense reveal; opening cards turn over automatically.
    // Use the visible deal position, never the predealt winner or future card values.
    const peelDraw = round.squeeze && visibleHands[event.side].length === 2;
    if (!peelDraw) return revealPending();
    peel.value = "0";
    lockReveal(false);
    squeezeControls.hidden = false;
    if (focusNextCard && isVisible()) { element.focus({ preventScroll: true }); focusNextCard = false; }
    announce(`${title(event.side)} card ${visibleHands[event.side].length + 1} is face down. Peel an edge or select Reveal card.`);
    let drag = null;
    element.addEventListener("pointerdown", event => {
        if (event.button !== 0 || !pending || pending.element !== element) return;
        const box = element.getBoundingClientRect();
        const fromRight = (box.right - event.clientX) / box.width;
        const fromBottom = (box.bottom - event.clientY) / box.height;
        element.dataset.peelEdge = fromRight < fromBottom ? "right" : "bottom";
        drag = { x: event.clientX, y: event.clientY, progress: Number(peel.value) };
        element.setPointerCapture(event.pointerId);
        setPeel(peel.value);
    });
    element.addEventListener("pointermove", event => {
        if (!drag || !pending || pending.element !== element) return;
        const horizontal = element.dataset.peelEdge === "right";
        const distance = horizontal ? drag.x - event.clientX : drag.y - event.clientY;
        const size = horizontal ? element.offsetWidth : element.offsetHeight;
        setPeel(drag.progress + distance / size * 140);
    });
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) element.addEventListener(name, () => { drag = null; });
    element.addEventListener("click", event => { if (event.detail === 0 && pending?.element === element) revealPending(); });
}
function showRule(event) {
    const item = document.createElement("li"); item.textContent = event.text; reasons.append(item);
    byId("baccaratRuleIntro").hidden = true;
    document.querySelectorAll("[data-baccarat-rule]").forEach(element => element.classList.toggle("baccarat-current-rule", element.dataset.baccaratRule === event.id));
    announce(event.text);
}
function askDecision(event) {
    let expected, heading, prompt;
    if (event.id === "natural") {
        expected = false; heading = "A natural is on the table.";
        prompt = `Player ${handTotal(visibleHands.player)}, Banker ${handTotal(visibleHands.banker)}. Should either hand draw, or should both stand?`;
    } else if (event.id === "player") {
        const total = handTotal(visibleHands.player);
        expected = total <= 5; heading = `Player has ${total}.`;
        prompt = "There is no natural. Is Player required to draw a third card or stand?";
    } else {
        const total = handTotal(visibleHands.banker);
        const third = visibleHands.player[2];
        expected = bankerDraws(total, third ? cardValue(third) : null);
        heading = `Banker has ${total}.`;
        prompt = third ? `Player’s third card is ${cardName(third)} (value ${cardValue(third)}). Does Banker draw or stand? Use the third card’s value, not Player’s final total.` : "Player stood. Does Banker draw a third card or stand?";
    }
    decision = { event, expected, answered: false };
    byId("baccaratCoachHeading").textContent = heading;
    byId("baccaratQuestion").textContent = prompt;
    feedback.textContent = ""; delete feedback.dataset.correct;
    decisionButtons.hidden = false; continueButton.hidden = true;
    drawButton.disabled = standButton.disabled = false;
    coach.classList.add("is-question");
    announce(`${heading} ${prompt}`);
    if (isVisible()) {
        drawButton.focus({ preventScroll: true });
        if (matchMedia("(max-width: 820px)").matches) coach.scrollIntoView({ block: "nearest" });
    }
}
function answerDecision(answer) {
    if (!decision || decision.answered) return;
    decision.answered = true;
    const right = answer === decision.expected;
    attempts++; if (right) { correct++; streak++; } else streak = 0;
    updateMetrics();
    feedback.dataset.correct = String(right);
    feedback.textContent = `${right ? "Correct." : "Not quite — here’s the rule."} ${decision.event.text}`;
    drawButton.disabled = standButton.disabled = true;
    continueButton.hidden = false;
    showRule(decision.event);
    if (isVisible()) continueButton.focus({ preventScroll: true });
}
function finish(event) {
    const settlement = settleBet(round.choice, event.winner, round.stake);
    bankroll += settlement.returned; updateBankroll();
    handsPlayed++; updateMetrics();
    history.push(event); if (history.length > 36) history.shift();
    byId("baccaratRoad").replaceChildren(...history.map((result, index) => {
        const item = document.createElement("li"); item.dataset.winner = result.winner;
        item.textContent = result.winner === "tie" ? "T" : title(result.winner)[0];
        item.setAttribute("aria-label", `Hand ${handsPlayed - history.length + index + 1}: ${result.winner === "tie" ? "Tie" : title(result.winner)}, Player ${result.player}, Banker ${result.banker}`);
        item.title = item.getAttribute("aria-label"); return item;
    }));
    byId("baccaratHistoryEmpty").hidden = true;
    byId("baccaratHistoryCount").textContent = `${handsPlayed} dealt`;
    const outcome = event.winner === "tie" ? "Tie" : `${title(event.winner)} wins`;
    const betName = round.choice === "tie" ? "Tie" : title(round.choice);
    const payout = settlement.outcome === "push" ? `Your ${betName} bet pushes; ${money(round.stake)} returned.`
        : settlement.outcome === "win" ? `Your ${betName} bet wins ${money(settlement.net)}${round.choice === "banker" ? " after 5% commission" : ""}; ${money(settlement.returned)} returned including your stake.`
            : `Your ${betName} bet loses ${money(round.stake)}.`;
    status.className = `status round-result result-${settlement.outcome}`;
    announce(`${outcome}: Player ${event.player}, Banker ${event.banker}. ${payout}`);
    const returnFocus = focusNextCard || squeezeControls.contains(document.activeElement) || coach.contains(document.activeElement);
    focusNextCard = false; squeezeControls.hidden = true; decisionButtons.hidden = true; continueButton.hidden = true;
    coach.classList.remove("is-question");
    byId("baccaratCoachHeading").textContent = "Another hand, another lesson.";
    byId("baccaratQuestion").textContent = "Pick a practice focus to repeat a tricky Banker rule, or keep dealing random hands.";
    round = null; lockControls(false);
    if (returnFocus && isVisible()) dealButton.focus({ preventScroll: true });
}
function nextEvent() {
    if (!round || pending || decision) return;
    const event = round.events.shift();
    if (!event) return;
    if (event.type === "card") return showCard(event);
    if (event.type === "result") return finish(event);
    const natural = handTotal(visibleHands.player) >= 8 || handTotal(visibleHands.banker) >= 8;
    if (round.training && (event.id !== "natural" || natural)) return askDecision(event);
    showRule(event); scheduleNext(round.squeeze ? 350 : 650);
}
form.addEventListener("submit", event => {
    event.preventDefault(); if (round) return;
    const bet = Number(amount.value);
    if (!Number.isSafeInteger(bet) || bet < 1 || bet * 100 > bankroll) {
        announce("Enter a whole-dollar bet between $1 and your available practice bankroll, or reset the bankroll."); return;
    }
    let events;
    if (scenario.value === "random") {
        if (shoe.length < 6) shoe = createShoe();
        events = dealRound(() => shoe.pop());
        byId("baccaratShoeCount").textContent = `${shoe.length} / 416 cards left`;
    } else {
        const example = createPracticeCards(scenario.value);
        events = dealRound(() => example.shift());
        byId("baccaratShoeCount").textContent = "Focused drill · independent hands";
    }
    round = { stake: bet * 100, choice: form.elements.baccaratBet.value, squeeze: squeeze.checked, training: mode.value === "training", events };
    bankroll -= round.stake; updateBankroll(); lockControls(true);
    status.className = "status"; reasons.replaceChildren(); byId("baccaratRuleIntro").hidden = false;
    feedback.textContent = ""; coach.classList.remove("is-question");
    byId("baccaratCoachHeading").textContent = round.training ? "Read the opening cards." : "Watch the rules unfold.";
    byId("baccaratQuestion").textContent = round.training ? "Reveal both opening hands. Then predict what the drawing rule requires." : "This table applies every draw rule automatically. Switch to learning mode next hand to test yourself.";
    visibleHands = { player: [], banker: [] };
    for (const side of ["player", "banker"]) { byId(`baccarat${title(side)}Cards`).replaceChildren(); byId(`baccarat${title(side)}Total`).textContent = "Total: —"; }
    document.querySelectorAll(".baccarat-current-rule").forEach(element => element.classList.remove("baccarat-current-rule"));
    nextEvent();
});
peel.addEventListener("input", () => setPeel(peel.value));
revealButton.addEventListener("click", revealPending);
revealAllButton.addEventListener("click", () => { if (!round) return; round.squeeze = false; squeezeControls.hidden = true; revealPending(); });
drawButton.addEventListener("click", () => answerDecision(true));
standButton.addEventListener("click", () => answerDecision(false));
continueButton.addEventListener("click", () => {
    if (!decision?.answered) return;
    decision = null; decisionButtons.hidden = true; continueButton.hidden = true; coach.classList.remove("is-question");
    nextEvent();
});
for (const button of document.querySelectorAll("[data-baccarat-chip]")) button.addEventListener("click", () => {
    if (!round) amount.value = String(Math.min(Number(button.dataset.baccaratChip), Math.floor(bankroll / 100)));
});
resetButton.addEventListener("click", () => {
    if (round) return;
    bankroll = 100000; updateBankroll(); status.className = "status";
    announce("Practice bankroll reset to $1,000.00. Place a bet to deal again.");
});
if (["localhost", "127.0.0.1"].includes(location.hostname) || location.protocol === "file:") {
    window.__BACCARAT_TEST__ = { setShoe(cards) {
        if (round) throw new Error("Finish the current hand before replacing the shoe.");
        if (cards.length < 6) throw new Error("Provide at least six cards.");
        shoe = cards.map(card => ({ ...card })).reverse();
    } };
}
