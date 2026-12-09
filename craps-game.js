import { POINTS, createGame, placeBet, removeBet, removeAllBets, resolveRoll, totalStake, betRules, recommendedAmount } from "./craps-engine.js";
import { createPointChoice } from "./craps-point-choice.js";

const byId = id => document.getElementById(id);
const table = byId("crapsTable"), layout = table.querySelector(".craps-layout");
const amount = byId("crapsBetAmount"), select = byId("crapsBetSelect"), rollButton = byId("crapsRoll");
const money = cents => (cents / 100).toLocaleString("en-AU", { style: "currency", currency: "AUD" });
const baseKeys = ["pass", "dontPass", "come", "dontCome", "field", "passOdds", "dontPassOdds", ...POINTS.flatMap(n => [`place:${n}`, `buy:${n}`])];
const labels = { pass: "Pass line", dontPass: "Don’t Pass", come: "Come", dontCome: "Don’t Come", field: "Field", passOdds: "Pass odds", dontPassOdds: "Don’t Pass odds" };
function labelFor(key) {
    if (labels[key]) return labels[key];
    const [kind, number] = key.split(":");
    return `${({ place: "Place", buy: "Buy", come: "Come", dontCome: "Don’t Come", comeOdds: "Come odds", dontComeOdds: "Don’t Come odds" })[kind]} ${number}`;
}
function explain(key) {
    if (key.startsWith("buy:")) return "Pays true odds: 2:1 on 4/10, 3:2 on 5/9, 6:5 on 6/8, less 5% of the stake on wins only ($1 minimum, rounded up to whole dollars). The stake stays up after a win. OFF on come-out rolls.";
    if (key.startsWith("place:")) return "Wins at the printed payout when its number rolls before 7 while working. The stake stays up after a win. OFF on come-out rolls.";
    if (key.startsWith("comeOdds:") || key === "passOdds") return "True odds behind an established contract. Pays 2:1 on 4/10, 3:2 on 5/9, 6:5 on 6/8, with 3×/4×/5× limits. Come odds are OFF on come-out rolls.";
    if (key.startsWith("dontComeOdds:") || key === "dontPassOdds") return "Lay true odds behind a Don’t contract: 1:2 on 4/10, 2:3 on 5/9, 5:6 on 6/8. Maximum stake is 6× the flat. Don’t Come odds keep working on come-out rolls.";
    if (key.startsWith("come:")) return "This travelled Come contract wins if its own number rolls before 7. It keeps working even when the table puck is OFF and cannot be taken down.";
    if (key.startsWith("dontCome:")) return "This travelled Don’t Come contract wins on 7 before its own number. It keeps working on come-out rolls. Taking it down also returns its attached odds.";
    return ({ pass: "On the come-out, 7/11 wins and 2/3/12 loses. Any other total sets the point; then make that point before 7. The established flat contract stays up until decided.", dontPass: "On the come-out, 2/3 wins, 7/11 loses and 12 pushes. With a point established, win on 7 before the point. New flat bets are frozen after the point on this table.", come: "Available once a table point is ON. Your next roll wins on 7/11, loses on 2/3/12, or travels to its own number. It then wins on that number before 7, independently of the table point.", dontCome: "Available once a table point is ON. Your next roll wins on 2/3, loses on 7/11, pushes on 12, or travels to its own number. Then win on 7 before that number.", field: "One roll only: 3, 4, 9, 10 or 11 pays 1:1. This table pays double on both 2 and 12. A 5, 6, 7 or 8 loses." })[key];
}
function humanMessage(text) {
    return text.replace(/^(dontComeOdds:\d+|comeOdds:\d+|dontCome:\d+|come:\d+|place:\d+|buy:\d+|dontPassOdds|passOdds|dontPass|dontCome|pass|come|field)(?=:|\s)/, key => labelFor(key));
}

