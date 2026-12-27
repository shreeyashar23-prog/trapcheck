// Scores the trial reader against real wording from company pages.
// "seen" wording was used while writing the rules. "unseen" was not.
import { readFile } from "node:fs/promises";
import TC from "./load.js";

for (const set of ["seen", "unseen"]) {
  let cases;
  try { cases = JSON.parse(await readFile(new URL(`wording-${set}.json`, import.meta.url))); } catch { continue; }
  let right = 0;
  for (const { source, text, expect } of cases) {
    const got = TC.findTrial(text);
    const duration = got?.duration ? `${got.duration.n} ${got.duration.unit}` : null;
    const wrong = [];
    if (expect === null) { if (got) wrong.push(`found a trial (${duration}) where there is none`); }
    else if (!got) wrong.push("missed the trial");
    else {
      if (duration !== expect.duration) wrong.push(`length ${duration}, expected ${expect.duration}`);
      if ((got.price?.amount ?? null) !== expect.amount) wrong.push(`price ${got.price?.amount ?? null}, expected ${expect.amount}`);
      if (expect.period && got.price?.period !== expect.period) wrong.push(`period ${got.price?.period}, expected ${expect.period}`);
      if (expect.notice && got.noticeHours !== expect.notice) wrong.push(`notice ${got.noticeHours}, expected ${expect.notice}`);
    }
    if (wrong.length) console.log(`  ✗ ${source}: ${wrong.join("; ")}`);
    else right++;
  }
  console.log(`${set}: ${right} of ${cases.length} read correctly`);
}
