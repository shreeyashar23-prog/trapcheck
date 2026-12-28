// Reads an account or billing page for something already signed up for: a
// subscription that renews, a trial that is running, or one already cancelled.
(() => {
  const TC = (globalThis.TrapCheck ??= {});
  const { MONEY, PERIOD, DATE, parseMoney, parsePeriod } = TC;
  const DAY = 86400000;

  const PLAN = String.raw`(?:plan|membership|subscription|trial)`;
  // A few words, possibly on the next line, between a label and its date.
  const GAP = String.raw`(?:[^.!?]|\.\d){0,60}?`;
  const NEXT = String.raw`(?:next|upcoming)\s+(?:billing|payment|charge|bill|invoice|renewal|billed)(?:\s+(?:date|due|is))*`;

  const TRIAL_END = new RegExp(String.raw`\btrial\b[^.!?]{0,25}?\b(?:ends?|ending|expires?|until|through)\b${GAP}${DATE}`, "i");
  const TRIAL_DAYS_LEFT = /\b(\d{1,3})\s+days?\s+(?:left|remaining)\b[^.\n]{0,25}\btrial\b|\btrial\b[^.\n]{0,25}?\b(?:ends|expires)\s+in\s+(\d{1,3})\s+days?|\btrial\b[^.\n]{0,15}?\b(\d{1,3})\s+days?\s+(?:left|remaining)/i;
  const CHARGE = new RegExp(String.raw`\b(?:${NEXT}|(?:auto-?)?renews?|renewal\s+date|renewing|billing\s+date|(?:be|get)\s+(?:charged|billed))\b${GAP}${DATE}`, "gi");
  const ENDING = new RegExp(String.raw`\b(?:expires?|expiring|ends?|ending|cancell?ed|(?:access|active|valid|available)\s+until)\b${GAP}${DATE}`, "gi");

  // Phrases a page only uses with someone who already has an account. Offers
  // say "cancel anytime", so that must not count.
  const YOURS = [
    new RegExp(String.raw`\b${NEXT}\b`, "i"),
    /\b(?:current|active)\s+(?:plan|membership|subscription)\b|\byou(?:'re| are)\s+(?:currently\s+)?(?:on|subscribed)\b|\bmember since\b/i,
    new RegExp(String.raw`(?<!\b(?:can|may|to|I|if you|you)\s)\b(?:manage|change|update|cancel|end|pause)\s+(?:your\s+|my\s+)?(?:${PLAN}|auto-?renew(?:al)?)\b(?!\s*(?:any|before|at\b|by\b|within|online|\?))`, "i"),
    /\b(?:billing|payment)\s+history\b|\bpast\s+(?:invoices|payments)\b|\b(?:update|change|edit)\s+payment\s+method\b/i,
    new RegExp(String.raw`\byour\s+(?:\S+\s+){0,3}?${PLAN}\s+(?:will\s+)?(?:auto\S*\s+)?(?:renews?|ends?|expires?)\b`, "i"),
  ];

  const spanOf = (match) => ({ start: match.index, end: match.index + match[0].length });
  const distance = (a, b) => Math.max(0, a.start - b.end, b.start - a.end);

  function firstFutureDate(text, pattern, now) {
    for (const match of text.matchAll(pattern)) {
      const time = TC.readDate(match.groups, now);
      // Dates more than two years out are card expiries, not renewals.
      if (time > now && time < now + 800 * DAY && !/\bcard\b/i.test(match[0])) return { time, ...spanOf(match) };
    }
    return null;
  }

  function findPrice(text, near) {
    let best = null;
    for (const match of text.matchAll(new RegExp(`(?<money>${MONEY})(?<period>${PERIOD})?`, "gi"))) {
      const money = parseMoney(match.groups.money);
      const span = spanOf(match);
      const before = text.slice(Math.max(0, span.start - 25), span.start);
      if (!money.amount || /\b(?:save|credit|balance|worth|refund|tax|was)\b[^$£€]{0,12}$/i.test(before) || /^\s*(?:off|credit)\b/i.test(text.slice(span.end, span.end + 10))) continue;
      const period = parsePeriod(match.groups.period ?? "");
      const away = near ? distance(span, near) : 0;
      if (away > 500 || (!period && away > 120)) continue;
      const cost = away - (period ? 120 : 0);
      if (!best || cost < best.cost) best = { ...money, period, cost, ...span };
    }
    return best;
  }

  function findPeriod(text, near) {
    const words = [...text.matchAll(/\b(?:billed\s+(?:monthly|annually|yearly|weekly)|(?:monthly|annual|yearly|weekly)\s+(?:plan|subscription|membership|billing|payment)|every\s+4\s+weeks)\b/gi)]
      .sort((a, b) => distance(spanOf(a), near) - distance(spanOf(b), near))[0]?.[0];
    return words ? parsePeriod(words.replace(/annual\b/i, "annually")) : null;
  }

  /** @returns {null | {state: "renews"|"trial"|"ending", endsAt, price, noticeHours, quotes}} */
  function findSubscription(rawText, now = Date.now()) {
    const text = TC.normalise(rawText);
    const yours = YOURS.filter((pattern) => pattern.test(text)).length;

    const left = TRIAL_DAYS_LEFT.exec(text);
    const trialEnd = firstFutureDate(text, new RegExp(TRIAL_END, "gi"), now)
      ?? (left && { time: TC.addDuration(now, Number(left[1] ?? left[2] ?? left[3]), "day").getTime(), ...spanOf(left) });
    const charge = firstFutureDate(text, CHARGE, now);
    const ending = firstFutureDate(text, ENDING, now);

    // Sign-up pages also say "you'll be charged on January 3", so a date alone
    // is not enough. A countdown on a trial is only shown to someone in one.
    if (!yours && !left) return null;

    let state, when;
    if (trialEnd) [state, when] = ["trial", trialEnd];
    else if (charge) [state, when] = ["renews", charge];
    else if (ending) [state, when] = ["ending", ending];
    else if (yours >= 2) [state, when] = ["renews", null];
    else return null;

    const price = findPrice(text, when);
    if (!when && !price?.period) return null;
    const notice = /cancel\w*[^.\n]{0,30}\bat least (\d{1,2})[\s-](hour|day)s? (?:before|prior)/i.exec(text);
    const quoted = [when, price].filter(Boolean).map((span) => TC.quote(text, span.start, span.end));
    return {
      state,
      endsAt: when?.time ?? null,
      price: price && { amount: price.amount, symbol: price.symbol, period: price.period ?? findPeriod(text, price) },
      noticeHours: notice ? Number(notice[1]) * (notice[2].toLowerCase() === "day" ? 24 : 1) : 0,
      quotes: [...new Set(quoted)],
    };
  }

  TC.findSubscription = findSubscription;
})();
