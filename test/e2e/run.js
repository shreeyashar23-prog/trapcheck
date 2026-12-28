// Loads the real extension in Chromium and uses it the way a shopper would.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { chromium } from "playwright";

const root = new URL("../../", import.meta.url).pathname;
const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });

const server = createServer(async (req, res) => {
  try {
    const name = basename(new URL(req.url, "http://x").pathname);
    res.setHeader("content-type", name.endsWith(".css") ? "text/css" : "text/html");
    res.end(await readFile(join(root, "test/e2e/pages", name)));
  } catch { res.statusCode = 404; res.end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}`;

// Chrome's permission prompt can't be clicked by a test, so this copy of the
// extension starts with the site access a person would grant from the popup.
async function launch({ allSites }) {
  const dir = await mkdtemp(join(tmpdir(), "trapcheck-"));
  for (const part of ["src", "icons"]) await cp(join(root, part), join(dir, part), { recursive: true });
  const manifest = JSON.parse(await readFile(join(root, "manifest.json")));
  manifest.host_permissions = allSites ? manifest.optional_host_permissions : ["http://localhost/*"];
  if (allSites) delete manifest.optional_host_permissions;
  await writeFile(join(dir, "manifest.json"), JSON.stringify(manifest));
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium", headless: true, reducedMotion: "reduce", viewport: { width: 1280, height: 800 }, deviceScaleFactor: shots ? 2 : 1,
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  return { context, worker, id: worker.url().split("/")[2] };
}

const steps = [];
const step = (name, run) => steps.push([name, run]);
const shot = async (page, name) => shots && page.screenshot({ path: join(shots, `${name}.png`) });
const cardShot = async (page, name) => {
  if (!shots) return;
  const hide = await page.addStyleTag({ content: "html,body{background:none!important}body{visibility:hidden!important}" });
  await card(page).screenshot({ path: join(shots, `${name}-card.png`), omitBackground: true });
  await hide.evaluate((el) => el.remove());
};

const auto = await launch({ allSites: true });
await auto.worker.evaluate(async () => {
  for (let i = 0; i < 50 && !(await chrome.scripting.getRegisteredContentScripts()).length; i++) await new Promise((r) => setTimeout(r, 100));
});
const open = async (path) => {
  const page = await auto.context.newPage();
  page.on("pageerror", (error) => { throw error; });
  await page.goto(`${base}/${path}`);
  return page;
};
const card = (page) => page.locator("#trapcheck-card .card");

step("flags three ticked extras and leaves the ordinary boxes alone", async () => {
  const page = await open("flight-checkout.html");
  await card(page).waitFor();
  assert.equal(await card(page).locator(".item").count(), 3);
  assert.equal(await page.locator("[data-trapcheck]").count(), 3);
  assert.match(await card(page).innerText(), /3 things were chosen for you/);
  assert.match(await card(page).innerText(), /\$34\.99/);
  await shot(page, "checkout");
  await cardShot(page, "checkout");
  await card(page).getByRole("button", { name: /Turn off: Add trip/ }).click();
  assert.equal(await page.locator("#insurance").isChecked(), false);
  assert.equal(await page.locator("#total").innerText(), "$293.50");
  const badge = await auto.worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true });
    return chrome.action.getBadgeText({ tabId: tab.id });
  });
  assert.equal(badge, "3");
  await page.close();
});

step("reads a trial, saves it and plans both reminders", async () => {
  const page = await open("streaming-trial.html");
  await card(page).waitFor();
  const text = await card(page).innerText();
  assert.match(text, /Free for 7 days/);
  assert.match(text, /\$16\.99/);
  assert.match(text, /24 hours/);
  assert.match(text, /\$203\.88/);
  await shot(page, "trial");
  await cardShot(page, "trial");
  await card(page).getByRole("button", { name: "Remind me" }).click();
  await card(page).getByText("Reminder set for").waitFor();
  const { trials, alarm } = await auto.worker.evaluate(async () => ({
    ...(await chrome.storage.local.get("trials")), alarm: await chrome.alarms.get("remind"),
  }));
  assert.equal(trials.length, 1);
  assert.equal(trials[0].name, "Reelhouse");
  assert.equal(trials[0].reminders.length, 2);
  assert.ok(Math.abs(alarm.scheduledTime - trials[0].reminders[0]) < 1000);
  await page.close();
});

step("shows a due reminder once, even if it is late", async () => {
  await auto.worker.evaluate(async () => {
    const { trials } = await chrome.storage.local.get("trials");
    trials[0].reminders[0] = Date.now() - 5000;
    await chrome.storage.local.set({ trials });
    await chrome.alarms.create("remind", { when: Date.now() + 1000 });
  });
  const result = await auto.worker.evaluate(async () => {
    let shown = {};
    for (let i = 0; i < 80 && !Object.keys(shown).length; i++) {
      await new Promise((r) => setTimeout(r, 100));
      shown = await chrome.notifications.getAll();
    }
    return { shown: Object.keys(shown), ...(await chrome.storage.local.get("trials")) };
  });
  assert.deepEqual(result.shown, [result.trials[0].id]);
  assert.equal(result.trials[0].reminders.length, 1);
});

step("popup lists the trial and records a cancellation", async () => {
  const page = await auto.context.newPage();
  await page.setViewportSize({ width: 368, height: 600 });
  await page.goto(`chrome-extension://${auto.id}/src/popup/popup.html`);
  await page.getByText("Reelhouse").waitFor();
  assert.equal(await page.locator("#auto").isChecked(), true);
  await page.getByText("Reelhouse").click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Add to calendar/ }).click()]);
  assert.equal(file.suggestedFilename(), "cancel-reelhouse.ics");
  await page.getByRole("button", { name: /I cancelled/ }).click();
  await page.getByText("You've avoided $16.99").waitFor();
  assert.equal(await auto.worker.evaluate(async () => (await chrome.alarms.get("remind")) ?? null), null);
  await page.close();
});

