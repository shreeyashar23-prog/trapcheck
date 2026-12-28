import test from "node:test";
import assert from "node:assert/strict";
import TC from "./load.js";
await import("../src/popup/calendar.js");

const at = (...parts) => new Date(...parts).getTime();
const NOW = at(2027, 0, 5, 20);

test("month ends are clamped", () => {
  assert.equal(TC.addDuration(at(2027, 0, 31, 9), 1, "month").getTime(), at(2027, 1, 28, 9));
  assert.equal(TC.addDuration(at(2028, 1, 29, 9), 1, "year").getTime(), at(2029, 1, 28, 9));
});

test("reminds two days and one day before, at 10am", () => {
  assert.deepEqual(TC.reminderTimes({ endsAt: at(2027, 0, 12, 20) }, NOW), [at(2027, 0, 10, 10), at(2027, 0, 11, 10)]);
});

test("counts back from the notice deadline, not the end", () => {
  assert.deepEqual(TC.reminderTimes({ endsAt: at(2027, 0, 12, 20), noticeHours: 24 }, NOW), [at(2027, 0, 9, 10), at(2027, 0, 10, 10)]);
});

test("a one-day trial still gets a reminder in time", () => {
  const endsAt = at(2027, 0, 6, 20);
  assert.deepEqual(TC.reminderTimes({ endsAt }, NOW), [at(2027, 0, 6, 10)]);
  const [time] = TC.reminderTimes({ endsAt: NOW + 3600000 }, NOW);
  assert.ok(time > NOW && time < NOW + 3600000);
  assert.deepEqual(TC.reminderTimes({ endsAt: NOW - 1 }, NOW), []);
});

test("first year cost counts real charges", () => {
  const trial = { endsAt: at(2027, 0, 12, 20), price: 10 };
  assert.equal(TC.firstYearCost({ ...trial, period: "month" }, NOW), 120);
  assert.equal(TC.firstYearCost({ ...trial, period: "year" }, NOW), 10);
  assert.equal(TC.firstYearCost({ ...trial, period: "4 weeks" }, NOW), 130);
  assert.equal(TC.firstYearCost({ ...trial, period: null }, NOW), null);
});

test("calendar file is escaped, folded and timed to the deadline", () => {
  const file = TC.calendarFile({ id: "x", name: "Films, TV; more ".repeat(6), endsAt: Date.UTC(2027, 0, 12, 20), price: 9.99, symbol: "$", url: "https://a.example" }, NOW);
  assert.match(file, /DTEND:20270112T200000Z\r\n/);
  assert.match(file, /Films\\, TV\\; more/);
  for (const line of file.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75);
});

test("a subscription keeps its day of the month", () => {
  const item = { firstCharge: at(2027, 0, 31, 9), period: "month" };
  assert.equal(TC.nextCharge(item, at(2027, 1, 1)), at(2027, 1, 28, 9));
  assert.equal(TC.nextCharge(item, at(2027, 2, 1)), at(2027, 2, 31, 9));
});

test("yearly plans get a week's warning, monthly ones two days", () => {
  const item = { kind: "subscription", endsAt: at(2027, 1, 20, 9) };
  assert.deepEqual(TC.reminderTimes({ ...item, period: "year" }, NOW), [at(2027, 1, 13, 10), at(2027, 1, 19, 10)]);
  assert.deepEqual(TC.reminderTimes({ ...item, period: "month" }, NOW), [at(2027, 1, 18, 10)]);
});

test("finds the company behind a web address", () => {
  assert.equal(TC.baseDomain("secure.hbo.com"), "hbo.com");
  assert.equal(TC.baseDomain("account.bbc.co.uk"), "bbc.co.uk");
});
