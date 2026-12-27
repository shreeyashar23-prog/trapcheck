// Reads the page: visible text, ticked options, and whether it looks like a
// place where money changes hands. Nothing read here leaves the browser.
(() => {
  const TC = (globalThis.TrapCheck ??= {});

  const OPTION_SELECTOR = [
    "input[type=checkbox]", "input[type=radio]",
    "[role=checkbox]", "[role=switch]", "[role=radio]",
  ].join(",");
  // Cookie banners are a different problem with better tools.
  const COOKIE_BANNER = "[id*=cookie i],[class*=cookie i],[id*=onetrust i],[class*=onetrust i],[id*=didomi i],[id*=cybot i],[class*=gdpr i]";

  const clean = (text) => (text ?? "").replace(/\s+/g, " ").trim();
  const isOn = (el) => ("checked" in el ? el.checked : el.getAttribute("aria-checked") === "true");
  const isRadio = (el) => el.type === "radio" || el.getAttribute("role") === "radio";

  function isVisible(el) {
    return Boolean(el?.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) && el.getClientRects().length);
  }

  // The element to highlight, and the words that belong to an option. Many
  // sites hide the real checkbox and style the label, so the label counts.
  function describe(option) {
    const byId = (option.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean)
      .map((id) => option.getRootNode().getElementById?.(id)).filter(Boolean);
    const labels = option.labels?.length ? [...option.labels] : byId;
    const row = rowOf(option);
    const label = clean(labels.map((el) => el.innerText).join(" "))
      || clean(option.getAttribute("aria-label")) || clean(option.innerText) || clean(row?.innerText);
    const target = labels.find(isVisible) ?? (isVisible(row) ? row : isVisible(option) ? option : null);
    return { label, row: clean(row?.innerText), target };
  }

  // The largest wrapper that still holds only this option.
  function rowOf(option) {
    let row = option.parentElement;
    for (let el = row, i = 0; el && i < 5; el = el.parentElement, i++) {
      if (el.querySelectorAll(OPTION_SELECTOR).length > 1 || clean(el.innerText).length > 260) break;
      row = el;
    }
    return row;
  }

  function groupOf(radio) {
    if (radio.name) {
      const scope = radio.form ?? radio.getRootNode();
      return [...scope.querySelectorAll(`input[type=radio][name="${CSS.escape(radio.name)}"]`)];
    }
    return [...(radio.closest("[role=radiogroup]")?.querySelectorAll("[role=radio],input[type=radio]") ?? [radio])];
  }

  // Shadow roots hold whole checkouts on some sites.
  function* roots(root = document) {
    yield root;
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot && el.id !== "trapcheck-card") yield* roots(el.shadowRoot);
    }
  }

  function findOptions(chosenByUser) {
    const found = [];
    for (const root of roots()) {
      for (const el of root.querySelectorAll(OPTION_SELECTOR)) {
        if (!isOn(el) || el.disabled || el.getAttribute("aria-disabled") === "true" || el.closest(COOKIE_BANNER)) continue;
        // <label role=checkbox><input></label> would otherwise count twice.
        if (el.parentElement?.closest("[role=checkbox],[role=switch],[role=radio]")) continue;
        const group = isRadio(el) ? groupOf(el) : null;
        if (chosenByUser.has(el) || group?.some((radio) => chosenByUser.has(radio))) continue;

        const { label, row, target } = describe(el);
        if (!target) continue;
        const others = group?.filter((radio) => radio !== el).map((radio) => ({ el: radio, text: describe(radio).label }));
        const verdict = TC.judgeOption({ label, row, alternatives: others?.map((other) => other.text) ?? null });
        if (!verdict) continue;
        found.push({ ...verdict, el, target, wayOut: others?.find((other) => TC.isWayOut(other.text))?.el ?? null });
      }
    }
    return found;
  }

  // Click rather than set .checked, so the site recalculates its own total.
  function turnOff({ el, wayOut }) {
    const toClick = wayOut ?? el;
    (isVisible(toClick) ? toClick : toClick.labels?.[0] ?? toClick).click();
    return !isOn(el);
  }

  const PAY_URL = /check-?out|\bcart\b|basket|payment|billing|subscribe|sign-?up|free-?trial|\/join\b|\/order/i;
  const PAY_BUTTON = /^(?:start|begin|try|claim|get)\b.{0,25}\b(?:trial|free)\b|^(?:place (?:your |my )?order|pay\b|buy now|complete (?:purchase|order|booking)|subscribe|book now|continue to payment|proceed to checkout)/i;
  // Weaker words that only count when the page also states a price to come.
  const START_BUTTON = /^(?:get \S+(?: \S+)?$|try\b|start\b|join\b|claim\b|redeem\b|choose\b|select\b)/i;
  const PAY_FIELD = "input[autocomplete^=cc-],iframe[src*='js.stripe.com'],iframe[src*=braintree],iframe[src*=adyen],iframe[name*=card i]";

  function looksLikePayment(trial) {
    if (PAY_URL.test(location.pathname) || /^(?:checkout|pay|buy|secure)\./.test(location.hostname)) return true;
    if (document.querySelector(PAY_FIELD)) return true;
    const words = trial?.price?.stated ? [PAY_BUTTON, START_BUTTON] : [PAY_BUTTON];
    return [...document.querySelectorAll("button,[role=button],input[type=submit],a[href]")].slice(0, 400)
      .some((el) => words.some((pattern) => pattern.test(clean(el.value || el.textContent))) && isVisible(el));
  }

  function visibleText() {
    let text = "";
    for (const root of roots()) {
      for (const el of root === document ? [document.body] : root.children) text += `${el?.innerText ?? ""}\n`;
    }
    return text.slice(0, 200_000);
  }

  function siteName() {
    const named = clean(document.querySelector("meta[property='og:site_name']")?.content);
    if (named) return named.slice(0, 40);
    const parts = location.hostname.replace(/^www\./, "").split(".");
    const name = parts.length > 2 && parts.at(-2).length <= 3 ? parts.at(-3) : parts.at(-2) ?? parts[0];
    return name.charAt(0).toUpperCase() + name.slice(1);
  }

  Object.assign(TC, { findOptions, turnOff, looksLikePayment, visibleText, siteName });
})();