const items = () => auto.worker.evaluate(async () => (await chrome.storage.local.get({ trials: [] })).trials);
const popup = async () => {
  const page = await auto.context.newPage();
  await page.setViewportSize({ width: 368, height: 600 });
  await page.goto(`chrome-extension://${auto.id}/src/popup/popup.html`);
  return page;
};

step("reads a subscription from its account page and tracks it in one click", async () => {
  const page = await open("streaming-account.html");
  await card(page).waitFor();
  const text = await card(page).innerText();
  assert.match(text, /You pay \$6\.39 a month/);
  assert.match(text, /\$76\.68/);
  await shot(page, "account");
  await cardShot(page, "account");
  await card(page).getByRole("button", { name: "Track it" }).click();
  await card(page).getByText("Reminder set for").waitFor();
  await shot(page, "account-saved");
  const saved = (await items()).find((t) => t.name === "Tunebox");
  assert.equal(saved.kind, "subscription");
  assert.equal(saved.reminders.length, 1);
  await page.reload();
  await page.waitForTimeout(2000);
  assert.equal(await card(page).count(), 0); // already tracked, so stay quiet
  await page.close();
});

step("says so when you already pay for the site you're signing up to", async () => {
  const page = await open("streaming-trial.html");
  await card(page).getByText("You already pay for Tunebox").waitFor();
  await shot(page, "known");
  await cardShot(page, "known");
  await page.close();
  await auto.worker.evaluate(async () => {
    const { trials } = await chrome.storage.local.get("trials");
    for (const t of trials) t.url = "https://tunebox.example/account";
    await chrome.storage.local.set({ trials });
  });
});

