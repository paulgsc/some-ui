/**
 * Does a next step's deck (JOBMAIL-STEP) fit the phone, now that it grows to
 * the foot of the screen so all of it swipes (C2050): its first card and its
 * last, where I answer, each at each of the phone's sizes, held sideways
 * included; and Today beside it, while one job asks for several things
 * (C3078). Each deck's first words are its back link. Upright, the deck
 * reaches the foot of the body, Prev and Next at its bottom.
 *
 *   pnpm --filter www build:fit-phone
 *   pnpm --filter www test:e2e tests/ui-fit/brief-fit.spec.ts
 */
import { expect, test } from "@playwright/test"

import {
  fitsEachPhone,
  INBOX_CLOCK,
  PHONE_VIEWPORTS,
  servePhonePage,
} from "./harness"
import type { BriefId } from "./phone-page/brief"

/**
 * Each screen, with what it is there to measure: a request that waits has its
 * `Later`, and one that has gone by has none (JT10).
 */
const SHOWS = {
  "brief-first": ["Their date: Dec 12"],
  "brief-last": ["Do it on their page", "I’ve done it"],
  "jobs-asks": ["New requests", "Interviews"],
  "jobs-concerns": ["Several from one company", "Offers"],
  "jobs-steps": ["4 requests open", "Agree on a time"],
  "jobs-choose": ["Northline Systems", "Tallgrass Freight"],
  "jobs-appointments": [
    "A phone screen on Dec 29",
    "Your mail had it for",
    "They called it off.",
  ],
  "jobs-answered": ["You said it’s done.", "Closed by you"],
  "jobs-work": ["In progress", "Saved for later", "Awaiting confirmation"],
  "jobs-several": ["Several from one company", "Harrowgate"],
  "jobs-company": [
    "Choose a new time",
    "Send what they ask for",
    "A phone screen, no set day",
    "Earlier",
  ],
  "ask-pass": ["Later", "The whole job, 2 open requests"],
  "ask-exact": ["Later", "Attached to the email"],
  "ask-times": ["Later", "Times they offer"],
  "ask-applied": ["Later", "What the job asked for"],
  "ask-company": ["Later", "Lowlights"],
  "ask-action": ["Later", "Open your reply"],
  "ask-moved": ["Later", "That time is off."],
  "ask-notice": ["Later", "A message on Indeed."],
  "ask-board": ["Later", "Open it on Indeed"],
  "ask-board-paste": ["Later", "Home needs updating"],
  "ask-board-unsent": ["Later", "Your draft starts once this is home"],
  "ask-board-asked": ["Later", "Your draft is on its way"],
  "ask-board-drafted": ["Later", "Your draft"],
  "ask-bare": ["Later", "An interview waits on you."],
} satisfies Partial<Record<BriefId, ReadonlyArray<string>>>

fitsEachPhone("A next step's deck fits the phone", Object.keys(SHOWS), "a", {
  clock: INBOX_CLOCK,
  shows: SHOWS,
})

test.describe("A next step's deck reaches the foot of the screen", () => {
  const PAGE = servePhonePage()
  PAGE.skipUnbuilt()
  for (const phone of PHONE_VIEWPORTS.filter((p) => p.height > p.width)) {
    test(`at ${phone.name} (${phone.width}x${phone.height})`, async ({
      page,
    }) => {
      PAGE.expectBuilt()
      await page.setViewportSize({ width: phone.width, height: phone.height })
      await page.goto(PAGE.url("brief-first"), { waitUntil: "load" })
      const next = page.getByRole("button", { name: "Next page of slides" })
      await expect(next).toBeVisible()
      const gap = await page.evaluate(() => {
        const body = document.querySelector<HTMLElement>(
          "[data-scroll-intent=page]"
        )!
        const button = document.querySelector<HTMLElement>(
          '[aria-label="Next page of slides"]'
        )!
        const foot =
          body.getBoundingClientRect().bottom -
          parseFloat(getComputedStyle(body).paddingBottom)
        return foot - button.getBoundingClientRect().bottom
      })
      // The screen's own space at its foot (`pb-6`), and nothing more.
      expect(gap).toBeLessThanOrEqual(24 + 1)
    })
  }
})
