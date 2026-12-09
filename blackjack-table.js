(() => {
    const input = document.getElementById("betInput");
    const chips = [...document.querySelectorAll("[data-blackjack-chip]")];
    function refresh() {
        for (const chip of chips) {
            chip.disabled = input.disabled;
            chip.setAttribute("aria-pressed", String(chip.dataset.blackjackChip === input.value));
            chip.setAttribute("aria-label", `Set $${chip.dataset.blackjackChip} blackjack bet`);
        }
    }
    for (const chip of chips) chip.addEventListener("click", () => {
        if (input.disabled) return;
        input.value = chip.dataset.blackjackChip;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        refresh();
    });
    input.addEventListener("input", refresh);
    new MutationObserver(refresh).observe(input, { attributes: true, attributeFilter: ["disabled"] });
    refresh();
    const result = document.getElementById("roundResult");
    new MutationObserver(() => {
        if (!result.hidden && !document.getElementById("gamePage").hidden) result.scrollIntoView({
            block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        });
    }).observe(result, { attributes: true, attributeFilter: ["hidden"] });
})();