step("picks up a trial that is already running, on a site with strict security rules", async () => {
  const page = await open("trial-account.html");
  await card(page).waitFor();
  assert.match(await card(page).innerText(), /Your free trial ends/);
  assert.notEqual(await card(page).locator("header").evaluate((el) => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)");
  await shot(page, "running-trial");
  await card(page).getByRole("button", { name: "Change details" }).click();
  await card(page).getByLabel("Price").fill("15");
  assert.match(await card(page).innerText(), /\$180\.00/);
  await card(page).getByRole("button", { name: "Remind me" }).click();
  await card(page).getByText("Reminder set for").waitFor();
  const saved = (await items()).find((t) => t.name === "Inkwell");
  assert.deepEqual([saved.kind, saved.price], ["trial", 15]);
  await page.close();
});

step("adds one by hand and totals the monthly cost", async () => {
  const page = await popup();
  await page.click("#add");
  await shot(page, "popup-add");
  await page.getByLabel("Subscription").check();
  await page.getByLabel("Name").fill("Cloud storage");
  const date = new Date(Date.now() + 40 * 86400000);
  await page.getByLabel("When is the next charge?").fill(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`);
  await page.getByLabel("Price").fill("120");
  await page.getByLabel("How often").selectOption("year");
  await page.getByRole("button", { name: "Save and remind me" }).click();
  await page.getByText("Cloud storage").waitFor();
  assert.equal(await page.locator("#amount").innerText(), "$16.39");
  await shot(page, "popup");
  await page.close();
});

step("moves a subscription to its next charge, and turns a kept trial into one", async () => {
  const before = await items();
  await auto.worker.evaluate(async () => {
    const { trials } = await chrome.storage.local.get("trials");
    for (const t of trials.filter((x) => x.status === "active")) {
      t.endsAt = t.firstCharge = Date.now() - 3600000;
      t.reminders = [];
    }
    await chrome.storage.local.set({ trials });
    await chrome.alarms.create("remind", { when: Date.now() + 500 });
  });
  await new Promise((r) => setTimeout(r, 3500));
  const tunebox = (await items()).find((t) => t.name === "Tunebox");
  assert.ok(tunebox.endsAt > Date.now() + 26 * 86400000);
  assert.equal(tunebox.reminders.length, 1);
  assert.equal((await items()).length, before.length);
  const page = await popup();
  await page.getByText("Trial ended. Did you keep it?").waitFor();
  await page.getByRole("button", { name: "I kept it" }).click();
  await page.getByText("Trial ended").waitFor({ state: "detached" });
  assert.equal((await items()).find((t) => t.name === "Inkwell").kind, "subscription");
  await page.close();
});

step("stays quiet on a fair checkout", async () => {
  const page = await open("clean-checkout.html");
  await page.waitForTimeout(2500);
  assert.equal(await card(page).count(), 0);
  await page.close();
});

step("follows a checkout that never reloads, and admits when a box ticks itself again", async () => {
  const page = await open("app-checkout.html");
  await page.click("#next");
  await page.check("#mine"); // the shopper's own choice must not be flagged
  await card(page).waitFor();
  assert.equal(await card(page).locator(".item").count(), 2);
  await card(page).getByRole("button", { name: /Turn off: Subscribe/ }).click();
  assert.equal(await page.locator("#once").getAttribute("aria-checked"), "true");
  await card(page).getByRole("button", { name: /Turn off: Add gift/ }).click();
  await card(page).getByText("Still on").waitFor();
  await page.close();
});

step("without site access, checks only when asked", async () => {
  const manual = await launch({ allSites: false });
  const page = await manual.context.newPage();
  await page.goto(`${base}/clean-checkout.html`);
  await page.waitForTimeout(2000);
  assert.equal(await card(page).count(), 0);
  const popup = await manual.context.newPage();
  await popup.goto(`chrome-extension://${manual.id}/src/popup/popup.html`);
  assert.equal(await popup.locator("#auto").isChecked(), false);
  const check = () => popup.evaluate(async (url) => {
    const [tab] = await chrome.tabs.query({ url: `${url}/*` });
    return chrome.runtime.sendMessage({ type: "check-tab", tabId: tab.id });
  }, "http://localhost");
  assert.deepEqual(await check(), { ok: true });
  await check(); // a second click must not add a second card
  assert.equal(await card(page).count(), 1);
  assert.match(await card(page).innerText(), /Nothing found on this page/);
  await manual.context.close();
});

let failed = 0;
for (const [name, run] of steps) {
  try { await run(); console.log(`✓ ${name}`); }
  catch (error) { failed++; console.log(`✗ ${name}\n  ${error.stack}`); }
}
await auto.context.close();
server.close();
process.exit(failed ? 1 : 0);
