import { POINTS, moveBet, removeBet } from "./craps-engine.js";

// A point can duplicate an OFF Place/Buy bet on the come-out. Offer a choice
// without interrupting the next roll or changing the wager automatically.
export function createPointChoice({ table, layout, getState, isBusy, labelFor, money, change, selectKey, flushTap, announce }) {
    const panel = document.createElement("div");
    panel.id = "crapsPointChoice";
    panel.className = "craps-point-choice";
    panel.setAttribute("popover", "auto");
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-labelledby", "crapsPointChoiceText");
    const text = document.createElement("p");
    text.id = "crapsPointChoiceText";
    const label = document.createElement("label");
    label.htmlFor = "crapsPointMoveTarget";
    label.textContent = "Move to an uncovered number";
    const target = document.createElement("select");
    target.id = "crapsPointMoveTarget";
    const noTargets = document.createElement("p");
    noTargets.className = "craps-point-choice-note";
    noTargets.textContent = "No uncovered number accepts this whole stake. Keep it or take it down.";
    const actions = document.createElement("div");
    actions.className = "craps-point-choice-actions";
    function button(id, caption) {
        const control = document.createElement("button");
        control.type = "button";
        control.id = id;
        control.textContent = caption;
        actions.append(control);
        return control;
    }
    const move = button("crapsPointMove", "Move bet");
    const takeDown = button("crapsPointTakeDown", "Take down");
    const keep = button("crapsPointKeep", "Keep bet");
    panel.append(text, label, target, noTargets, actions);
    table.append(panel);

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "craps-point-choice-trigger";
    trigger.textContent = "Bet options";
    // Associate the native invoker so a touch on it is not treated as an
    // outside click that light-dismisses the popover opened by trigger focus.
    trigger.setAttribute("popovertarget", panel.id);
    trigger.setAttribute("popovertargetaction", "show");
    trigger.setAttribute("aria-controls", panel.id);
    trigger.setAttribute("aria-expanded", "false");
    let review = null, toggling = false;

    const isOpen = () => panel.matches(":popover-open");
    const isVisible = () => !table.closest("[hidden]");
    function hide() {
        if (isOpen()) {
            // Native dismissal can restore trigger focus synchronously. Do not
            // reopen from that focus event while a hide/show is still running.
            toggling = true;
            try { panel.hidePopover(); }
            finally { toggling = false; }
        }
        trigger.setAttribute("aria-expanded", "false");
    }
    function close() {
        hide();
        review = null;
        trigger.remove();
    }
    function sourceFor(state) {
        if (!review || state.point !== review.point || state.rollCount !== review.rollCount) return null;
        return review.keys.find(key => state.bets[key]) || null;
    }
    function position() {
        if (!isOpen() || !trigger.isConnected) return;
        const rect = trigger.parentElement.getBoundingClientRect();
        const viewport = window.visualViewport;
        const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
        const leftEdge = viewport?.offsetLeft || 0, topEdge = viewport?.offsetTop || 0;
        const panelRect = panel.getBoundingClientRect();
        const left = Math.max(leftEdge + 8, Math.min(rect.left + rect.width / 2 - panelRect.width / 2, leftEdge + width - panelRect.width - 8));
        const below = rect.bottom + 8;
        const top = below + panelRect.height <= topEdge + height - 8 ? below : Math.max(topEdge + 8, rect.top - panelRect.height - 8);
        panel.style.left = `${left}px`;
        panel.style.top = `${top}px`;
    }
    function show() {
        if (toggling || !review || isBusy() || !isVisible() || document.querySelector("dialog[open]")) return;
        if (!sourceFor(getState())) return close();
        if (!isOpen()) {
            toggling = true;
            try { panel.showPopover(); }
            finally { toggling = false; }
        }
        review.presented = true;
        trigger.setAttribute("aria-expanded", "true");
        position();
    }
    function update() {
        if (!review) return;
        const state = getState(), source = sourceFor(state);
        if (!isVisible() || !source || (isBusy() && review.presented)) return close();
        if (isBusy()) { hide(); return; }
        const heading = layout.querySelector(`[data-number="${state.point}"] .craps-number-heading`);
        if (!heading) return close();
        if (trigger.parentElement !== heading) heading.append(trigger);
        trigger.setAttribute("aria-label", `Bet options for covered point ${state.point}`);
        const stake = state.bets[source], kind = source.split(":")[0];
        text.textContent = `Point ${state.point} is covered. Move ${money(stake)} ${labelFor(source)} to an uncovered number, or take it down?`;
        const selected = target.value;
        target.replaceChildren();
        for (const number of POINTS) {
            const key = `${kind}:${number}`;
            try { moveBet(state, source, key); }
            catch { continue; }
            const option = document.createElement("option");
            option.value = key;
            option.textContent = `${labelFor(key)} · ${money(stake)}`;
            target.append(option);
        }
        if ([...target.options].some(option => option.value === selected)) target.value = selected;
        const canMove = target.options.length > 0;
        label.hidden = target.hidden = !canMove;
        target.disabled = move.disabled = !canMove;
        noTargets.hidden = canMove;
        if (!review.presented) show();
        else position();
    }
    function showForRoll() {
        close();
        const state = getState();
        if (!state.lastRoll?.comeOut || state.point === null || !isVisible()) return;
        const keys = ["place", "buy"].map(kind => `${kind}:${state.point}`).filter(key => state.bets[key]);
        if (!keys.length) return;
        review = { point: state.point, rollCount: state.rollCount, keys, presented: false };
        update();
    }
    trigger.addEventListener("click", () => { flushTap(); update(); show(); });
    trigger.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") show(); });
    trigger.addEventListener("focus", show);
    panel.addEventListener("beforetoggle", event => {
        if (event.newState === "closed") {
            // Escape and light-dismissal use the browser's hide path as well.
            toggling = true;
            // Browser callbacks can run microtasks before the native operation
            // has finished restoring focus. Release only in the next task.
            setTimeout(() => { toggling = false; }, 0);
        }
    });
    panel.addEventListener("toggle", () => { trigger.setAttribute("aria-expanded", String(isOpen())); position(); });
    keep.addEventListener("click", () => {
        if (isBusy() || !review) return;
        hide();
        announce("Covered point bet kept on the table. Bet options remain available until the next roll.");
    });
    move.addEventListener("click", () => {
        const destination = target.value;
        flushTap();
        const state = getState(), source = sourceFor(state);
        if (isBusy() || !source || !destination) return;
        const message = `Moved ${money(state.bets[source])} from ${labelFor(source)} to ${labelFor(destination)}.`;
        if (change(current => moveBet(current, source, destination), message)) {
            close();
            selectKey(destination);
        }
    });
    takeDown.addEventListener("click", () => {
        flushTap();
        const state = getState(), source = sourceFor(state);
        if (isBusy() || !source) return;
        if (change(current => removeBet(current, source), `Took down ${money(state.bets[source])} from ${labelFor(source)}.`)) close();
    });
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    window.visualViewport?.addEventListener("resize", position);
    window.visualViewport?.addEventListener("scroll", position);
    return { update, showForRoll, close };
}
