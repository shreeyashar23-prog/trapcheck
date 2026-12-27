import test from "node:test";
import assert from "node:assert/strict";
import TC from "./load.js";

const NOW = new Date(2027, 0, 5, 12).getTime();
const find = (text) => TC.findTrial(text, NOW);

test("reads length, price and renewal", () => {
  const trial = find("Free for 7 days, then CA$14.99 per month. Cancel anytime.");
  assert.deepEqual(trial.duration, { n: 7, unit: "day" });
  assert.equal(trial.price.amount, 14.99);
  assert.equal(trial.price.symbol, "CA$");
  assert.ok(trial.price.stated && trial.renews);
});

test("reads a cheap intro that turns into a high price", () => {
  const trial = find("Full access: $1.00 for 7 days, then $39.95 every 4 weeks until you cancel.");
  assert.equal(trial.intro.amount, 1);
  assert.equal(trial.price.amount, 39.95);
  assert.equal(trial.price.period, "4 weeks");
});

test("reads a discount that runs out", () => {
  const trial = find("$3.75/mo for 2 mo then $12.99/mo after");
  assert.deepEqual(trial.duration, { n: 2, unit: "month" });
  assert.deepEqual([trial.intro.amount, trial.intro.period, trial.price.amount], [3.75, "month", 12.99]);
});

test("prefers a stated charge date over counting days", () => {
  const trial = find("Start your 7-day free trial. You will be charged $9.99/month on January 20, 2027.");
  assert.equal(new Date(trial.endsAt).getDate(), 20);
});

test("reads European prices", () => {
  assert.equal(find("30 days free, then 1 month 9,99 € per month").price.amount, 9.99);
});

test("ignores things that only sound like trials", () => {
  for (const text of [
    "Free 2-day shipping on all orders", "30 days free returns", "30-day money-back guarantee",
    "Free delivery within 3 days", "0% interest free for 12 months financing", "Buy now for $20 a month",
    "Sorry, we don't offer a free trial", "$5 off for 2 weeks", "Sugar-free gum, 3 pack",
  ]) assert.equal(find(text), null, text);
});

test("says when the price after the trial is missing", () => {
  assert.equal(find("Start your 14-day free trial today").price, null);
});

test("notices when no card is needed and when notice is required", () => {
  assert.ok(find("14-day free trial. No credit card required.").noCard);
  assert.equal(find("7-day free trial. Cancel at least 24 hours before the trial ends.").noticeHours, 24);
});