let game = createGame(), selected = "pass", busy = false, undo = [], queuedRolls = [];
let autoUnit = true;
const numberModes = Object.fromEntries(POINTS.map(n => [n, [4, 10].includes(n) ? "buy" : "place"]));
let rollHistory = [], pendingTap = null, drag = null, outcomeTimer = null;
const suppressChipClick = new WeakSet();
const isVisible = () => !document.querySelector('[data-placeholder-content="craps"]').hidden;
const announce = text => { byId("crapsStatus").textContent = text; };
const pointChoice = createPointChoice({ table, layout, getState: () => game, isBusy: () => busy, labelFor, money, change, selectKey, flushTap, announce });
function phase(state, text) { byId("crapsPhase").dataset.phase = state; byId("crapsPhase").textContent = text; }
function chipCents() {
    const value = Number(amount.value);
    if (!Number.isSafeInteger(value) || value < 1 || !Number.isSafeInteger(value * 100)) throw new Error("Choose a positive whole-dollar chip amount.");
    return value * 100;
}
function selectKey(key, useDefault = autoUnit) {
    selected = key;
    if (/^(place|buy):/.test(key)) { const [kind, number] = key.split(":"); numberModes[number] = kind; }
    if (useDefault) amount.value = String(recommendedAmount(game, key) / 100);
    render(false);
}
function adjustedAmount(key, requested = chipCents()) { return recommendedAmount(game, key, requested); }
function useAutoUnit() { autoUnit = true; selectKey(selected, true); }
byId("crapsAuto").addEventListener("click", useAutoUnit);
byId("crapsDetailsOpen").addEventListener("click", () => { flushTap(); cancelDrag(true); pointChoice.close(); byId("crapsDetails").showModal(); });
byId("crapsDetailsClose").addEventListener("click", () => byId("crapsDetails").close());
for (const button of layout.querySelectorAll("[data-craps-mode]")) button.addEventListener("click", () => {
    if (busy) return;
    flushTap();
    const number = button.dataset.crapsMode, kind = numberModes[number] === "buy" ? "place" : "buy";
    numberModes[number] = kind; selectKey(`${kind}:${number}`);
    announce(`${labelFor(selected)} selected. Existing bets keep their original type and amount.`);
});
function contracts() {
    for (const number of POINTS) {
        const container = layout.querySelector(`[data-craps-contracts="${number}"]`), keys = [];
        for (const side of ["come", "dontCome"]) if (game.bets[`${side}:${number}`]) keys.push(`${side}:${number}`, `${side}Odds:${number}`);
        for (const child of [...container.children]) if (!keys.includes(child.dataset.crapsBet)) child.remove();
        for (const key of keys) {
            let button = [...container.children].find(child => child.dataset.crapsBet === key);
            if (!button) { button = document.createElement("button"); button.type = "button"; button.className = "craps-spot craps-contract"; button.dataset.crapsBet = key; button.setAttribute("aria-describedby", "crapsBetHelp"); container.append(button); }
            button.textContent = labelFor(key);
        }
    }
    for (const number of POINTS) {
        const heading = layout.querySelector(`[data-number="${number}"] .craps-number-heading`);
        const active = ["come", "dontCome"].filter(kind => game.bets[`${kind}:${number}`]);
        if (active.length) { heading.dataset.contracts = active.map(kind => kind === "come" ? "C" : "DC").join("/"); heading.title = active.map(kind => `${labelFor(`${kind}:${number}`)}: ${money(game.bets[`${kind}:${number}`])}`).join("; "); }
        else { delete heading.dataset.contracts; heading.removeAttribute("title"); }
    }
    const keys = [...baseKeys, ...Object.keys(game.bets).filter(key => /^(come|dontCome|comeOdds|dontComeOdds):/.test(key))];
    for (const number of POINTS) for (const side of ["come", "dontCome"]) if (game.bets[`${side}:${number}`] && !keys.includes(`${side}Odds:${number}`)) keys.push(`${side}Odds:${number}`);
    for (const option of [...select.options]) if (!keys.includes(option.value)) option.remove();
    for (const key of keys) if (![...select.options].some(option => option.value === key)) { const option = document.createElement("option"); option.value = key; option.textContent = labelFor(key); select.append(option); }
    if (!keys.includes(selected)) selected = "pass";
}
function render(reconcile = true) {
    if (reconcile) contracts();
    if (autoUnit) amount.value = String(recommendedAmount(game, selected) / 100);
    const stake = totalStake(game), rule = betRules(game, selected);
    byId("crapsBankroll").textContent = money(game.bankroll + stake);
    byId("crapsAvailable").textContent = money(game.bankroll);
    byId("crapsTotalBet").textContent = money(stake);
    byId("crapsShooter").textContent = String(game.shooterNumber); byId("crapsRolls").textContent = String(game.rollCount);
    const puck = byId("crapsPuck"), puckTarget = game.point === null ? byId("crapsPuckDock") : layout.querySelector(`[data-number="${game.point}"] .craps-number-heading`);
    if (puck.parentElement !== puckTarget) puckTarget.append(puck);
    puck.textContent = game.point === null ? "OFF" : "ON"; puck.dataset.on = String(game.point !== null);
    for (const number of POINTS) layout.querySelector(`[data-number="${number}"]`).dataset.point = String(game.point === number);
    byId("crapsBaseBet").textContent = money(game.baseBet);
    byId("crapsAuto").setAttribute("aria-pressed", String(autoUnit));
    try { byId("crapsRecommendation").textContent = `${labelFor(selected)} · add ${money(adjustedAmount(selected))}`; }
    catch { byId("crapsRecommendation").textContent = "Choose a positive whole-dollar amount."; }
    for (const number of POINTS) {
        const mode = numberModes[number], toggle = layout.querySelector(`[data-craps-mode="${number}"]`);
        toggle.textContent = `${mode === "buy" ? "Buy" : "Place"} ⇄`;
        toggle.setAttribute("aria-label", `Switch ${number} to ${mode === "buy" ? "Place" : "Buy"}`);
        toggle.disabled = busy;
        for (const kind of ["place", "buy"]) {
            const button = layout.querySelector(`[data-craps-bet="${kind}:${number}"]`);
            button.hidden = kind !== mode;
            const ratio = kind === "buy" ? ([4, 10].includes(number) ? "2:1" : [5, 9].includes(number) ? "3:2" : "6:5") : ([4, 10].includes(number) ? "9:5" : [5, 9].includes(number) ? "7:5" : "7:6");
            button.querySelector("small").textContent = `${ratio}${kind === "buy" ? " − vig" : ""}`;
        }
    }
    select.value = selected;
    for (const button of layout.querySelectorAll("[data-craps-bet]")) {
        button.querySelector(".craps-held-chip")?.remove();
        delete button.dataset.heldBet; delete button.dataset.dualPlaced;
        const key = button.dataset.crapsBet, current = game.bets[key] || 0, rules = betRules(game, key);
        button.dataset.stake = String(current / 100); button.dataset.placed = String(current > 0); button.dataset.working = String(rules.working);
        button.dataset.unavailable = String(!rules.allowed); button.setAttribute("aria-pressed", String(key === selected));
        const payoutHint = key === "field" ? " 2 and 12 pay double." : "";
        const removalHint = !current ? "" : rules.removable
            ? " Drag its chip off the betting layout or use Take down to return this bet."
            : " Established contract: this bet stays until decided.";
        button.setAttribute("aria-label", `${labelFor(key)}: ${money(current)} on the table${current && !rules.working ? ", OFF this come-out" : ""}.${payoutHint} Select to add chips.${removalHint}`);
        button.disabled = busy;
        let chip = button.querySelector(".craps-placed-chip");
        if (current) {
            if (!chip) { chip = document.createElement("span"); chip.className = "craps-placed-chip"; chip.setAttribute("aria-hidden", "true"); chip.draggable = false; button.append(chip); }
            chip.textContent = String(current / 100); chip.dataset.removable = String(rules.removable); chip.dataset.working = String(rules.working); chip.dataset.betKey = key;
            chip.title = rules.removable ? "Drag off the betting layout to take down this bet" : "Established contract: this bet stays until decided";
        } else chip?.remove();
    }
    // A mode switch changes the next wager, not stakes already on that number.
    // Keep the other mode's chip visible and draggable without adding a second row.
    for (const number of POINTS) {
        const mode = numberModes[number], other = mode === "buy" ? "place" : "buy", otherKey = `${other}:${number}`;
        if (!game.bets[otherKey]) continue;
        const button = layout.querySelector(`[data-craps-bet="${mode}:${number}"]`), chip = document.createElement("span");
        chip.className = "craps-placed-chip craps-held-chip"; chip.setAttribute("aria-hidden", "true"); chip.draggable = false;
        chip.dataset.betKey = otherKey; chip.dataset.removable = "true"; chip.dataset.working = String(betRules(game, otherKey).working);
        chip.textContent = `${other === "buy" ? "B" : "P"}${game.bets[otherKey] / 100}`;
        chip.title = `${labelFor(otherKey)}: ${money(game.bets[otherKey])}. Drag off the betting layout to take down, or tap to select its mode.`;
        button.dataset.heldBet = otherKey; button.dataset.dualPlaced = String(Boolean(game.bets[`${mode}:${number}`]));
        button.setAttribute("aria-label", `${button.getAttribute("aria-label")} Also holds ${labelFor(otherKey)}: ${money(game.bets[otherKey])}${betRules(game, otherKey).working ? "" : ", OFF this come-out"}. Select that wager in the betting spot control to take it down.`);
        button.append(chip);
    }
    for (const control of [select, amount, byId("crapsPace"), byId("crapsReset"), byId("crapsAuto"), ...table.querySelectorAll("[data-craps-chip]")]) control.disabled = busy;
    for (const chip of table.querySelectorAll("[data-craps-chip]")) chip.setAttribute("aria-pressed", String(chip.dataset.crapsChip === amount.value));
    byId("crapsAdd").disabled = busy || !rule.allowed;
    const removableBets = Object.keys(game.bets).some(key => betRules(game, key).removable);
    byId("crapsRemove").disabled = busy || !removableBets;
    byId("crapsRemoveSelected").disabled = busy || !rule.removable;
    byId("crapsRemoveSelected").textContent = `Take down ${labelFor(selected)}`;
    byId("crapsRemoveAll").disabled = busy || !removableBets;
    if (busy || !removableBets) closeTakeDown();
    byId("crapsUseUnit").disabled = busy || !rule.allowed;
    byId("crapsUseUnit").textContent = `Use ${money(recommendedAmount(game, selected))} recommended unit`;
    byId("crapsUndo").disabled = busy || undo.length === 0;
    byId("crapsClear").disabled = busy || !removableBets;
    rollButton.disabled = busy; rollButton.textContent = busy ? "Dice are out…" : stake ? "Roll dice" : "Roll dice · watch";
    byId("crapsRollAgain").disabled = busy; byId("crapsRollAgain").textContent = busy ? "Dice are out…" : game.rollCount ? "Roll again" : "Roll dice";
    amount.step = String(rule.increment / 100); amount.min = String(rule.min / 100);
    byId("crapsBetHelp").textContent = `${labelFor(selected)}: ${explain(selected)} ${rule.allowed ? `Add in ${money(rule.increment)} units; up to ${money(rule.max)} more now.` : rule.reason}${rule.removable ? " This stake can be taken down between rolls." : ""}`;
    byId("crapsNotesTitle").textContent = labelFor(selected); byId("crapsNotes").textContent = explain(selected);
    const betsList = byId("crapsBets"); betsList.replaceChildren();
    for (const [key, value] of Object.entries(game.bets)) { const item = document.createElement("li"); item.textContent = `${labelFor(key)} · ${money(value)}${betRules(game, key).working ? "" : " · OFF"}`; betsList.append(item); }
    if (!betsList.children.length) { const item = document.createElement("li"); item.textContent = "No bets placed yet."; betsList.append(item); }
    if (!busy) phase("betting", game.point === null ? "Puck OFF · come-out · bets open" : `Point ${game.point} ON · bets open`);
    pointChoice.update();
}
function change(edit, success) {
    if (busy) return false;
    try { const next = edit(game); if (next !== game) { undo.push(game); game = next; } render(); announce(success || humanMessage(game.messages[0])); return true; }
    catch (error) { announce(error.message); return false; }
}
function add(key, value) {
    const changed = change(state => placeBet(state, key, value), `Added ${money(value)} to ${labelFor(key)}.`);
    if (changed && autoUnit) selectKey(selected, true);
    return changed;
}
function double(key) {
    if (busy) return;
    if (!game.bets[key]) return announce("Place a wager on this spot before doubling it.");
    add(key, game.bets[key]);
}
function cancelTap() { if (pendingTap) clearTimeout(pendingTap.timer); pendingTap = null; }
function flushTap() { const tap = pendingTap; cancelTap(); if (tap) add(tap.key, tap.value); }
select.addEventListener("change", () => { const key = select.value; flushTap(); selectKey(key); });
amount.addEventListener("input", () => { autoUnit = false; render(false); });
byId("crapsUseUnit").addEventListener("click", () => { if (!busy) useAutoUnit(); });
byId("crapsAdd").addEventListener("click", () => { flushTap(); if (!busy) { try { add(selected, adjustedAmount(selected)); } catch (error) { announce(error.message); } } });
const takeDownMenu = byId("crapsTakeDownMenu");
function closeTakeDown() { if (takeDownMenu.matches(":popover-open")) takeDownMenu.hidePopover(); }
function takeDownAll() {
    flushTap(); closeTakeDown();
    change(removeAllBets, "Removable bets returned. Established Pass/Come contracts stay until decided.");
}
byId("crapsRemove").addEventListener("click", flushTap);
takeDownMenu.addEventListener("toggle", event => {
    byId("crapsRemove").setAttribute("aria-expanded", String(event.newState === "open"));
    if (event.newState !== "open") return;
    const bounds = byId("crapsRemove").getBoundingClientRect();
    takeDownMenu.style.left = `${Math.max(8, Math.min(innerWidth - takeDownMenu.offsetWidth - 8, bounds.right - takeDownMenu.offsetWidth))}px`;
    takeDownMenu.style.top = `${Math.max(8, bounds.top - takeDownMenu.offsetHeight - 6)}px`;
});
byId("crapsRemoveSelected").addEventListener("click", () => { flushTap(); closeTakeDown(); change(state => removeBet(state, selected)); });
byId("crapsRemoveAll").addEventListener("click", takeDownAll);
byId("crapsUndo").addEventListener("click", () => { flushTap(); if (!busy && undo.length) { game = undo.pop(); render(); announce("Last chip change undone."); } });
byId("crapsClear").addEventListener("click", takeDownAll);
let lastTouch = null, lastPointer = "mouse", skipClick = false;
layout.addEventListener("click", event => {
    const button = event.target.closest("[data-craps-bet]"); if (!button || busy) return;
    if (suppressChipClick.has(button) && event.detail !== 0) { suppressChipClick.delete(button); return; }
    if (skipClick) { skipClick = false; return; }
    if (event.detail > 1) return;
    try {
        const value = autoUnit ? recommendedAmount(game, button.dataset.crapsBet) : chipCents();
        flushTap(); selectKey(button.dataset.crapsBet);
        pendingTap = { key: selected, value: adjustedAmount(selected, value), timer: setTimeout(flushTap, 500) };
    } catch (error) { announce(error.message); }
});
layout.addEventListener("pointerup", event => {
    if (drag?.type === "placed" && (drag.ghost || drag.key !== drag.button.dataset.crapsBet)) { lastTouch = null; return; }
    lastPointer = event.pointerType;
    const button = event.target.closest("[data-craps-bet]");
    if (event.pointerType !== "touch" || !button || busy) { lastTouch = null; return; }
    const key = button.dataset.crapsBet, now = performance.now();
    if (lastTouch?.key === key && now - lastTouch.time < 400) { cancelTap(); double(key); lastTouch = null; skipClick = true; }
    else lastTouch = { key, time: now };
});
layout.addEventListener("dblclick", event => {
    const button = event.target.closest("[data-craps-bet]");
    if (button && !busy && lastPointer !== "touch") { event.preventDefault(); cancelTap(); double(button.dataset.crapsBet); }
});

