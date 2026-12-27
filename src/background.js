import "./detect/money.js";
import "./detect/dates.js";

const TC = globalThis.TrapCheck;
const ALL_SITES = { origins: ["https://*/*", "http://*/*"] };
const CONTENT = [
  "src/detect/money.js", "src/detect/dates.js", "src/detect/trial.js", "src/detect/options.js",
  "src/content/page.js", "src/content/card.js", "src/content/main.js",
];

// ---- Checking pages ----

// "Check every checkout" is simply whether Chrome has granted access to all
// sites, so turning it off in Chrome's own settings works too.
async function syncAutomatic() {
  const allowed = await chrome.permissions.contains(ALL_SITES);
  const registered = (await chrome.scripting.getRegisteredContentScripts({ ids: ["auto"] })).length > 0;
  if (allowed && !registered) {
    await chrome.scripting.registerContentScripts([{
      id: "auto", matches: ALL_SITES.origins, js: [...CONTENT, "src/content/run-always.js"], runAt: "document_idle",
    }]);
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

// ---- Trials ----

const loadTrials = async () => (await chrome.storage.local.get({ trials: [] })).trials;

// Changes run one after another so two tabs can't overwrite each other.
let queue = Promise.resolve();
function updateTrials(change) {
  const run = queue.then(async () => {
    const trials = await loadTrials();
    const result = change(trials);
    await chrome.storage.local.set({ trials });
    await scheduleNext(trials);
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

function saveTrial(input) {
  const now = Date.now();
  const trial = {
    id: crypto.randomUUID(),
    name: String(input.name ?? "").slice(0, 60),
    url: /^https?:\/\//.test(input.url) ? input.url : null,
    endsAt: Number(input.endsAt),
    price: Number.isFinite(input.price) && input.price >= 0 ? input.price : null,
    period: ["week", "4 weeks", "month", "year"].includes(input.period) ? input.period : null,
    symbol: String(input.symbol ?? "$").slice(0, 4),
    noticeHours: Number(input.noticeHours) || 0,
    status: "active",
  };
  if (!trial.name) return { error: "Add a name so you know what the reminder is for." };
  if (!(trial.endsAt > now)) return { error: "Pick a date in the future." };
  trial.reminders = TC.reminderTimes(trial, now);
  if (!trial.reminders.length) return { error: "The page's cancel deadline has already passed for that date." };
  return updateTrials((trials) => {
    // Signing up twice for the same thing replaces the old reminder.
    const same = trials.findIndex((t) => t.status === "active" && t.url === trial.url && t.name === trial.name);
    if (same >= 0) trials.splice(same, 1);
    trials.push(trial);
    return { reminders: trial.reminders };
  });
}

// ---- Reminders ----

async function scheduleNext(trials) {
  const times = trials.filter((t) => t.status === "active").flatMap((t) => t.reminders);
  if (times.length) await chrome.alarms.create("remind", { when: Math.max(Date.now() + 1000, Math.min(...times)) });
  else await chrome.alarms.clear("remind");
}

// Storage is the source of truth: every reminder that has come due is shown
// once, even if Chrome was closed at the time.
function showDueReminders() {
  return updateTrials((trials) => {
    const now = Date.now();
    for (const trial of trials) {
      if (trial.status !== "active" || !trial.reminders.some((time) => time <= now)) continue;
      trial.reminders = trial.reminders.filter((time) => time > now);
      chrome.notifications.create(trial.id, reminderFor(trial, now));
    }
  });
}

function reminderFor(trial, now) {
  const date = new Date(TC.cancelBy(trial)).toLocaleString("en-CA", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
  const cost = trial.price != null ? TC.formatMoney({ amount: trial.price, symbol: trial.symbol }) : "the full price";
  const over = trial.endsAt <= now;
  return {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/128.png"),
    title: over ? `${trial.name} trial has ended` : `${trial.name} is about to charge you`,
    message: over ? `You may have been charged ${cost}. If you didn't want it, cancel now and ask for a refund.`
      : `Cancel by ${date} or you'll pay ${cost}${trial.period ? ` every ${trial.period}` : ""}.`,
    buttons: [{ title: "Open the site" }, { title: "I cancelled it" }],
    requireInteraction: true,
  };
}

const setStatus = (id, status) => updateTrials((trials) => {
  const trial = trials.find((t) => t.id === id);
  if (trial) trial.status = status;
});

async function openSite(id) {
  const trial = (await loadTrials()).find((t) => t.id === id);
  if (trial?.url) await chrome.tabs.create({ url: new URL(trial.url).origin });
}

// ---- Events ----

const HANDLERS = {
  "save-trial": ({ trial }) => saveTrial(trial),
  "check-tab": ({ tabId }) => checkTab(tabId),
  "set-status": ({ id, status }) => setStatus(id, status),
  "remove-trial": ({ id }) => updateTrials((trials) => {
    const index = trials.findIndex((t) => t.id === id);
    if (index >= 0) trials.splice(index, 1);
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

chrome.alarms.onAlarm.addListener(showDueReminders);
chrome.runtime.onInstalled.addListener(() => { syncAutomatic(); showDueReminders(); });
chrome.runtime.onStartup.addListener(() => { syncAutomatic(); showDueReminders(); });
chrome.permissions.onAdded.addListener(syncAutomatic);
chrome.permissions.onRemoved.addListener(syncAutomatic);

chrome.notifications.onClicked.addListener((id) => { openSite(id); chrome.notifications.clear(id); });
chrome.notifications.onButtonClicked.addListener((id, button) => {
  if (button === 0) openSite(id);
  else setStatus(id, "cancelled");
  chrome.notifications.clear(id);
});
