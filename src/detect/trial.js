// Finds a free or cheap trial in the text of a page, and what it turns into.
(() => {
  const TC = (globalThis.TrapCheck ??= {});
  const { MONEY, PERIOD, parseMoney, parsePeriod } = TC;

  const WORDS = {
    first: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10,
    twelve: 12, fourteen: 14, fifteen: 15, thirty: 30, sixty: 60, ninety: 90,
  };
  const DURATION = String.raw`\b(?<n>\d{1,3}|${Object.keys(WORDS).join("|")})[\s-]*(?<unit>day|week|month|mo|year|yr)s?\b`;
  const ZERO = String.raw`(?:(?:US|CA|AU|C|A)?\$|£|€)\s?0(?:[.,]00)?(?![\d.,]*\d)`;

  const DURATION_PATTERNS = [
    // "7-day free trial", "6-month trial"
    String.raw`${DURATION}\s+(?:(?:free|premium|risk-free|no-risk|complimentary)\s+)*trial`,
    // "free trial for 30 days", "the trial lasts seven days"
    String.raw`\btrial\b(?:(?!purchase|buy)[^.,$£€\n]){0,45}?\b(?:for|lasts?|of|is)\s+(?:a\s+)?(?:period\s+of\s+)?${DURATION}`,
    // "free for 1 month", "free 6 months", "try it free for 14 days"
    String.raw`\bfree\s+(?:access\s+)?(?:for\s+)?(?:(?:up\s+to|the|your)\s+)*(?:first\s+)?${DURATION}`,
    // "3 months free", "first month is free", "7 days of free access"
    String.raw`${DURATION}\s+(?:is\s+|are\s+|for\s+|of\s+)?(?:absolutely\s+|completely\s+)?free\b`,
    // "$0 for 2 months", "2 months for $0"
    String.raw`${ZERO}\s+(?:for\s+)?(?:(?:the|your)\s+)?(?:first\s+)?${DURATION}`,
    String.raw`${DURATION}\s+for\s+(?:only\s+|just\s+)?${ZERO}`,
  ].map((source) => new RegExp(source, "gi"));

  // "$1 for 7 days, then $39/month" or "$4/mo for 2 months then $13/mo". Only
  // worth a warning when a higher price follows.
  const INTRO = new RegExp(
    String.raw`(?<intro>${MONEY})(?<introPeriod>${PERIOD})?\s+(?:for\s+)?(?:(?:the|your)\s+)?(?:first\s+)?${DURATION}`, "gi");

  // "free 2-day shipping" and "30 days free returns" are not trials.
  const readDuration = ({ n, unit }) => ({
    n: WORDS[n.toLowerCase()] ?? Number(n),
    unit: { mo: "month", yr: "year" }[unit.toLowerCase()] ?? unit.toLowerCase(),
  });

  const NOT_A_TRIAL = /shipping|delivery|returns?\b|refund|money[\s-]back|guarantee|warranty|exchange|interest|financing|parking|cancellation/i;
  const NEGATED = /\b(?:no|not|don't|doesn't|without|previously|isn't)\b[^.\n]{0,30}$/i;

  const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
  const MONTH = String.raw`(?:${MONTHS.join("|")})[a-z]*\.?`;
  const CHARGE_DATE = new RegExp(
    String.raw`(?:trial\s+(?:ends|expires)|free\s+until|(?:will\s+be|be|get|'ll\s+be)\s+(?:charged|billed)|first\s+(?:charge|payment|bill)|billing\s+(?:starts|begins)|starting)(?:[^.\n]|\.\d){0,40}?` +
    String.raw`(?:(?<m1>${MONTH})\s+(?<d1>\d{1,2})|(?<d2>\d{1,2})\s+(?<m2>${MONTH}))(?:st|nd|rd|th)?(?:,?\s+(?<y>20\d\d))?`, "i");

  function normalise(text) {
    return text
      .replace(/[\u00a0\u202f\u2009]/g, " ")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u2010-\u2012]/g, "-")
      .replace(/\b[a-z]+\s*\((\d{1,3})\)\s*(?=day|week|month|year)/gi, "$1 ") // "sixty (60) days"
      .replace(/[ \t]+/g, " ");
  }

  const quote = (text, start, end) => {
    const from = text.lastIndexOf("\n", start - 1) + 1;
    const to = text.indexOf("\n", end);
    const line = text.slice(from, to < 0 ? undefined : to).replace(/\s+/g, " ").trim();
    return line.length <= 160 ? line : `…${text.slice(Math.max(from, start - 50), end + 70).replace(/\s+/g, " ").trim()}…`;
  };

  function findDurations(text) {
    const found = [];
    for (const pattern of DURATION_PATTERNS) {
      for (const match of text.matchAll(pattern)) {
        const [start, end] = [match.index, match.index + match[0].length];
        const saysTrial = /trial/i.test(match[0]);
        const nearby = text.slice(Math.max(0, start - 15), end + 25).split("\n");
        if (!saysTrial && nearby.some((line) => NOT_A_TRIAL.test(line))) continue;
        if (NEGATED.test(text.slice(Math.max(0, start - 45), start))) continue;
        const duration = readDuration(match.groups);
        if (duration.n > 0) found.push({ ...duration, start, end });
      }
    }
    return found;
  }

  // Every recurring price on the page, scored by how clearly the page says it
  // is what the trial turns into.
  function findPrices(text) {
    const prices = [];
    for (const match of text.matchAll(new RegExp(`(?<money>${MONEY})(?<period>${PERIOD})?`, "gi"))) {
      const money = parseMoney(match.groups.money);
      if (!money.amount) continue;
      const [start, end] = [match.index, match.index + match[0].length];
      const before = text.slice(Math.max(0, start - 60), start);
      const after = text.slice(end, end + 45);
      const period = parsePeriod(match.groups.period ?? "") ?? parsePeriod(after.match(/^[^.$£€\n]{0,12}/)[0]);

      let score = 0;
      if (/\b(?:then|afterwards?|after (?:that|(?:your|the)?\s*(?:free\s+)?trial)|renews?(?: automatically)? (?:at|for)|converts? to)\b[^.$£€]{0,45}$/i.test(before)) score += 5;
      if (/\b(?:charged|billed|pay)\b[^.$£€]{0,30}$/i.test(before)) score += 3;
      if (/^[^.$£€]{0,40}\b(?:after(?!\s+you)|thereafter|once your trial)\b/i.test(after)) score += 4;
      if (!score && !period) continue;
      if (/\b(?:save|was|regularly|worth|value|up to)\b[^.$£€]{0,15}$/i.test(before) || /^\s*(?:off|value|credit)\b/i.test(after)) score -= 4;
      if (/^[^.$£€]{0,12}\bfor (?:the |your )?(?:first|\d)/i.test(after)) score -= 4;
      prices.push({ ...money, period, score, start, end });
    }
    return prices;
  }

  const distance = (a, b) => Math.max(0, a.start - b.end, b.start - a.end);

  function choosePrice(prices, trials) {
    let best = null;
    for (const price of prices) {
      const nearest = Math.min(...trials.map((trial) => distance(price, trial)));
      const total = price.score - Math.min(4, nearest / 100);
      if (price.score >= 0 && (!best || total > best.total)) best = { ...price, total };
    }
    return best;
  }

  function findChargeDate(text, now) {
    const groups = CHARGE_DATE.exec(text)?.groups;
    if (!groups) return null;
    const month = MONTHS.indexOf((groups.m1 ?? groups.m2).slice(0, 3).toLowerCase());
    const date = new Date(now);
    date.setHours(9, 0, 0, 0);
    date.setFullYear(groups.y ? Number(groups.y) : date.getFullYear(), month, Number(groups.d1 ?? groups.d2));
    if (!groups.y && date < now) date.setFullYear(date.getFullYear() + 1);
    const days = (date - now) / 86400000;
    return days > 0 && days < 750 ? date.getTime() : null;
  }

  function findTrial(rawText, now = Date.now()) {
    const text = normalise(rawText);
    const prices = findPrices(text);
    let durations = findDurations(text);
    let intro = null;

    if (!durations.length) {
      for (const match of text.matchAll(INTRO)) {
        const money = parseMoney(match.groups.intro);
        const span = { start: match.index, end: match.index + match[0].length };
        const next = prices.find((p) => p.start >= span.end && p.score >= 3 && p.amount > money.amount && distance(p, span) < 120);
        if (!next) continue;
        intro = { ...money, period: parsePeriod(match.groups.introPeriod ?? "") };
        durations = [{ ...readDuration(match.groups), ...span }];
        break;
      }
    }

    const mention = [...text.matchAll(/\b(?:free|risk-free)\s+trial\b|\bstart\s+(?:your|my)\s+trial\b/gi)]
      .find((m) => !NEGATED.test(text.slice(Math.max(0, m.index - 45), m.index)));
    // A bare "Free trial" link says little. Without a length, the page has to
    // talk about taking the trial or what happens after it.
    const onOffer = mention && /\b(?:start|begin|try|get|with|after|of) (?:(?:your|my|a|the) )?(?:free )?trial\b|\btrial (?:ends|is over|expires)/i.test(text);
    if (!durations.length && !onOffer) return null;

    // Pages with several plans repeat the main offer most and state it first.
    const offers = new Map();
    for (const duration of durations) {
      const key = `${duration.n} ${duration.unit}`;
      offers.set(key, [...(offers.get(key) ?? []), duration]);
    }
    const firstAt = (spans) => Math.min(...spans.map((span) => span.start));
    const [spans] = [...offers.values()].sort((a, b) => b.length - a.length || firstAt(a) - firstAt(b));
    const evidence = spans ?? [{ start: mention.index, end: mention.index + mention[0].length }];

    const price = choosePrice(prices, evidence);
    const strongPrices = new Set(prices.filter((p) => p.score >= 3).map((p) => p.amount));
    const notice = /cancel\w*[^.\n]{0,30}\bat least (\d{1,2})[\s-](hour|day)s? (?:before|prior)/i.exec(text);
    const chargeDate = findChargeDate(text, now);
    const duration = spans ? { n: spans[0].n, unit: spans[0].unit } : null;

    return {
      duration,
      endsAt: chargeDate ?? (duration ? TC.addDuration(now, duration.n, duration.unit).getTime() : null),
      intro,
      price: price && { amount: price.amount, symbol: price.symbol, period: price.period, stated: price.score >= 3 },
      renews: /\bauto(?:matically)?[\s-]*(?:re)?(?:renew|convert|charge|bill|switch|enrol)|\brenews\b|\b(?:until|unless)\s+(?:you\s+)?cancel/i.test(text) || price?.score >= 3,
      noCard: /\bno\s+(?:credit\s+)?card\s+(?:is\s+)?(?:required|needed|necessary)|without\s+(?:a\s+)?credit\s+card/i.test(text),
      noticeHours: notice ? Number(notice[1]) * (notice[2].toLowerCase() === "day" ? 24 : 1) : 0,
      severalOffers: offers.size > 1 || strongPrices.size > 1,
      quotes: [...new Set([quote(text, evidence[0].start, evidence[0].end), price && quote(text, price.start, price.end)].filter(Boolean))],
    };
  }

  TC.findTrial = findTrial;
})();
