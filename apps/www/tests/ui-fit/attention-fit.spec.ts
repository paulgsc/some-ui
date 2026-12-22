/**
 * Does Studio's Takes › Needs your attention fit the phone? (HEARD3, #3075.)
 * Each fixture (`./phone-page/attention.tsx`) at each of the phone's sizes,
 * held sideways (780×390) included: every take with its widest
 * cards and acts, under the chip bar (which scrolls sideways on its own, and
 * nothing else may), the way in on Takes' first page, nothing waiting, and
 * a phone not paired.
 *
 *   pnpm --filter www build:fit-phone
 *   pnpm --filter www test:e2e tests/ui-fit/attention-fit.spec.ts
 */
import { expect, test } from "@playwright/test"

import { fitsEachPhone, PHONE_VIEWPORTS, servePhonePage } from "./harness"
import type { AttentionId } from "./phone-page/attention"

const FIXTURES: ReadonlyArray<AttentionId> = [
  "attention-all",
  "attention-none",
  "attention-unpaired",
  "attention-way-in",
]

fitsEachPhone("Needs your attention fits the phone", FIXTURES)

test.describe("the way to what a take was said for is a thumb's size", () => {
  const PAGE = servePhonePage()
  PAGE.skipUnbuilt()
  for (const { name, width, height } of PHONE_VIEWPORTS) {
    test(`at ${name} (${width}x${height})`, async ({ page }) => {
      PAGE.expectBuilt()
      await page.setViewportSize({ width, height })
      await page.goto(PAGE.url("attention-all"), { waitUntil: "load" })
      const links = page.getByRole("listitem").getByRole("link")
      await expect(links.first()).toBeVisible()
      const sizes = await links.evaluateAll((all) =>
        all.map((link) => {
          const box = link.getBoundingClientRect()
          return Math.min(box.width, box.height)
        })
      )
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44)
    })
  }
})
