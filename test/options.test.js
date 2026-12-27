import test from "node:test";
import assert from "node:assert/strict";
import TC from "./load.js";

const kind = (label, more = {}) => TC.judgeOption({ label, ...more })?.kind ?? null;

test("flags extras that cost money", () => {
  assert.equal(kind("Add travel insurance for $24.99"), "addon");
  assert.equal(kind("2-year protection plan", { row: "2-year protection plan $39.00" }), "addon");
  assert.equal(kind("Offset my flight's carbon $3.20"), "donation");
  assert.equal(TC.judgeOption({ label: "Protect your $900 phone for $12.00" }).price.amount, 12);
});

test("flags marketing, sharing and repeat charges without a price", () => {
  assert.equal(kind("Email me with news and offers"), "marketing");
  assert.equal(kind("Untick this box if you do not want to receive offers by email"), "marketing");
  assert.equal(kind("Share my details with selected partners"), "sharing");
  assert.equal(kind("Yes, start my VIP membership"), "recurring");
});

test("leaves ordinary and protective choices alone", () => {
  for (const label of [
    "Remember me", "Billing address same as shipping", "I agree to the Terms and Conditions",
    "I do not want to receive offers by email", "No thanks, I'll risk it. Insurance $24.99",
    "Include a gift receipt (free)", "Save $5.00 with priority code", "Size: Medium", "Visa ending in 4242",
  ]) assert.equal(kind(label), null, label);
});

test("flags a chosen radio only when the group has a way to say no", () => {
  const label = "Subscribe & save 10%, delivered every month";
  assert.equal(kind(label, { alternatives: ["One-time purchase $20.00"] }), "recurring");
  assert.equal(kind("Tip 20% $4.00", { alternatives: ["15%", "No tip"] }), "tip");
  assert.equal(kind("Express shipping $15.00", { alternatives: ["Standard shipping $5.00"] }), null);
});
