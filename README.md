# TrapCheck

You sign up for a 7-day free trial, forget, and pay $16.99 a month for something you never open. Or you book a flight and find out later that the insurance was ticked for you.

TrapCheck is a Chrome extension that catches both before you pay.

![TrapCheck reading a free trial and showing what the first year costs](docs/trial-card.png)

## What it does

**Reads free trials.** It finds the trial length, the price it turns into, and any "cancel 24 hours before" rule, then shows what a year costs if you forget. One click sets reminders for two days and one day before you'd have to cancel.

**Works after you've signed up, too.** Open the account or billing page of a trial or subscription you already have, and TrapCheck reads the price and next charge date. You can also add one by hand. It keeps a list with the monthly total, reminds you before each charge, and speaks up if you're about to sign up for something you already pay for.

![The TrapCheck list, showing one free trial and two subscriptions](docs/popup.png)

**Finds extras ticked for you.** Insurance, donations, tips, repeat orders and marketing boxes get highlighted, with a button to turn each one off.

![TrapCheck highlighting three pre-ticked boxes on a checkout](docs/checkout-card.png)

**Keeps it private.** There is no server, account or analytics. Pages are read on your computer. By default TrapCheck only sees a page when you click it. Checking pages automatically is a setting you turn on.

## Try it

1. Open [TrapCheck on the Chrome Web Store](https://chromewebstore.google.com/detail/trapcheck/mlfichmfjeppojhbjbjpkpnemkapjkoh) and click **Add to Chrome**.
2. To see it work, open a trial, checkout or account page, click the TrapCheck icon, then **Check this page**.

Store updates wait for Google's review, so the store can be behind this repository. To run the newest version, download it, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the folder with `manifest.json` in it.

## How well does it work?

I collected the wording from 18 real company pages. Seven, including Spotify and Adobe, shaped the rules. The other 11, including Audible and Coursera, were kept back and scored once the rules were written. **It read 9 of those 11 correctly on the first try.** The misses were an App Store listing, where it took "purchased for 3 months" as the trial length, and an HP page, where it took a "Free Trial" link for an offer. Both are fixed, so all 18 now pass, but 9 of 11 is the fairer number.

It is a small sample of excerpts. Run it yourself with `npm run accuracy`.

I also ran it on live pages in December 2026. It read Spotify's Premium and Student offers correctly. It missed a Prime Video discount written as "$3.75/mo for 2 mo", which is now fixed. Audible couldn't be loaded and Canva blocked the test browser, so those are untested. No live page with pre-ticked boxes has been tested yet.

Reading account pages is newer and less proven. Those pages need a sign-in, so it has only been tested on sample pages.

## Limits

- It uses rules, not AI, so it is fast, free and private, but it will miss unusual wording and sometimes flag harmless things.
- It reads English only.
- It can only read a subscription from a page that shows it. It can't find ones you've forgotten about.
- Dates like 03/04/27 could be March or April, so it asks you instead of guessing.
- It doesn't look inside embedded frames, and doesn't catch late fees or fake countdowns yet.
- Chrome can only show reminders while it is running. A reminder missed while Chrome was closed appears when it next opens. **Add to calendar** covers the gap.

## How it's built

Plain JavaScript on Manifest V3, with no build step and nothing to install.

| Part | Job |
| --- | --- |
| `src/detect/` | Reads prices, trials, dates and options from text. No browser needed, so it is easy to test. |
| `src/content/` | Reads the page and draws the card, isolated from the site's own styles. |
| `src/background.js` | Saves trials and subscriptions, and shows reminders. |
| `src/popup/` | Your list, the monthly total and the calendar export. |

Four decisions worth knowing about:

- **Who ticked the box?** In automatic mode TrapCheck notes your real clicks, so it never flags something you chose. After a manual check it can't know, so it asks "Did you choose this?" instead.
- **Offer or account page?** Both can say "you'll be charged on January 3". TrapCheck treats a page as yours only when it says something a sign-up page wouldn't, like "next billing date" or "5 days left in your trial".
- **Turning things off** clicks the site's own control, so the site updates its total. If the page ticks the box again, TrapCheck says "Still on".
- **Reminders** are kept in storage and compared with the clock, so one that comes due while Chrome is closed is late, not lost.

## Tests

```
npm install
npm test               # rules, dates and calendar files
npx playwright install chromium
npm run test:browser   # the real extension in Chromium
```

The browser tests run against sample pages in `test/e2e/pages`.
