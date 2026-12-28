// Trial dates: when it ends, when to remind, and what forgetting would cost.
(() => {
  const TC = (globalThis.TrapCheck ??= {});
  const DAY = 24 * 60 * 60 * 1000;
  const HOUR = DAY / 24;

  // Jan 31 + 1 month is the last day of February, not March 3.
  function addDuration(date, n, unit) {
    const end = new Date(date);
    if (unit === "day") end.setDate(end.getDate() + n);
    else if (unit === "week") end.setDate(end.getDate() + 7 * n);
    else {
      const day = end.getDate();
      end.setDate(1);
      end.setMonth(end.getMonth() + (unit === "year" ? 12 * n : n));
      const lastDay = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
      end.setDate(Math.min(day, lastDay));
    }
    return end;
  }

  // Some companies want notice, e.g. "cancel at least 24 hours before the
  // trial ends", so the date that matters can be earlier than the end date.
  const cancelBy = (trial) => trial.endsAt - (trial.noticeHours ?? 0) * HOUR;

  const step = (period) => (period === "4 weeks" ? [4, "week"] : [1, period]);

  // A subscription charges again and again. Counting from the first date keeps
  // one that started on the 31st on the 31st.
  function nextCharge({ firstCharge, period }, now) {
    const [every, unit] = step(period);
    for (let i = 0; i < 5000; i++) {
      const time = addDuration(firstCharge, i * every, unit).getTime();
      if (time > now) return time;
    }
    return null;
  }

  const DAYS_BEFORE = { trial: [2, 1], subscription: [2], yearly: [7, 1] };

  // 10am a few days before. Yearly plans get a week, because the charge is
  // big. Short trials get the closest moment that is still useful.
  function reminderTimes(trial, now) {
    const daysBefore = trial.kind !== "subscription" ? DAYS_BEFORE.trial
      : trial.period === "year" ? DAYS_BEFORE.yearly : DAYS_BEFORE.subscription;
    const deadline = cancelBy(trial);
    const at10am = (daysBefore) => {
      const date = new Date(deadline);
      date.setDate(date.getDate() - daysBefore);
      return date.setHours(10, 0, 0, 0);
    };
    const useful = (time) => time > now + HOUR && time < deadline - HOUR;
    const planned = daysBefore.map(at10am).filter(useful);
    if (planned.length) return planned;
    if (useful(at10am(0))) return [at10am(0)];
    return deadline > now ? [Math.round((now + deadline) / 2)] : [];
  }

  // Everything charged in the 12 months after signing up if nobody cancels.
  function firstYearCost(trial, now) {
    if (trial.price == null || !trial.period) return null;
    const horizon = addDuration(now, 1, "year").getTime();
    let charges = 0;
    const [every, unit] = step(trial.period);
    while (charges < 60 && addDuration(trial.endsAt, charges * every, unit).getTime() < horizon) charges++;
    return charges * trial.price;
  }

  const PER_YEAR = { week: 52, "4 weeks": 13, month: 12, year: 1 };
  const yearlyCost = ({ price, period }) => (price && PER_YEAR[period] ? price * PER_YEAR[period] : null);

  const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
  const MONTH = String.raw`(?:${MONTHS.join("|")})[a-z]*\.?`;
  const DATE = String.raw`(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(?:` +
    String.raw`(?<m1>${MONTH})\s+(?<d1>\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(?<y1>20\d\d))?` +
    String.raw`|(?<d2>\d{1,2})(?:st|nd|rd|th)?\s+(?<m2>${MONTH})(?:,?\s+(?<y2>20\d\d))?` +
    String.raw`|(?<y3>20\d\d)-(?<m3>\d\d)-(?<d3>\d\d)` +
    String.raw`|(?<a>\d{1,2})[/.](?<b>\d{1,2})[/.](?<y4>(?:20)?\d\d))(?!\d)`;

  // Turns a DATE match into a time. "03/04/27" could be March or April, so it
  // returns null rather than guess.
  function readDate(groups, now) {
    let month, day, year = groups.y1 ?? groups.y2 ?? groups.y3 ?? groups.y4;
    if (groups.a) {
      const [a, b] = [Number(groups.a), Number(groups.b)];
      if (a <= 12 && b <= 12 && a !== b) return null;
      [month, day] = a > 12 ? [b - 1, a] : [a - 1, b];
    } else {
      month = groups.m3 ? Number(groups.m3) - 1 : MONTHS.indexOf((groups.m1 ?? groups.m2).slice(0, 3).toLowerCase());
      day = Number(groups.d1 ?? groups.d2 ?? groups.d3);
    }
    if (month > 11 || day < 1 || day > 31) return null;
    const date = new Date(now);
    date.setHours(9, 0, 0, 0);
    date.setFullYear(year ? Number(year) % 100 + 2000 : date.getFullYear(), month, day);
    // "Renews January 3", read in December, means next January.
    if (!year && date < now) date.setFullYear(date.getFullYear() + 1);
    return date.getTime();
  }

  Object.assign(TC, { addDuration, cancelBy, reminderTimes, firstYearCost, nextCharge, yearlyCost, DATE, readDate });
})();