function cancelDrag(cancelled = false) {
    const previous = drag; drag = null;
    if (cancelled && previous?.ghost) suppressChipClick.add(previous.button);
    previous?.ghost?.remove(); layout.querySelectorAll(".craps-drop-target").forEach(button => button.classList.remove("craps-drop-target"));
    if (previous?.button.hasPointerCapture(previous.id)) previous.button.releasePointerCapture(previous.id);
}
function dropAt(x, y) {
    const button = document.elementFromPoint(x, y)?.closest("[data-craps-bet]");
    return !busy && isVisible() && button && layout.contains(button) ? button : null;
}
function outsideBettingLayout(x, y) {
    const bounds = layout.getBoundingClientRect();
    return x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom;
}
layout.addEventListener("pointerdown", event => {
    const button = event.target.closest("[data-craps-bet]");
    if (button) suppressChipClick.delete(button);
    if (!event.target.closest(".craps-placed-chip") || !button || busy || event.button !== 0 || event.isPrimary === false) return;
    cancelDrag(true);
    const key = event.target.closest(".craps-placed-chip").dataset.betKey || button.dataset.crapsBet;
    drag = { type: "placed", key, button, id: event.pointerId, x: event.clientX, y: event.clientY, value: game.bets[key], ghost: null };
    button.setPointerCapture(event.pointerId);
});
layout.addEventListener("pointermove", event => {
    if (drag?.type !== "placed" || drag.id !== event.pointerId) return;
    if (!drag.ghost && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) return;
    if (!drag.ghost) {
        if (pendingTap?.key === drag.key) cancelTap(); else flushTap();
        lastTouch = null;
        drag.ghost = document.createElement("span"); drag.ghost.className = "craps-drag-chip craps-drag-placed";
        drag.ghost.setAttribute("aria-hidden", "true"); document.body.append(drag.ghost);
    }
    drag.ghost.style.left = `${Math.max(0, Math.min(innerWidth - 48, event.clientX - 24))}px`;
    drag.ghost.style.top = `${Math.max(0, Math.min(innerHeight - 48, event.clientY - 24))}px`;
    const removable = betRules(game, drag.key).removable, outside = outsideBettingLayout(event.clientX, event.clientY);
    drag.ghost.dataset.remove = String(removable && outside); drag.ghost.dataset.locked = String(!removable);
    drag.ghost.textContent = removable && outside ? "Return" : money(drag.value);
    announce(!removable ? `${labelFor(drag.key)} is an established contract and stays until decided.` : outside ? `Release to return ${money(drag.value)} from ${labelFor(drag.key)}.` : "Drag off the betting layout to take this bet down, or release here to keep it.");
});
layout.addEventListener("pointerup", event => {
    if (drag?.type !== "placed" || drag.id !== event.pointerId) return;
    const previous = drag;
    if (previous.ghost) {
        suppressChipClick.add(previous.button); event.preventDefault();
        const remove = outsideBettingLayout(event.clientX, event.clientY) && betRules(game, previous.key).removable;
        cancelDrag();
        if (remove) change(state => removeBet(state, previous.key), `Took down ${labelFor(previous.key)} and returned its stake${previous.key === "dontPass" || previous.key.startsWith("dontCome:") ? " and any attached odds" : ""}.`);
        else if (!betRules(game, previous.key).removable) announce(`${labelFor(previous.key)} is an established contract and stays until decided.`);
        else announce("Bet kept on the table.");
    } else {
        const selectHeld = previous.key !== previous.button.dataset.crapsBet;
        cancelDrag();
        if (selectHeld) { suppressChipClick.add(previous.button); event.preventDefault(); cancelTap(); selectKey(previous.key); announce(`${labelFor(previous.key)} selected. Existing chips kept on the table.`); }
    }
});
for (const name of ["pointercancel", "lostpointercapture"]) layout.addEventListener(name, event => { if (drag?.type === "placed" && drag.id === event.pointerId) cancelDrag(true); });
for (const button of table.querySelectorAll("[data-craps-chip]")) {
    button.draggable = false;
    button.addEventListener("click", event => {
        if (suppressChipClick.has(button) && event.detail !== 0) { suppressChipClick.delete(button); return; }
        if (!busy) { flushTap(); autoUnit = false; amount.value = button.dataset.crapsChip; render(false); }
    });
    button.addEventListener("pointerdown", event => {
        if (busy || event.button !== 0 || event.isPrimary === false) return;
        flushTap(); cancelDrag(true); suppressChipClick.delete(button); lastTouch = null;
        drag = { button, id: event.pointerId, x: event.clientX, y: event.clientY, value: Number(button.dataset.crapsChip) * 100, ghost: null };
        button.setPointerCapture(event.pointerId);
    });
    button.addEventListener("pointermove", event => {
        if (!drag || drag.button !== button || drag.id !== event.pointerId) return;
        if (!drag.ghost && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) return;
        if (!drag.ghost) { drag.ghost = document.createElement("span"); drag.ghost.className = "craps-drag-chip"; drag.ghost.textContent = button.textContent; drag.ghost.setAttribute("aria-hidden", "true"); drag.ghost.style.backgroundColor = getComputedStyle(button).backgroundColor; document.body.append(drag.ghost); }
        drag.ghost.style.left = `${Math.max(0, Math.min(innerWidth - 48, event.clientX - 24))}px`; drag.ghost.style.top = `${Math.max(0, Math.min(innerHeight - 48, event.clientY - 24))}px`;
        const target = dropAt(event.clientX, event.clientY);
        drag.ghost.textContent = target ? money(adjustedAmount(target.dataset.crapsBet, drag.value)) : money(drag.value);
        if (target) announce(`Release to add ${money(adjustedAmount(target.dataset.crapsBet, drag.value))} to ${labelFor(target.dataset.crapsBet)}.`);
        for (const spot of layout.querySelectorAll("[data-craps-bet]")) spot.classList.toggle("craps-drop-target", spot === target);
    });
    button.addEventListener("pointerup", event => {
        if (!drag || drag.button !== button || drag.id !== event.pointerId) return;
        if (drag.ghost) { suppressChipClick.add(button); const target = dropAt(event.clientX, event.clientY); if (target) { const value = adjustedAmount(target.dataset.crapsBet, drag.value); selectKey(target.dataset.crapsBet); add(selected, value); } }
        cancelDrag();
    });
    for (const name of ["pointercancel", "lostpointercapture"]) button.addEventListener(name, event => { if (drag?.button === button && drag.id === event.pointerId) cancelDrag(true); });
}
document.addEventListener("keydown", event => { if (event.key === "Escape") cancelDrag(true); });

