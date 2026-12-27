const TC = globalThis.TrapCheck;
const ALL_SITES = { origins: ["https://*/*", "http://*/*"] };
const $ = (id) => document.getElementById(id);
const DAY = 86400000;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

$("check").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const result = await chrome.runtime.sendMessage({ type: "check-tab", tabId: tab.id });
  if (result.error) $("message").textContent = result.error;
  else window.close();
});

function whenText(trial) {
  const days = Math.floor((startOfDay(TC.cancelBy(trial)) - startOfDay(Date.now())) / DAY + 0.5);
  const date = new Date(TC.cancelBy(trial)).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
  if (trial.endsAt < Date.now()) return `Trial ended ${date}`;
  if (days <= 0) return "Cancel today";
  return days === 1 ? "Cancel by tomorrow" : `Cancel by ${date}, ${days} days left`;
}
const startOfDay = (time) => new Date(time).setHours(0, 0, 0, 0);

function row(trial) {
  const act = (label, run) => el("button", { onclick: run, ariaLabel: `${label}: ${trial.name}` }, label);
  const soon = TC.cancelBy(trial) - Date.now() < 3 * DAY;
  const price = trial.price == null ? "Price unknown"
    : `${TC.formatMoney({ amount: trial.price, symbol: trial.symbol })}${trial.period ? ` / ${trial.period}` : ""}`;
  return el("li", {},
    el("div", { className: "line" }, el("strong", {}, trial.name), el("span", { className: "price" }, price)),
    el("span", { className: soon ? "when soon" : "when" }, whenText(trial)),
    el("div", { className: "actions" },
      trial.url && act("Open site", () => send({ type: "open-site", id: trial.id })),
      act("I cancelled", () => send({ type: "set-status", id: trial.id, status: "cancelled" })),
      trial.endsAt > Date.now() && act("Add to calendar", () => download(trial)),
      act("Remove", () => send({ type: "remove-trial", id: trial.id }))));
}

const send = (message) => chrome.runtime.sendMessage(message);

function download(trial) {
  const url = URL.createObjectURL(new Blob([TC.calendarFile(trial)], { type: "text/calendar" }));
  el("a", { href: url, download: `cancel-${trial.name.replace(/[^\w-]+/g, "-").toLowerCase()}.ics` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Different currencies are never added together.
function totals(trials) {
  const sums = new Map();
  for (const trial of trials) if (trial.price) sums.set(trial.symbol, (sums.get(trial.symbol) ?? 0) + trial.price);
  return [...sums].map(([symbol, amount]) => TC.formatMoney({ amount, symbol })).join(" + ");
}

async function render() {
  const { trials } = await chrome.storage.local.get({ trials: [] });
  const active = trials.filter((t) => t.status === "active").sort((a, b) => a.endsAt - b.endsAt);
  const upcoming = totals(active.filter((t) => t.endsAt > Date.now()));
  $("due").textContent = !active.length ? "None yet. When you sign up for one, TrapCheck can remind you to cancel."
    : upcoming ? `${upcoming} in first charges coming up.` : "";
  $("trials").replaceChildren(...active.map(row));
  const avoided = totals(trials.filter((t) => t.status === "cancelled"));
  $("saved").replaceChildren(...(avoided ? ["Charges avoided so far: ", el("b", {}, avoided)] : []));
  $("auto").checked = await chrome.permissions.contains(ALL_SITES);
}

$("auto").addEventListener("change", async (event) => {
  // The background script reacts to the permission itself, because Chrome can
  // close this popup while it asks.
  try {
    if (event.target.checked) await chrome.permissions.request(ALL_SITES);
    else await chrome.permissions.remove(ALL_SITES);
  } finally {
    render();
  }
});

chrome.storage.onChanged.addListener(render);
render();
