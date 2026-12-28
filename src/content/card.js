// The receipt-style card. It lives in a shadow root so the site's styles
// can't reach it and its styles can't reach the site.
(() => {
  const TC = (globalThis.TrapCheck ??= {});

  const CSS_TEXT = `
    :host { all: initial; position: fixed; z-index: 2147483647; top: 16px; right: 16px; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    [hidden] { display: none !important; }
    .receipt { width: 348px; max-width: calc(100vw - 32px); filter: drop-shadow(0 2px 3px #0003) drop-shadow(0 16px 32px #0003);
      color: #1d1b16; font: 14.5px/1.45 system-ui, sans-serif; animation: print .32s cubic-bezier(.2,.8,.3,1); }
    @keyframes print { from { transform: translateY(-14px); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .receipt { animation: none; } }
    .paper { background: #fffdf6; max-height: calc(100vh - 48px); overflow: auto; border-radius: 10px 10px 0 0; }
    .tear { height: 9px; background: conic-gradient(from -45deg at bottom, #fffdf6 90deg, #0000 0) 0 0 / 14.5px 9px repeat-x; }
    header { display: flex; align-items: center; gap: 9px; padding: 13px 12px 13px 18px; background: #ffe14d; }
    header svg { width: 22px; height: 22px; }
    h2 { flex: 1; font-size: 15px; font-weight: 750; letter-spacing: -.01em; }
    section { padding: 18px; display: grid; gap: 14px; }
    section + section { border-top: 2px dashed #1d1b1633; }
    h3 { font-size: 21px; line-height: 1.22; font-weight: 750; letter-spacing: -.018em; text-wrap: balance; }
    .stops { list-style: none; display: flex; }
    .stops li { flex: 1; }
    .stops li:last-child { flex: none; min-width: 92px; }
    .stops li { position: relative; padding-top: 22px; font-size: 13px; line-height: 1.35; color: #5b574b; }
    .stops li::before { content: ""; position: absolute; top: 4px; left: 0; width: 11px; height: 11px; border-radius: 50%; background: #1d1b16; z-index: 1; }
    .stops li:not(:last-child)::after { content: ""; position: absolute; top: 8px; left: 0; width: 100%; height: 3px; background: #1d1b16; }
    .stops li.charge::before { background: #c8321f; box-shadow: 0 0 0 4px #c8321f2e; }
    .stops b { display: block; color: #1d1b16; font-size: 14.5px; font-variant-numeric: tabular-nums; }
    .stops .charge b { color: #b02815; }
    .cost { display: flex; align-items: baseline; gap: 9px; }
    .cost b { font-size: 30px; line-height: 1; font-weight: 800; letter-spacing: -.03em; font-variant-numeric: tabular-nums; background: linear-gradient(#0000 58%, #ffe14d 58% 94%, #0000 94%); }
    .cost span { color: #5b574b; font-size: 13.5px; line-height: 1.3; }
    .warn { background: #fff3b0; border-radius: 6px; padding: 9px 11px; font-size: 13.5px; }
    .soft { color: #5b574b; font-size: 13.5px; }
    .items { display: grid; gap: 12px; }
    .item { display: grid; grid-template-columns: 1fr auto; gap: 1px 12px; align-items: center; }
    .item strong { overflow-wrap: anywhere; line-height: 1.3; }
    .item span { color: #5b574b; font-size: 13.5px; }
    .item button { grid-area: 1 / 2 / 3; }
    details { font-size: 13px; color: #5b574b; }
    summary { cursor: pointer; width: fit-content; border-radius: 3px; }
    details p { margin-top: 6px; padding-left: 10px; border-left: 3px solid #ffe14d; overflow-wrap: anywhere; }
    form { display: grid; gap: 12px; }
    .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    label { font-size: 13px; color: #5b574b; display: grid; gap: 4px; }
    label.wide { grid-column: 1 / -1; }
    input, select { font: 15px system-ui, sans-serif; color: #1d1b16; background: #fff; border: 1px solid #8a8574;
      border-radius: 6px; padding: 0 9px; width: 100%; min-width: 0; height: 38px; color-scheme: light; }
    button { font: 650 14.5px/1.2 system-ui, sans-serif; cursor: pointer; border-radius: 7px; padding: 12px 14px;
      border: 1.5px solid #1d1b16; background: #1d1b16; color: #fffdf6; }
    button:hover { background: #38342a; }
    button.plain { background: #0000; color: #1d1b16; padding: 7px 11px; font-size: 13.5px; }
    button.plain:hover { background: #1d1b1612; }
    button.link { border: 0; background: none; color: #1d1b16; padding: 2px; font-weight: 550; font-size: 13.5px; text-decoration: underline; text-underline-offset: 3px; justify-self: center; }
    button.close { border: 0; background: none; color: #1d1b16; width: 30px; height: 30px; padding: 0; font-size: 21px; line-height: 1; }
    button.close:hover { background: #1d1b161f; }
    button:disabled { background: #0000; color: #1f7a4d; border-color: #1f7a4d; cursor: default; }
    .done { background: #e2f3e6; color: #14512f; border-radius: 6px; padding: 11px 12px; font-size: 14px; }
    .done b { display: block; }
    :focus-visible { outline: 3px solid #2f6fdf; outline-offset: 2px; }
    footer { padding: 0 18px 10px; color: #6b6657; font-size: 12.5px; }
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

  const showDate = (time) => new Date(time).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" });
  const dateValue = (time) => {
    const date = new Date(time);
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  };
  const money = (amount, symbol) => TC.formatMoney({ amount, symbol });
  const every = (period) => (period === "4 weeks" ? "every 4 weeks" : `a ${period}`);
  const count = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  const warn = (text) => h("p", { className: "warn" }, text);

  let host = null;

  function show({ trial, subscription, known, options, manual, onTurnOff, onSave, onClose }) {
    close();
    host = h("div", { id: "trapcheck-card" });
    // Typing in the card shouldn't trigger the site's keyboard shortcuts.
    for (const type of ["keydown", "keypress", "keyup"]) host.addEventListener(type, (event) => event.stopPropagation());
    const sections = [
      options.length > 0 && optionsSection(options, manual, onTurnOff),
      known && knownSection(known),
      subscription && (subscription.state === "ending" ? endingSection(subscription) : subscriptionSection(subscription, onSave)),
      trial && trialSection(trial, onSave),
    ].filter(Boolean);
    if (!sections.length) sections.push(nothingSection());

    const root = host.attachShadow({ mode: "open" });
    root.adoptedStyleSheets = [cardSheet];
    root.append(
      h("div", { className: "receipt card", role: "dialog", ariaLabel: "TrapCheck results" },
        h("div", { className: "paper" },
          h("header", {}, icon(), h("h2", {}, "TrapCheck"),
            h("button", { className: "close", ariaLabel: "Close TrapCheck", onclick: () => { close(); onClose?.(); } }, "×")),
          sections,
          h("footer", {}, "Checked on your computer. Nothing was sent anywhere.")),
        h("div", { className: "tear" })));
    document.documentElement.append(host);
    highlight(options);
  }

  const nothingSection = () => h("section", {},
    h("h3", {}, "Nothing found on this page"),
    h("p", {}, "Already signed up for something? Open its account or billing page and check there, or add it yourself from the TrapCheck button."),
    h("p", { className: "soft" }, "TrapCheck can miss things, so always check the total before you pay."));

  function optionsSection(options, manual, onTurnOff) {
    const several = options.length > 1;
    // After a click on the toolbar we can't know who ticked it.
    const heading = manual ? `Did you choose ${several ? "these" : "this"}?` : several ? `${options.length} things were chosen for you` : "This was chosen for you";
    return h("section", {}, h("h3", {}, heading), h("div", { className: "items" }, options.map((option) => {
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
        h("span", {}, option.price ? `${option.title}, ${TC.formatMoney(option.price)}` : option.title), button);
    })));
  }

  function knownSection(item) {
    return h("section", {},
      h("h3", {}, item.kind === "trial" ? `You already have a ${item.name} trial` : `You already pay for ${item.name}`),
      stops([
        item.price != null && { title: money(item.price, item.symbol), text: item.period ? `every ${item.period}` : "each time" },
        { title: showDate(item.endsAt), text: item.kind === "trial" ? "first charge" : "next charge", charge: true },
      ]),
      h("p", { className: "soft" }, "Signing up again could mean paying twice."));
  }

  const endingSection = (found) => h("section", {},
    h("h3", {}, "This one looks cancelled"),
    h("p", {}, `The page says it ends on ${showDate(found.endsAt)} and shows no charge after that.`),
    quotes(found.quotes));

  // ---- Things worth tracking ----

  function subscriptionSection(found, onSave) {
    const isTrial = found.state === "trial";
    return trackingSection({
      found, onSave, kind: isTrial ? "trial" : "subscription",
      heading: (entered) => (isTrial ? (entered.endsAt ? `Your free trial ends ${showDate(entered.endsAt)}` : "You're in a free trial")
        : entered.price != null ? `You pay ${money(entered.price, entered.symbol)} ${every(entered.period)}` : "You have a subscription here"),
      first: { title: "Today", text: isTrial ? "still free" : "time to cancel" },
      yearly: (entered) => TC.yearlyCost(entered),
      yearlyText: isTrial ? "a year if you keep it" : "a year",
      button: isTrial ? "Remind me before it charges" : "Track it and remind me",
      warnings: [
        !found.price && warn("This page doesn't show the price. Add it below if you know it."),
        !found.endsAt && warn("This page doesn't show the next charge date. It may be under billing or payment history."),
      ],
    });
  }

  function trialSection(trial, onSave) {
    const { duration, intro } = trial;
    const length = duration && count(duration.n, duration.unit);
    const introText = intro && `${TC.formatMoney(intro)}${intro.period ? ` ${every(intro.period)}` : ""}`;
    return trackingSection({
      found: trial, onSave, kind: "trial",
      heading: (entered) => {
        const then = entered.price != null ? `then ${money(entered.price, entered.symbol)} ${every(entered.period)}` : null;
        if (intro) return `${introText} for ${length}, ${then ?? "then the price goes up"}`;
        if (trial.noCard) return length ? `Free for ${length}, no card needed` : "Free trial, no card needed";
        return length ? `Free for ${length}, ${then ?? "then it charges you"}` : "This starts a trial";
      },
      first: { title: intro ? TC.formatMoney(intro) : money(0, trial.price?.symbol), text: "today" },
      yearly: (entered) => {
        const later = entered.endsAt ? TC.firstYearCost(entered, Date.now()) : null;
        return later && later + introCost(trial);
      },
      yearlyText: "in the first year if you forget",
      button: "Remind me before it charges",
      warnings: [
        !trial.price && warn("This page doesn't clearly say what it costs after the trial. Look for the price before you enter a card."),
        trial.price && (!trial.price.stated || trial.severalOffers) && warn("This page mentions more than one price or plan. Check that these match yours."),
      ],
    });
  }

  // "$4 a month for 2 months" is paid twice, "$1 for 7 days" once.
  function introCost({ intro, duration }) {
    if (!intro) return 0;
    return intro.amount * (intro.period === duration.unit ? duration.n : 1);
  }

  const stops = (list) => h("ol", { className: "stops" }, list.filter(Boolean).map(({ title, text, charge }) =>
    h("li", { className: charge ? "charge" : "" }, h("b", {}, title), text)));

  const quotes = (list) => list.length > 0 && h("details", {}, h("summary", {}, "What the page says"),
    list.map((text) => h("p", {}, `“${text}”`)));

  // One click saves what the page said. The form only opens when something is
  // missing or the person wants to change it.
  function trackingSection({ found, onSave, kind, heading, first, yearly, yearlyText, button: action, warnings }) {
    const symbol = found.price?.symbol ?? "$";
    const name = h("input", { required: true, maxLength: 60, value: TC.siteName() });
    const ends = h("input", { type: "date", required: true, min: dateValue(Date.now() + 86400000), value: found.endsAt ? dateValue(found.endsAt) : "" });
    const price = h("input", { type: "number", min: "0", step: "0.01", inputMode: "decimal", value: found.price?.amount?.toFixed(2) ?? "", placeholder: "Not found" });
    const period = h("select", {}, ["month", "4 weeks", "year", "week"].map((value) => h("option", { value }, `every ${value}`)));
    period.value = found.price?.period ?? "month";

    // Reads the form back, so the card always matches what will be saved.
    const current = () => {
      const [y, m, d] = ends.value.split("-").map(Number);
      const endsAt = !ends.value ? null
        : found.endsAt && ends.value === dateValue(found.endsAt) ? found.endsAt : new Date(y, m - 1, d, 9).getTime();
      return {
        kind, name: name.value.trim(), endsAt, symbol, noticeHours: found.noticeHours,
        price: price.value === "" ? null : Number(price.value),
        period: kind === "trial" && price.value === "" ? null : period.value,
      };
    };

    const title = h("h3", {});
    const summary = h("div", { ariaLive: "polite", style: "display:grid;gap:16px" });
    const update = () => {
      const entered = current();
      const total = yearly(entered);
      title.textContent = heading(entered);
      summary.replaceChildren(...[
        entered.endsAt && stops([
          first,
          entered.noticeHours > 0 && { title: showDate(TC.cancelBy(entered)), text: "cancel by" },
          { title: entered.price != null ? money(entered.price, symbol) : "Price unknown", text: showDate(entered.endsAt), charge: true },
        ]),
        total && h("div", { className: "cost" }, h("b", {}, money(total, symbol)), h("span", {}, yearlyText)),
      ].filter(Boolean));
    };

    const fields = h("div", { className: "fields" },
      h("label", { className: "wide" }, "What is it?", name),
      h("label", { className: "wide" }, kind === "trial" ? "First charge" : "Next charge", ends),
      h("label", {}, "Price", price), h("label", {}, "How often", period));
    const change = h("button", {
      type: "button", className: "link",
      onclick: () => { fields.hidden = false; change.hidden = true; name.focus(); },
    }, "Change details");
    const complete = Boolean(found.endsAt && found.price);
    fields.hidden = complete;
    change.hidden = !complete;

    const status = h("div", { role: "status" });
    const button = h("button", {}, action);
    const form = h("form", {
      oninput: update,
      onsubmit: async (event) => {
        event.preventDefault();
        button.disabled = true;
        const result = await onSave(current());
        if (result.error) {
          button.disabled = false;
          status.replaceChildren(warn(result.error));
          return;
        }
        for (const el of [button, fields, change]) el.hidden = true;
        const when = result.reminders.map(showDate).join(" and ");
        status.replaceChildren(h("div", { className: "done" }, h("b", {}, when ? `Reminder set for ${when}` : "Saved"),
          "Chrome has to be open to remind you. For a backup, add it to your calendar from the TrapCheck button."));
      },
    }, fields, button, change, status);
    update();

    return h("section", {}, title, summary, warnings,
      found.noticeHours > 0 && warn(`The page says to cancel at least ${found.noticeHours} hours early, so that's the date shown.`),
      quotes(found.quotes), form);
  }

  function highlight(options) {
    clearHighlights();
    for (const { target } of options) {
      const root = target.getRootNode();
      if (!root.adoptedStyleSheets.includes(pageSheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, pageSheet];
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

  // Drawn here because a strict site can block images, and because pages could
  // detect the extension by asking for one of its files.
  function icon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const shape = (tag, attributes) => {
      const el = document.createElementNS(svg.namespaceURI, tag);
      for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
      svg.append(el);
    };
    svg.setAttribute("viewBox", "0 0 128 128");
    svg.setAttribute("aria-hidden", "true");
    const ink = { stroke: "#1d1b16", "stroke-width": 9, "stroke-linejoin": "round" };
    shape("path", { ...ink, d: "M22 8h84v108l-10.500-9-10.500 9-10.500-9-10.500 9-10.500-9-10.500 9-10.500-9L22 116z", fill: "#fffdf6" });
    shape("rect", { ...ink, x: 10, y: 44, width: 108, height: 32, fill: "#ffb800" });
    shape("path", { ...ink, d: "M42 60l12 9 22-20", fill: "none" });
    return svg;
  }

  const sheet = (css) => {
    const made = new CSSStyleSheet();
    made.replaceSync(css);
    return made;
  };
  const cardSheet = sheet(CSS_TEXT);
  const pageSheet = sheet(PAGE_CSS);

  TC.card = { show, close, isOpen: () => Boolean(host?.isConnected), contains: (node) => node === host };
})();