const pipPositions = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const rotations = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
for (const id of ["crapsDie1", "crapsDie2"]) {
    const cube = byId(id).querySelector(".craps-cube");
    for (let value = 1; value <= 6; value++) { const face = document.createElement("span"); face.className = `craps-die-face face-${value}`; face.setAttribute("aria-hidden", "true"); for (let position = 0; position < 9; position++) { const pip = document.createElement("i"); pip.className = pipPositions[value].includes(position) ? "pip" : ""; face.append(pip); } cube.append(face); }
}
function diceFace(dice) {
    dice.forEach((value, index) => { const die = byId(`crapsDie${index + 1}`); die.classList.remove("is-rolling"); die.setAttribute("aria-label", `${index ? "Second" : "First"} die: ${value}`); die.style.setProperty("--dice-x", `${rotations[value][0]}deg`); die.style.setProperty("--dice-y", `${rotations[value][1]}deg`); });
    byId("crapsDiceText").textContent = `${dice[0]} + ${dice[1]} = ${dice[0] + dice[1]}`;
}
function renderHistory() {
    byId("crapsHistoryEmpty").hidden = rollHistory.length > 0;
    byId("crapsHistory").replaceChildren(...rollHistory.map(item => {
        const li = document.createElement("li"), dice = document.createElement("span"), total = document.createElement("small");
        const description = `${item.dice.join(" + ")} = ${item.total} · ${item.sevenOut ? "seven-out" : item.comeOut ? "come-out" : "point roll"} · ${item.net > 0 ? "+" : ""}${money(item.net)}`;
        li.dataset.total = String(item.total); li.dataset.sevenOut = String(item.sevenOut); li.setAttribute("aria-label", description); li.title = description;
        dice.className = "craps-history-dice"; dice.setAttribute("aria-hidden", "true");
        for (const value of item.dice) {
            const die = document.createElement("span"); die.className = "craps-mini-die"; die.dataset.value = String(value);
            for (let position = 0; position < 9; position++) { const pip = document.createElement("i"); if (pipPositions[value].includes(position)) pip.className = "pip"; die.append(pip); }
            dice.append(die);
        }
        total.textContent = String(item.total); total.setAttribute("aria-hidden", "true"); li.append(dice, total); return li;
    }));
}
function renderRoll() {
    const roll = game.lastRoll, call = humanMessage(game.messages[0]);
    byId("crapsCall").textContent = call;
    byId("crapsReasons").replaceChildren(...game.messages.map(message => { const item = document.createElement("li"); item.textContent = humanMessage(message); return item; }));
    rollHistory.unshift({ ...roll, pointAfter: game.point }); rollHistory = rollHistory.slice(0, 20);
    renderHistory();
    clearTimeout(outcomeTimer);
    const result = roll.net > 0 ? "win" : roll.net < 0 ? "lose" : "push";
    const decided = game.settlements.length, commission = game.settlements.reduce((total, bet) => total + (bet.commission || 0), 0);
    const tableCall = roll.sevenOut ? "Seven out" : roll.comeOut && game.point !== null ? `Point ${game.point} ON` : !roll.comeOut && game.point === null ? "Point made" : roll.comeOut ? "Come-out" : `Point ${game.point} ON`;
    byId("crapsOutcomeTitle").textContent = result === "win" ? "You won" : result === "lose" ? "You lost" : decided ? "No net change" : "No bets decided";
    byId("crapsOutcomeIcon").textContent = { win: "↑", lose: "↓", push: "=" }[result];
    byId("crapsOutcomeNet").textContent = `${roll.net > 0 ? "+" : ""}${money(roll.net)}`;
    byId("crapsOutcomeDice").textContent = `${roll.dice.join(" + ")} = ${roll.total} · ${tableCall}`;
    byId("crapsOutcomeDetail").textContent = decided
        ? `${decided} bet ${decided === 1 ? "result" : "results"}${commission ? ` · ${money(commission)} commission included` : ""}`
        : totalStake(game) ? "Unresolved wagers stay on the table." : "Watching this roll · no wagers placed.";
    const pointAdvice = roll.comeOut && game.point !== null ? `Roll ${game.point} again before a 7 to win on Pass.` : "";
    byId("crapsOutcomePoint").textContent = pointAdvice; byId("crapsOutcomePoint").hidden = !pointAdvice;
    const popup = byId("crapsOutcome");
    popup.dataset.net = result; popup.hidden = false;
    for (const animation of popup.getAnimations()) animation.currentTime = 0;
    outcomeTimer = setTimeout(() => { popup.hidden = true; }, 5000);
    announce(`${call} ${pointAdvice} ${game.messages.slice(1).map(humanMessage).join(" ")} Net this roll: ${money(roll.net)}.`);
}
rollButton.addEventListener("click", () => {
    if (busy) return;
    flushTap(); cancelDrag(true); clearTimeout(outcomeTimer); byId("crapsOutcome").hidden = true;
    const returnFocus = [rollButton, byId("crapsRollAgain")].includes(document.activeElement) ? document.activeElement : null;
    const dice = queuedRolls.length ? queuedRolls.shift() : [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
    const quick = byId("crapsPace").value === "quick";
    busy = true; render(false); phase("closed", "No more bets"); byId("crapsCall").textContent = "No more bets. The dice are going out.";
    setTimeout(() => {
        phase("rolling", "Dice out · bets locked");
        for (const id of ["crapsDie1", "crapsDie2"]) { byId(id).classList.add("is-rolling"); byId(id).setAttribute("aria-label", "Die rolling"); }
        byId("crapsDiceText").textContent = "Rolling…";
        setTimeout(() => {
            game = resolveRoll(game, dice); undo = []; diceFace(dice); render(); renderRoll(); pointChoice.showForRoll(); phase("settling", "Dice called · settling wagers");
            setTimeout(() => {
                busy = false; render(false);
                if (returnFocus && isVisible() && document.activeElement === document.body) returnFocus.focus({ preventScroll: true });
            }, quick ? 220 : 650);
        }, quick ? 250 : 1000);
    }, quick ? 120 : 350);
});
byId("crapsRollAgain").addEventListener("click", () => { if (!busy) rollButton.click(); });
byId("crapsReset").addEventListener("click", () => {
    if (busy) return;
    pointChoice.close();
    cancelTap(); cancelDrag(true); clearTimeout(outcomeTimer); byId("crapsOutcome").hidden = true;
    game = createGame(); selected = "pass"; autoUnit = true; amount.value = "5"; for (const n of POINTS) numberModes[n] = [4, 10].includes(n) ? "buy" : "place"; undo = []; queuedRolls = []; rollHistory = [];
    renderHistory();
    byId("crapsReasons").replaceChildren(); byId("crapsCall").textContent = "New practice table. The puck is OFF.";
    diceFace([1, 1]); byId("crapsDiceText").textContent = "Your dice are ready"; render(); announce("Practice table reset to $1,000.00. Place bets or watch a roll.");
});
// Fit the actual available viewport; respond to browser chrome, orientation and navigation.
const editor = table.querySelector(".craps-bet-editor"), editorMarker = document.createComment("bet editor");
editor.before(editorMarker);
const siteChrome = document.querySelector(".site-chrome"), accountBar = document.querySelector(".account-bar");
// Close the native dialog before the existing account overlay opens, keeping focus usable.
accountBar.addEventListener("click", event => {
    if (event.target.closest("#openAuthBtn")) byId("crapsDetails").close();
}, { capture: true });
const page = document.querySelector('[data-placeholder-content="craps"]');
function fitViewport() {
    document.body.classList.toggle("craps-active-view", isVisible());
    const viewport = window.visualViewport;
    const height = viewport?.height || innerHeight, width = viewport?.width || innerWidth;
    const compact = width >= 600 && height <= 500;
    const editorHome = compact ? byId("crapsCompactEditor") : editorMarker.parentElement;
    if (editor.parentElement !== editorHome) { if (compact) editorHome.append(editor); else editorMarker.after(editor); }
    const menuInPanel = isVisible() && (width <= 700 || height <= 620);
    const menuHome = menuInPanel ? byId("crapsSiteMenu") : siteChrome;
    if (accountBar.parentElement !== menuHome) menuHome.append(accountBar);
    byId("crapsSiteMenu").hidden = !menuInPanel;
    if (!isVisible()) { cancelTap(); cancelDrag(true); pointChoice.close(); closeTakeDown(); byId("crapsDetails").close(); return; }
    const top = document.querySelector(".site-chrome").getBoundingClientRect().height;
    // Reserve the visible dice-history strip before deciding the lanes fit.
    page.classList.toggle("craps-compact-lanes", height - top < (width > 700 ? 750 : 780));
    page.style.setProperty("--craps-height", `${Math.max(0, height - top)}px`);
}
new ResizeObserver(fitViewport).observe(document.querySelector(".site-chrome"));
new MutationObserver(fitViewport).observe(page, { attributes: true, attributeFilter: ["hidden"] });
window.addEventListener("resize", fitViewport);
window.visualViewport?.addEventListener("resize", fitViewport);
fitViewport();
render();
if (["localhost", "127.0.0.1"].includes(location.hostname) || location.protocol === "file:") window.__CRAPS_TEST__ = {
    setRolls(rolls) {
        if (busy || !Array.isArray(rolls) || rolls.some(dice => !Array.isArray(dice) || dice.length !== 2 || dice.some(value => !Number.isInteger(value) || value < 1 || value > 6))) throw new Error("Provide valid two-die rolls between throws.");
        queuedRolls = rolls.map(dice => [...dice]);
    },
    getState() { return structuredClone(game); },
};
