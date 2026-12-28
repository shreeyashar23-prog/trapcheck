import "./detect/money.js";
import "./detect/dates.js";

const TC = globalThis.TrapCheck;
const ALL_SITES = { origins: ["https://*/*", "http://*/*"] };
const CONTENT = [
  "src/detect/money.js", "src/detect/dates.js", "src/detect/trial.js",
  "src/detect/subscription.js", "src/detect/options.js",
  "src/content/page.js", "src/content/card.js", "src/content/main.js",
];

// ---- Checking pages ----

// "Check every checkout" is simply whether Chrome has granted access to all
// sites, so turning it off in Chrome's own settings works too.
async function syncAutomatic() {
  const allowed = await chrome.permissions.contains(ALL_SITES);
  const registered = (await chrome.scripting.getRegisteredContentScripts({ ids: ["auto"] })).length > 0;
  if (allowed) {
    const script = { id: "auto", matches: ALL_SITES.origins, js: [...CONTENT, "src/content/run-always.js"], runAt: "document_idle" };
    // Updating matters after an upgrade, when the list of files can change.
    await chrome.scripting[registered ? "updateContentScripts" : "registerContentScripts"]([script]);
  } else if (!allowed && registered) {
    await chrome.scripting.unregisterContentScripts({ ids: ["auto"] });
  }
}

async function checkTab(tabId) {
  try {
    const target = { tabId };
    const [{ result: loaded }] = await chrome.scripting.executeScript({ target, func: () => Boolean(globalThis.TrapCheck?.check) });
    await chrome.scripting.executeScript({ target, files: [...(loaded ? [] : CONTENT), "src/content/run-once.js"] });
    return { ok: true };
  } catch {
    return { error: "Chrome doesn't let extensions read this page." };
  }
}

// ---- Trials and subscriptions ----

// Version 0.1 only had trials, so the list is still stored under that name.
const loadItems = async () => (await chrome.storage.local.get({ trials: [] })).trials;

