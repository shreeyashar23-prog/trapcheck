// Ties reading the page to showing the card.
(() => {
  const TC = globalThis.TrapCheck;

  const chosenByUser = new WeakSet();
  const OPTION = "input[type=checkbox],input[type=radio],[role=checkbox],[role=switch],[role=radio]";
  // isTrusted separates a real click from the page ticking its own box.
  addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    const [start] = event.composedPath();
    const el = start.closest?.(OPTION) ?? start.closest?.("label")?.control;
    if (el) chosenByUser.add(el);
  }, true);

  let dismissedOn = null;
  let lastSeen = "";

  function check({ manual }) {
    const options = TC.findOptions(chosenByUser);
    const trial = TC.findTrial(TC.visibleText());
    const seen = JSON.stringify([location.pathname, options.map((o) => o.label), trial && [trial.duration, trial.price]]);
    if (!manual && seen === lastSeen) return;
    lastSeen = seen;

    const paying = manual || TC.looksLikePayment(trial);
    send({ type: "found", count: paying ? options.length + (trial ? 1 : 0) : 0 });
    if (!manual && (!paying || dismissedOn === location.pathname || (!options.length && !trial))) return;

    TC.card.show({
      trial, options, manual,
      onTurnOff(option) {
        const off = TC.turnOff(option);
        lastSeen = ""; // look again if the page ticks it back on
        return off;
      },
      onSave: (saved) => send({ type: "save-trial", trial: { ...saved, url: location.origin + location.pathname } }),
      onClose() { dismissedOn = location.pathname; },
    });
  }

  async function send(message) {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch {
      return { error: "TrapCheck was updated. Reload this page and try again." };
    }
  }

  // Checkouts change without a page load, so keep looking, but never more
  // than once every second and a half, and never while the card is in use.
  function watch() {
    let timer = null;
    const later = () => {
      timer ??= setTimeout(() => {
        timer = null;
        if (!document.hidden && !TC.card.isOpen()) check({ manual: false });
      }, 1500);
    };
    new MutationObserver((changes) => {
      const ours = (change) => [...change.addedNodes, ...change.removedNodes].some(TC.card.contains);
      if (!changes.every(ours)) later();
    }).observe(document.documentElement, { childList: true, subtree: true, attributeFilter: ["aria-checked", "checked"] });
    check({ manual: false });
  }

  Object.assign(TC, { check, watch });
})();
