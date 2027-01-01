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

import { fitsEachPhone, PHONE_VIEWPORTS, servePhonePage } from "./harness"
import type { BriefId } from "./phone-page/brief"

const FIXTURES: ReadonlyArray<BriefId> = [
  "brief-first",
  "brief-last",
  "jobs-asks",
  "jobs-concerns",
  "jobs-steps",
  "jobs-choose",
  "jobs-appointments",
  "jobs-answered",
  "jobs-work",
  "jobs-several",
  "jobs-company",
  "ask-pass",
  "ask-exact",
  "ask-times",
  "ask-applied",
  "ask-company",
  "ask-action",
  "ask-moved",
  "ask-notice",
  "ask-board",
  "ask-bare",
]

fitsEachPhone("A next step's deck fits the phone", FIXTURES, "a")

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
