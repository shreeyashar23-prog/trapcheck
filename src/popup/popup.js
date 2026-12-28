const TC = globalThis.TrapCheck;
const ALL_SITES = { origins: ["https://*/*", "http://*/*"] };
const $ = (id) => document.getElementById(id);
const DAY = 86400000;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

const send = (message) => chrome.runtime.sendMessage(message);
const cost = (item) => TC.formatMoney({ amount: item.price, symbol: item.symbol });
const isTrial = (item) => item.kind !== "subscription"; // 0.1 saved no kind

$("check").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const result = await send({ type: "check-tab", tabId: tab.id });
  if (result.error) $("message").textContent = result.error;
  else window.close();
});

// ---- The list ----

const startOfDay = (time) => new Date(time).setHours(0, 0, 0, 0);
const daysUntil = (time) => Math.round((startOfDay(time) - startOfDay(Date.now())) / DAY);
const inDays = (days) => (days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);

function whenText(item) {
  if (item.endsAt < Date.now()) return "Trial ended. Did you keep it?";
  if (!isTrial(item)) return `Renews ${inDays(daysUntil(item.endsAt))}`;
  const days = daysUntil(TC.cancelBy(item));
  if (days <= 1) return `Free trial, cancel ${days <= 0 ? "today" : "by tomorrow"}`;
  return `Free trial, ${days} days left to cancel`;
}

const open = new Set(); // which rows are expanded, kept when the list redraws

function row(item) {
  const act = (label, message) => el("button", {
    className: "quiet", ariaLabel: `${label}: ${item.name}`,
    onclick: typeof message === "function" ? message : () => send({ id: item.id, ...message }),
  }, label);
  const ended = item.endsAt < Date.now();
  const date = new Date(isTrial(item) ? TC.cancelBy(item) : item.endsAt);
  const soon = isTrial(item) && TC.cancelBy(item) - Date.now() < 3 * DAY;

  const details = el("details", { open: open.has(item.id) || ended },
    el("summary", {},
      el("span", { className: "leaf" },
        el("i", {}, date.toLocaleDateString("en-CA", { month: "short" }).replace(".", "")), el("b", {}, String(date.getDate()))),
      el("span", {}, el("span", { className: "name" }, item.name), el("span", { className: "when" }, whenText(item))),
      el("span", { className: "price" }, item.price == null ? "Price?" : cost(item), item.period && el("small", {}, `every ${item.period}`))),
    el("div", { className: "actions" },
      ended && act("I kept it", { type: "keep-item" }),
      act("I cancelled it", { type: "set-status", status: "cancelled" }),
      item.url && act("Open site", { type: "open-site" }),
      !ended && act("Add to calendar", () => download(item)),
      !ended && !isTrial(item) && act(item.remind ? "Stop reminders" : "Remind me", { type: "set-remind", remind: !item.remind }),
      act("Remove", { type: "remove-item" })));
  details.addEventListener("toggle", () => (details.open ? open.add(item.id) : open.delete(item.id)));
  return el("li", { className: soon ? "soon" : "" }, details);
}

function download(item) {
  const url = URL.createObjectURL(new Blob([TC.calendarFile(item)], { type: "text/calendar" }));
  el("a", { href: url, download: `cancel-${item.name.replace(/[^\w-]+/g, "-").toLowerCase()}.ics` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Different currencies are never added together.
function sum(items, amountOf) {
  const sums = new Map();
  for (const item of items) {
    const amount = amountOf(item);
    if (amount) sums.set(item.symbol, (sums.get(item.symbol) ?? 0) + amount);
  }
  return [...sums].map(([symbol, amount]) => TC.formatMoney({ amount, symbol })).join(" + ");
}

async function render() {
  const { trials: items } = await chrome.storage.local.get({ trials: [] });
  const active = items.filter((t) => t.status === "active").sort((a, b) => a.endsAt - b.endsAt);
  const paying = active.filter((t) => !isTrial(t));
  const running = active.filter((t) => isTrial(t) && t.endsAt > Date.now());

  const monthly = sum(paying, (t) => TC.yearlyCost(t) / 12);
  const trials = sum(running, (t) => t.price);
  const adding = !$("add-form").hidden;
  $("total").hidden = adding || (!monthly && !trials);
  $("check").hidden = $("items").hidden = adding;
  $("amount").textContent = monthly || trials;
  $("total-text").textContent = monthly
    ? `a month, or ${sum(paying, TC.yearlyCost)} a year${trials ? `. Free trials add ${trials} if you keep them.` : ""}`
    : "in charges coming up if you forget to cancel";
  $("empty").hidden = adding || active.length > 0;
  $("items").replaceChildren(...active.map(row));

  const avoided = sum(items.filter((t) => t.status === "cancelled"), (t) => t.price);
  $("saved").hidden = adding || !avoided;
  $("saved").textContent = `You've avoided ${avoided} by cancelling in time.`;
  $("auto").checked = await chrome.permissions.contains(ALL_SITES);
}

// ---- Adding one by hand ----

const form = $("add-form");
const tomorrow = new Date(Date.now() + DAY);
form.date.min = [tomorrow.getFullYear(), String(tomorrow.getMonth() + 1).padStart(2, "0"), String(tomorrow.getDate()).padStart(2, "0")].join("-");

function toggleForm(show) {
  form.hidden = !show;
  $("add").ariaExpanded = String(show);
  $("add").textContent = show ? "Cancel" : "Add";
  $("add-error").textContent = "";
  if (show) form.elements.name.focus();
  else form.reset();
  labelDate();
}

const labelDate = () => {
  $("date-label").textContent = form.kind.value === "trial" ? "When does the trial end?" : "When is the next charge?";
};

$("add").addEventListener("click", () => { toggleForm(form.hidden); render(); });
form.addEventListener("change", labelDate);
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const [y, m, d] = form.date.value.split("-").map(Number);
  const result = await send({
    type: "save-item",
    item: {
      kind: form.kind.value, name: form.elements.name.value, endsAt: new Date(y, m - 1, d, 9).getTime(),
      price: form.price.value === "" ? null : Number(form.price.value), period: form.period.value, symbol: "$",
    },
  });
  if (result.error) $("add-error").textContent = result.error;
  else { toggleForm(false); render(); }
});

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
