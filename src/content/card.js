// The receipt-style card. It lives in a shadow root so the site's styles
// can't reach it and its styles can't reach the site.
(() => {
  const TC = (globalThis.TrapCheck ??= {});

  const CSS_TEXT = `
    :host { all: initial; position: fixed; z-index: 2147483647; top: 16px; right: 16px; }
    * { box-sizing: border-box; margin: 0; }
    .card { width: 330px; max-width: calc(100vw - 32px); max-height: calc(100vh - 32px); overflow: auto;
      background: #fffdf6; color: #1d1b16; font: 14px/1.45 system-ui, sans-serif; padding: 16px 18px 20px;
      filter: none; box-shadow: 0 1px 0 #0002, 0 14px 40px #0004; border-top: 6px solid #ffe14d; }
    header { display: flex; justify-content: space-between; align-items: center; }
    h2 { font: 700 13px/1 ui-monospace, Menlo, Consolas, monospace; letter-spacing: .02em; }
    h3 { font-size: 17px; line-height: 1.3; font-weight: 700; text-wrap: balance; }
    section { border-top: 1px dashed #1d1b1666; margin-top: 12px; padding-top: 12px; display: grid; gap: 8px; }
    .line { display: flex; justify-content: space-between; gap: 12px; }
    .line b { font: 600 14px/1.45 ui-monospace, Menlo, Consolas, monospace; white-space: nowrap; }
    .total { font-weight: 700; }
    .total b { background: #ffe14d; padding: 0 4px; }
    .quote { color: #5b574b; font-size: 12.5px; overflow-wrap: anywhere; }
    .warn { background: #ffe14d66; padding: 7px 9px; font-size: 13px; }
    .item { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; align-items: center; margin-bottom: 4px; }
    .item .quote { grid-column: 1; }
    .item strong { overflow-wrap: anywhere; }
    .item button { grid-row: 1 / 3; grid-column: 2; }
    form { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    label { font-size: 12px; color: #5b574b; display: grid; gap: 3px; }
    label.wide, form button { grid-column: 1 / -1; }
    input, select { font: 14px system-ui, sans-serif; color: inherit; background: #fff; border: 1px solid #1d1b1680;
      border-radius: 4px; padding: 6px 7px; width: 100%; min-width: 0; height: 34px; }
    button { font: 600 14px system-ui, sans-serif; cursor: pointer; border-radius: 4px; padding: 8px 12px;
      border: 1px solid #1d1b16; background: #1d1b16; color: #fffdf6; }
    button.plain { background: transparent; color: inherit; padding: 5px 10px; font-size: 13px; }
    button.close { border: 0; background: none; color: inherit; font-size: 20px; line-height: 1; padding: 4px 6px; margin: -4px -6px; }
    button:disabled { opacity: .55; cursor: default; }
    :focus-visible { outline: 3px solid #2f6fdf; outline-offset: 2px; }
    footer { margin-top: 12px; color: #5b574b; font-size: 12px; }
  `;

  const PAGE_CSS = `[data-trapcheck]{background-color:#ffe14d!important;color:#1d1b16!important;outline:2px solid #1d1b16!important;outline-offset:-1px!important}`;

  // All text goes in as text nodes, so nothing from a page can become markup.
  function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith("on")) el.addEventListener(key.slice(2), (event) => event.isTrusted && value(event));
      else if (key in el) el[key] = value;
      else el.setAttribute(key, value);
    }
    el.append(...children.flat().filter((child) => child != null && child !== false));
    return el;
  }

  const line = (name, amount, className = "") => h("div", { className: `line ${className}` }, h("span", {}, name), h("b", {}, amount));
  const showDate = (time) => new Date(time).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" });
  const dateValue = (time) => {
    const date = new Date(time);
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  };

  let host = null;

  function show({ trial, options, manual, onTurnOff, onSave, onClose }) {
    close();
    host = h("div", { id: "trapcheck-card" });
    // Typing in the card shouldn't trigger the site's keyboard shortcuts.
    for (const type of ["keydown", "keypress", "keyup"]) host.addEventListener(type, (event) => event.stopPropagation());
    const root = host.attachShadow({ mode: "open" });
    const nothing = !trial && !options.length;
    root.append(
      h("style", {}, CSS_TEXT),
      h("div", { className: "card", role: "dialog", ariaLabel: "TrapCheck results" },
        h("header", {}, h("h2", {}, "TrapCheck"),
          h("button", { className: "close", ariaLabel: "Close TrapCheck", onclick: () => { close(); onClose?.(); } }, "×")),
        options.length > 0 && optionsSection(options, manual, onTurnOff),
        trial && trialSection(trial, onSave),
        nothing && h("section", {}, h("h3", {}, "Nothing found on this page"),
          h("p", {}, "TrapCheck looked for free trials and extras that are already ticked. It can miss some, so check the total before you pay.")),
        h("footer", {}, "Checked on your computer. Nothing was sent anywhere.")));
    document.documentElement.append(host);
    highlight(options);
  }

  function optionsSection(options, manual, onTurnOff) {
    const several = options.length > 1;
    // After a click on the toolbar we can't know who ticked it.
    const heading = manual ? `Did you choose ${several ? "these" : "this"}?` : several ? `${options.length} things were chosen for you` : "This was chosen for you";
    return h("section", {}, h("h3", {}, heading), options.map((option) => {
      const button = h("button", {
        className: "plain",
        ariaLabel: `Turn off: ${option.label}`,
        onclick: () => {
          const worked = onTurnOff(option);
          button.textContent = worked ? "Turned off" : "Still on";
          button.disabled = worked;
          if (worked) option.target.removeAttribute("data-trapcheck");
          else option.target.scrollIntoView({ block: "center", behavior: "smooth" });
        },
      }, "Turn off");
      return h("div", { className: "item" },
        h("strong", {}, option.label),
        h("p", { className: "quote" }, option.price ? `${option.title}, ${TC.formatMoney(option.price)}` : option.title), button);
    }));
  }

  // "$4 a month for 2 months" is paid twice, "$1 for 7 days" once.
  function introCost({ intro, duration }) {
    if (!intro) return 0;
    return intro.amount * (intro.period === duration.unit ? duration.n : 1);
  }

  function trialSection(trial, onSave) {
    const symbol = trial.price?.symbol ?? "$";
    const name = h("input", { required: true, maxLength: 60, value: TC.siteName() });
    const ends = h("input", { type: "date", required: true, min: dateValue(Date.now() + 86400000), value: trial.endsAt ? dateValue(trial.endsAt) : "" });
    const price = h("input", { type: "number", min: "0", step: "0.01", inputMode: "decimal", value: trial.price?.amount?.toFixed(2) ?? "", placeholder: "Not found" });
    const period = h("select", {}, ["month", "4 weeks", "year", "week"].map((value) => h("option", { value }, `every ${value}`)));
    period.value = trial.price?.period ?? "month";

    // Reads the form back, so the receipt always matches what will be saved.
    const current = () => {
      const [y, m, d] = ends.value.split("-").map(Number);
      const endsAt = !ends.value ? null
        : trial.endsAt && ends.value === dateValue(trial.endsAt) ? trial.endsAt : new Date(y, m - 1, d, 9).getTime();
      return {
        name: name.value.trim(), endsAt, symbol, noticeHours: trial.noticeHours,
        price: price.value === "" ? null : Number(price.value), period: price.value === "" ? null : period.value,
      };
    };

    const receipt = h("div", { ariaLive: "polite" });
    const update = () => {
      const entered = current();
      const later = entered.endsAt ? TC.firstYearCost(entered, Date.now()) : null;
      const cost = later && later + introCost(trial);
      receipt.replaceChildren(...[
        line("Today", trial.intro ? TC.formatMoney(trial.intro) : TC.formatMoney({ amount: 0, symbol })),
        entered.endsAt && line(showDate(entered.endsAt), entered.price != null ? TC.formatMoney({ amount: entered.price, symbol }) : "Price not found"),
        cost && line("First year if you forget", TC.formatMoney({ amount: cost, symbol }), "total"),
      ].filter(Boolean));
    };

    const { duration } = trial;
    const length = duration && `${duration.n} ${duration.unit}${duration.n > 1 ? "s" : ""}`;
    const heading = !length ? "This starts a trial"
      : trial.intro ? `${TC.formatMoney(trial.intro)}${trial.intro.period ? ` every ${trial.intro.period}` : ""} for ${length}, then the price goes up` : `Free for ${length}, then it charges you`;

    const status = h("p", { role: "status" });
    const button = h("button", {}, "Remind me before it charges");
    const form = h("form", {
      oninput: update,
      onsubmit: async (event) => {
        event.preventDefault();
        button.disabled = true;
        const result = await onSave(current());
        button.disabled = Boolean(result.reminders);
        if (!result.reminders) status.textContent = result.error;
        else {
          button.textContent = "Reminder set";
          status.textContent = `Chrome will remind you on ${result.reminders.map(showDate).join(" and ")}. Add it to your calendar from the TrapCheck button too, in case Chrome is closed.`;
        }
      },
    },
      h("label", { className: "wide" }, "What is it?", name),
      h("label", { className: "wide" }, "First charge", ends),
      h("label", {}, "Price", price), h("label", {}, "How often", period), button);
    update();

    return h("section", {},
      h("h3", {}, trial.noCard && !trial.intro ? `${length ? `Free for ${length}` : "Free trial"}, no card needed` : heading),
      receipt,
      !trial.price && h("p", { className: "warn" }, "This page doesn't clearly say what it costs after the trial. Look for the price before you enter a card."),
      trial.price && (!trial.price.stated || trial.severalOffers) && h("p", { className: "warn" }, "This page mentions more than one price or plan. Check that these match yours."),
      trial.noticeHours > 0 && h("p", { className: "warn" }, `The page says to cancel at least ${trial.noticeHours} hours before the trial ends.`),
      trial.quotes.map((text) => h("p", { className: "quote" }, `“${text}”`)),
      form, status);
  }

  function highlight(options) {
    clearHighlights();
    for (const { target } of options) {
      const root = target.getRootNode();
      const place = root === document ? document.head ?? document.documentElement : root;
      if (!place.querySelector("style[data-trapcheck-style]")) {
        place.append(h("style", { "data-trapcheck-style": "" }, PAGE_CSS));
      }
      target.setAttribute("data-trapcheck", "");
      marked.add(target);
    }
  }

  const marked = new Set();
  function clearHighlights() {
    for (const el of marked) el.removeAttribute("data-trapcheck");
    marked.clear();
  }

  function close() {
    host?.remove();
    host = null;
    clearHighlights();
  }

  TC.card = { show, close, isOpen: () => Boolean(host?.isConnected), contains: (node) => node === host };
})();
