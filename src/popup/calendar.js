// A calendar file, because Chrome can only remind you while it is running.
(() => {
  const TC = (globalThis.TrapCheck ??= {});
  const stamp = (time) => new Date(time).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const escape = (text) => text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

  // Lines over 75 bytes have to be folded.
  const fold = (line) => {
    let out = "", size = 0;
    for (const char of line) {
      const bytes = new TextEncoder().encode(char).length;
      if (size + bytes > 73) { out += "\r\n "; size = 1; }
      out += char;
      size += bytes;
    }
    return out;
  };

  function calendarFile(trial, now = Date.now()) {
    const deadline = TC.cancelBy(trial);
    const cost = trial.price != null ? ` or pay ${TC.formatMoney({ amount: trial.price, symbol: trial.symbol })}` : "";
    return [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TrapCheck//EN", "BEGIN:VEVENT",
      `UID:${trial.id}@trapcheck`, `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(deadline - 30 * 60000)}`, `DTEND:${stamp(deadline)}`,
      `SUMMARY:${escape(`Cancel ${trial.name}${cost}`)}`,
      ...(trial.url ? [`URL:${trial.url}`] : []),
      ...["-P2D", "-P1D"].flatMap((trigger) => ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(`Cancel ${trial.name}`)}`, `TRIGGER:${trigger}`, "END:VALARM"]),
      "END:VEVENT", "END:VCALENDAR", "",
    ].map(fold).join("\r\n");
  }

  TC.calendarFile = calendarFile;
})();
