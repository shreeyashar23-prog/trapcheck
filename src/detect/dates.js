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

  // 10am two days before and one day before. Short trials get the closest
  // moment that is still useful.
  function reminderTimes(trial, now) {
    const deadline = cancelBy(trial);
    const at10am = (daysBefore) => {
      const date = new Date(deadline);
      date.setDate(date.getDate() - daysBefore);
      return date.setHours(10, 0, 0, 0);
    };
    const useful = (time) => time > now + HOUR && time < deadline - HOUR;
    const planned = [at10am(2), at10am(1)].filter(useful);
    if (planned.length) return planned;
    if (useful(at10am(0))) return [at10am(0)];
    return deadline > now ? [Math.round((now + deadline) / 2)] : [];
  }

  // Everything charged in the 12 months after signing up if nobody cancels.
  function firstYearCost(trial, now) {
    if (trial.price == null || !trial.period) return null;
    const horizon = addDuration(now, 1, "year").getTime();
    let charges = 0;
    const [every, unit] = trial.period === "4 weeks" ? [4, "week"] : [1, trial.period];
    while (charges < 60 && addDuration(trial.endsAt, charges * every, unit).getTime() < horizon) charges++;
    return charges * trial.price;
  }

  Object.assign(TC, { addDuration, cancelBy, reminderTimes, firstYearCost });
})();
