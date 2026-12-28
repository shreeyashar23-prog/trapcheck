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

  async function check({ manual }) {
    const options = TC.findOptions(chosenByUser);
    const text = TC.visibleText();
    const subscription = TC.findSubscription(text);
    const trial = subscription ? null : TC.findTrial(text);
    const seen = JSON.stringify([location.pathname, options.map((o) => o.label), trial && [trial.duration, trial.price], subscription && [subscription.state, subscription.price]]);
    if (!manual && seen === lastSeen) return;
    lastSeen = seen;

    const { item, ignored } = subscription || trial ? await send({ type: "site-status" }) : {};
    const paying = manual || TC.looksLikePayment(trial);
    const view = {
      options: paying ? options : [],
      // On the page of something already saved, only speak up if it changed.
      subscription: subscription && (manual || (!ignored && subscription.state !== "ending" && changed(subscription, item))) ? subscription : null,
      known: trial && item ? item : null,
      trial: trial && !item && paying ? trial : null,
    };
    if (manual && trial && item) view.trial = trial;
    const found = view.options.length + [view.subscription, view.known, view.trial].filter(Boolean).length;
    send({ type: "found", count: found });
    if (!manual && (!found || dismissedOn === location.pathname)) return;

    TC.card.show({
      ...view, manual,
      onTurnOff(option) {
        const off = TC.turnOff(option);
        lastSeen = ""; // look again if the page ticks it back on
        return off;
      },
      onSave: (saved) => send({ type: "save-item", item: { ...saved, url: location.origin + location.pathname, replaces: subscription ? item?.id : null } }),
      onClose() {
        dismissedOn = location.pathname;
        // Account pages are visited often. Asking once is enough.
        if (!manual && view.subscription) send({ type: "ignore-site" });
      },
    });
  }

  function changed(found, item) {
    if (!item) return true;
    const moved = found.endsAt && Math.abs(found.endsAt - item.endsAt) > 36 * 60 * 60 * 1000;
    return Boolean(moved || (found.price && found.price.amount !== item.price));
  }

  async function send(message) {
    try {
      return (await chrome.runtime.sendMessage(message)) ?? {};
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