// Changes run one after another so two tabs can't overwrite each other.
let queue = Promise.resolve();
function updateItems(change) {
  const run = queue.then(async () => {
    const items = await loadItems();
    const result = change(items);
    await chrome.storage.local.set({ trials: items });
    await scheduleNext(items);
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

function saveItem(input) {
  const now = Date.now();
  const item = {
    id: crypto.randomUUID(),
    kind: input.kind === "subscription" ? "subscription" : "trial",
    name: String(input.name ?? "").trim().slice(0, 60),
    url: /^https?:\/\//.test(input.url) ? input.url : null,
    endsAt: Number(input.endsAt),
    price: Number.isFinite(input.price) && input.price >= 0 ? input.price : null,
    period: ["week", "4 weeks", "month", "year"].includes(input.period) ? input.period : null,
    symbol: String(input.symbol ?? "$").slice(0, 4),
    noticeHours: Number(input.noticeHours) || 0,
    remind: true,
    status: "active",
  };
  if (!item.name) return { error: "Add a name so you know what the reminder is for." };
  if (!(item.endsAt > now)) return { error: "Pick a date in the future." };
  if (item.kind === "subscription" && !item.period) return { error: "Choose how often it charges." };
  item.firstCharge = item.endsAt;
  item.reminders = TC.reminderTimes(item, now);
  if (item.kind === "trial" && !item.reminders.length) return { error: "The page's cancel deadline has already passed for that date." };
  return updateItems((items) => {
    // Saving the same thing again replaces it.
    const same = items.findIndex((t) => t.status === "active" && (t.id === input.replaces || (t.url === item.url && t.name === item.name)));
    if (same >= 0) items.splice(same, 1);
    items.push(item);
    return { reminders: item.reminders };
  });
}

// Pages that take payments for many companies say nothing about which one.
const SHARED_SITES = new Set(["stripe.com", "paypal.com", "paddle.com", "chargebee.com", "apple.com", "google.com", "shopify.com"]);
const siteOf = (url) => (url ? TC.baseDomain(new URL(url).hostname) : null);

async function siteStatus(sender) {
  const site = siteOf(sender.tab?.url ?? sender.url);
  if (!site || SHARED_SITES.has(site)) return {};
  const { ignored } = await chrome.storage.local.get({ ignored: [] });
  const item = (await loadItems()).find((t) => t.status === "active" && siteOf(t.url) === site);
  return { item: item ?? null, ignored: ignored.includes(site) };
}

async function ignoreSite(sender) {
  const site = siteOf(sender.tab?.url ?? sender.url);
  const { ignored } = await chrome.storage.local.get({ ignored: [] });
  if (site && !ignored.includes(site)) await chrome.storage.local.set({ ignored: [...ignored, site].slice(-500) });
}

// ---- Reminders ----

async function scheduleNext(items) {
  const times = items.filter((t) => t.status === "active")
    .flatMap((t) => [...t.reminders, ...(t.kind === "subscription" ? [t.endsAt] : [])]);
  if (times.length) await chrome.alarms.create("remind", { when: Math.max(Date.now() + 1000, Math.min(...times)) });
  else await chrome.alarms.clear("remind");
}

// Storage is the source of truth: every reminder that has come due is shown
// once, even if Chrome was closed at the time.
function catchUp() {
  return updateItems((items) => {
    const now = Date.now();
    for (const item of items) {
      if (item.status !== "active") continue;
      const due = item.reminders.some((time) => time <= now);
      item.reminders = item.reminders.filter((time) => time > now);
      const charged = item.endsAt <= now;
      // A late reminder for a subscription that has already charged is noise.
      if (due && !(charged && item.kind === "subscription")) chrome.notifications.create(item.id, reminderFor(item, now));
      if (charged && item.kind === "subscription") moveToNextCharge(item, now);
    }
  });
}

function moveToNextCharge(item, now) {
  item.endsAt = TC.nextCharge(item, now);
  item.reminders = item.remind ? TC.reminderTimes(item, now) : [];
}

function reminderFor(item, now) {
  const date = new Date(TC.cancelBy(item)).toLocaleString("en-CA", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
  const cost = item.price != null ? TC.formatMoney({ amount: item.price, symbol: item.symbol }) : "the full price";
  const isTrial = item.kind !== "subscription";
  const over = item.endsAt <= now;
  return {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/128.png"),
    title: over ? `${item.name} trial has ended` : isTrial ? `${item.name} is about to charge you` : `${item.name} renews soon`,
    message: over ? `You may have been charged ${cost}. If you didn't want it, cancel now and ask for a refund.`
      : isTrial ? `Cancel by ${date} or you'll pay ${cost}${item.period ? ` every ${item.period}` : ""}.`
      : `You'll pay ${cost} again. Still using it? If not, cancel by ${date}.`,
    buttons: [{ title: "Open the site" }, { title: "I cancelled it" }],
    requireInteraction: true,
  };
}

const changeItem = (id, change) => updateItems((items) => {
  const item = items.find((t) => t.id === id);
  if (item) change(item);
});

const setStatus = (id, status) => changeItem(id, (item) => { item.status = status; });

const setRemind = (id, remind) => changeItem(id, (item) => {
  item.remind = Boolean(remind);
  item.reminders = item.remind ? TC.reminderTimes(item, Date.now()) : [];
});

// A trial that wasn't cancelled is a subscription from its first charge on.
const keepItem = (id) => changeItem(id, (item) => {
  item.kind = "subscription";
  item.period ??= "month";
  item.firstCharge ??= item.endsAt;
  item.remind = true;
  item.noticeHours = 0;
  moveToNextCharge(item, Date.now());
});

async function openSite(id) {
  const item = (await loadItems()).find((t) => t.id === id);
  if (item?.url) await chrome.tabs.create({ url: new URL(item.url).origin });
}

// ---- Events ----

const HANDLERS = {
  "save-item": ({ item }) => saveItem(item),
  "site-status": (_, sender) => siteStatus(sender),
  "ignore-site": (_, sender) => ignoreSite(sender),
  "set-remind": ({ id, remind }) => setRemind(id, remind),
  "keep-item": ({ id }) => keepItem(id),
  "check-tab": ({ tabId }) => checkTab(tabId),
  "set-status": ({ id, status }) => setStatus(id, status),
  "remove-item": ({ id }) => updateItems((items) => {
    const index = items.findIndex((t) => t.id === id);
    if (index >= 0) items.splice(index, 1);
  }),
  "open-site": ({ id }) => openSite(id),
  found: async ({ count }, sender) => {
    if (!sender.tab) return;
    await chrome.action.setBadgeBackgroundColor({ color: "#ffe14d", tabId: sender.tab.id });
    await chrome.action.setBadgeText({ text: count ? String(count) : "", tabId: sender.tab.id });
  },
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const handler = HANDLERS[message?.type];
  if (sender.id !== chrome.runtime.id || !handler) return;
  Promise.resolve(handler(message, sender)).then((result) => reply(result ?? {}), () => reply({ error: "Something went wrong. Try again." }));
  return true;
});

chrome.alarms.onAlarm.addListener(catchUp);
chrome.runtime.onInstalled.addListener(() => { syncAutomatic(); catchUp(); });
chrome.runtime.onStartup.addListener(() => { syncAutomatic(); catchUp(); });
chrome.permissions.onAdded.addListener(syncAutomatic);
chrome.permissions.onRemoved.addListener(syncAutomatic);

chrome.notifications.onClicked.addListener((id) => { openSite(id); chrome.notifications.clear(id); });
chrome.notifications.onButtonClicked.addListener((id, button) => {
  if (button === 0) openSite(id);
  else setStatus(id, "cancelled");
  chrome.notifications.clear(id);
});
