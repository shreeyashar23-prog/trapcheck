import test from "node:test";
import assert from "node:assert/strict";
import TC from "./load.js";

const NOW = new Date(2026, 11, 28, 12).getTime();
const find = (text) => TC.findSubscription(text, NOW);
const day = (time) => new Date(time).toDateString();

test("reads a subscription that renews", () => {
  const found = find("Your plan\nPremium Student\n$6.39/month\nYour next bill is for $6.39 on January 14, 2027.\nChange plan\nCancel subscription");
  assert.equal(found.state, "renews");
  assert.equal(day(found.endsAt), "Thu Jan 14 2027");
  assert.deepEqual([found.price.amount, found.price.period], [6.39, "month"]);
});

test("reads labels and values on separate lines", () => {
  const found = find("Current plan\nPro\nBilled annually\nNext billing date\n3 March 2027\nAmount\n€120.00\nPayment history");
  assert.equal(day(found.endsAt), "Wed Mar 03 2027");
  assert.deepEqual([found.price.amount, found.price.period], [120, "year"]);
});

test("reads a trial that is already running", () => {
  const dated = find("Your free trial ends on Jan 4. After that you'll pay $16.99/month.\nCancel trial");
  assert.equal(dated.state, "trial");
  assert.equal(day(dated.endsAt), "Mon Jan 04 2027");
  assert.equal(dated.price.amount, 16.99);
  for (const text of ["5 days left in your free trial", "Your trial ends in 5 days", "Pro trial: 5 days remaining"]) {
    assert.equal(day(find(text).endsAt), "Sat Jan 02 2027", text);
  }
});

test("notices one that is already cancelled", () => {
  assert.equal(find("Current plan: Pro\nYour subscription ends on January 20, 2027. Resume plan").state, "ending");
});

test("a sign-up page is not an account page", () => {
  for (const text of [
    "Start your 7-day free trial. You will be charged $9.99/month on January 20, 2027. Cancel anytime.",
    "Free for 7 days, then $16.99/month. You can cancel your subscription at any time.",
    "Your subscription will begin automatically after your free trial unless you cancel before the trial ends.",
    "How do I cancel my subscription? Go to settings.", "Offer ends January 6, 2027. $5/month.",
  ]) assert.equal(find(text), null, text);
});

test("ignores card expiry dates and ambiguous dates", () => {
  assert.equal(find("Current plan\nChange plan\nCard expires 01/28/2030"), null);
  assert.equal(find("Next billing date 03/04/27\nCurrent plan $5/month").endsAt, null);
  assert.equal(day(find("Next billing date 01/14/27\nCurrent plan $5/month").endsAt), "Thu Jan 14 2027");
});
