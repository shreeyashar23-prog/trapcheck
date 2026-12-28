// Reading and printing prices. Loaded as a plain script so that content
// scripts, the popup, the service worker and the tests can all share it.
(() => {
  const TC = (globalThis.TrapCheck ??= {});

  const AMOUNT = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d{2})?|\d{1,6}(?:[.,]\d{2})?(?!\d)`;
  const SYMBOL = String.raw`(?:US|CA|AU|NZ|HK|C|A)?\$|£|€|₹`;
  const CODE = "CAD|USD|EUR|GBP|AUD|INR";
  // "$9.99", "CA$ 9.99", "9,99 €" or "9.99 CAD"
  const MONEY = String.raw`(?:(?:${SYMBOL})\s?(?:${AMOUNT})|(?:${AMOUNT})\s?(?:€|(?:${CODE})\b))`;
  const PERIOD = String.raw`(?:\s?(?:${CODE})\b)?\s*(?:(?:\/|\bper\b|\ba\b|\beach\b|\bevery\b)\s*(?:4\s+weeks|four\s+weeks|month|mo|year|yr|annum|week|wk)\b|\b(?:monthly|annually|yearly|weekly)\b)`;

  function parseMoney(text) {
    const match = new RegExp(MONEY).exec(text);
    if (!match) return null;
    const raw = match[0];
    let digits = raw.match(new RegExp(AMOUNT))[0];
    digits = /,\d{2}$/.test(digits) ? digits.replace(",", ".") : digits.replaceAll(",", "");
    const symbol = raw.match(new RegExp(SYMBOL))?.[0];
    const code = raw.match(new RegExp(CODE))?.[0];
    return { amount: Number(digits), symbol: symbol ?? `${code} ` };
  }

  function parsePeriod(text) {
    if (/\b(?:4|four)\s+weeks\b/i.test(text)) return "4 weeks";
    if (/\b(?:month|mo|monthly)\b/i.test(text)) return "month";
    if (/\b(?:year|yr|annum|annually|yearly)\b/i.test(text)) return "year";
    if (/\b(?:week|wk|weekly)\b/i.test(text)) return "week";
    return null;
  }

  function formatMoney({ amount, symbol = "$" }) {
    const digits = amount.toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${symbol}${digits}`;
  }

  // "secure.hbo.com" and "www.hbo.com" are the same company. "bbc.co.uk" keeps
  // three parts.
  function baseDomain(host) {
    const parts = host.toLowerCase().split(".");
    const size = /^(?:co|com|net|org|gov|ac|edu|gc)$/.test(parts.at(-2)) && parts.length > 2 ? 3 : 2;
    return parts.slice(-size).join(".");
  }

  Object.assign(TC, { baseDomain, MONEY, PERIOD, parseMoney, parsePeriod, formatMoney });
})();
