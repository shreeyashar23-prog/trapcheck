// Decides whether an option that is already switched on is one a shopper
// would want to know about.
(() => {
  const TC = (globalThis.TrapCheck ??= {});
  const { MONEY, parseMoney } = TC;

  // Ticked for the shopper's own convenience, or needed to buy at all.
  const HARMLESS = /remember (?:me|this)|stay signed in|keep me (?:signed|logged) in|same as (?:my )?(?:shipping|billing|delivery)|use (?:this|my) (?:shipping|billing|delivery)|billing address|i (?:have read|agree|accept)|terms (?:and|&|of)|privacy policy/i;

  // "I do not want offers" being ticked protects the shopper.
  const OPTED_OUT = /\b(?:no,? thanks|no thank you|none|do not|don't|without|not? (?:interested|add|now)|decline|opt[\s-]out|one[\s-]time|not required)\b/i;
  // ...unless it says "untick if you do not want offers".
  const UNTICK_IF = /\b(?:un-?tick|un-?check|de-?select|clear)\b[^.]{0,30}\bif\b/i;

  const KINDS = [
    ["recurring", /subscribe\s*(?:&|and|\+)\s*save|auto[\s-]?(?:renew|ship|deliver|refill|replenish)|deliver(?:ed|y)? every|repeat (?:order|delivery)|(?:start|include|add|begin)[^.]{0,30}\b(?:membership|subscription|trial)\b|renews? (?:automatically|at|every)/i],
    ["donation", /\bdonat|\bcharity|round (?:up|my)|carbon|offset|plant a tree/i],
    ["tip", /\btips?\b|gratuit/i],
    ["marketing", /newsletter|(?:email|e-mail|text|sms|send|contact|call)[^.]{0,50}(?:offers?|deals?|news|updates|promotion|marketing|discounts)|(?:offers?|deals?|promotions?|marketing)[^.]{0,40}(?:email|e-mail|text|sms|messages?)|(?:receive|get|want)[^.]{0,30}(?:offers|deals|promotions)/i],
    ["sharing", /shar(?:e|ing)[^.]{0,40}(?:partners|third[\s-]part|data|information|details)/i],
    ["addon", /insur|protect|warrant|\bcover(?:age)?\b|guarantee|\bcare\+?(?= plan|\b.{0,20}[$£€])|priority|express|gift|support|fast[\s-]?track|\bseat|\bbag(?:gage)?s?\b|upgrade|\badd\b|extra|premium|assistance|flexib/i],
  ];

  const TITLES = {
    recurring: "Repeat charge",
    donation: "Donation",
    tip: "Tip",
    marketing: "Marketing messages",
    sharing: "Shares your details",
    addon: "Paid extra",
  };

  /**
   * @param {{label: string, row?: string, alternatives?: string[]}} option
   *   label: the option's own words. row: its line on the page, where the
   *   price often sits. alternatives: other choices in the same radio group.
   */
  function judgeOption({ label, row = "", alternatives = null }) {
    const text = label.replace(/\s+/g, " ").trim();
    const price = priceIn(text) ?? priceIn(row);
    const costsMoney = price?.amount > 0;
    if (!text) return null;
    if (OPTED_OUT.test(text) && !UNTICK_IF.test(text)) return null;

    const kind = KINDS.find(([, pattern]) => pattern.test(text))?.[0]
      ?? (costsMoney ? KINDS.find(([, pattern]) => pattern.test(row))?.[0] : null);
    if (!kind) return null;
    if (HARMLESS.test(text) && !["recurring", "marketing", "sharing"].includes(kind)) return null;
    // Extras only matter when they cost something. "Gift receipt, free" is fine.
    if (kind === "addon" && !costsMoney) return null;
    // A radio group always has something selected, so it is only a nudge if
    // the page also offers a way to say no.
    if (alternatives && !alternatives.some(isWayOut)) return null;

    return { kind, title: TITLES[kind], label: text.slice(0, 140), price: costsMoney ? price : null };
  }

  const isWayOut = (text) => OPTED_OUT.test(text) || /^\s*(?:no|0%|other)\b|\bone[\s-]time\b/i.test(text);

  function priceIn(text) {
    // "Protect your $900 phone for $12" costs $12, and "save $5" costs nothing.
    const spent = text.replace(new RegExp(String.raw`(?:save|worth|up to|your|cover(?:s|age)?(?: of)?)\s+(?:${MONEY})`, "gi"), "");
    return parseMoney(spent);
  }

  Object.assign(TC, { judgeOption, isWayOut });
})();
