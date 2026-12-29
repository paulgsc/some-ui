/**
 * Does "How it's running" fit the phone, now that each row that opens a page
 * is a card link (#3234, C647)? The board (`./phone-page/status-board.tsx`)
 * at each of the phone's sizes, held sideways included, as it opens; and with
 * what every mark means unfolded, no wider than the phone. The sweep's own
 * measure stops there: a mark's sign overhangs its icon's corner by design,
 * and reads as a leak. The one Jobs row drawn at rest is one with no sign, so
 * a row with one is not measured.
 *
 *   pnpm --filter www build:fit-phone
 *   pnpm --filter www test:e2e tests/ui-fit/status-board-fit.spec.ts
 */
import { expect, test } from "@playwright/test"

import { SHAPE_WORDS } from "@/lib/renders/words"
import { BOARD_WORDS } from "@/lib/status-board/words"

import { expectFitsPhone, PHONE_VIEWPORTS, servePhonePage } from "./harness"

const FIXTURE = "status-board"

/** Past the morning's run (12:00 in Los Angeles): it needs its person then. */
const NOW = new Date("2026-11-02T20:00:00.000Z")

test.describe("How it's running fits the phone", () => {
  const PAGE = servePhonePage()
  PAGE.skipUnbuilt()

  for (const phone of PHONE_VIEWPORTS) {
    test(`at ${phone.name} (${phone.width}x${phone.height})`, async ({
      page,
    }) => {
      PAGE.expectBuilt()
      await page.setViewportSize({ width: phone.width, height: phone.height })
      const errors: Array<string> = []
      page.on("pageerror", (error) => errors.push(error.message))
      await page.clock.setFixedTime(NOW)
      await page.goto(PAGE.url(FIXTURE), { waitUntil: "load" })
      const slot = page.locator("[data-fit-slot]")
      // Something needs its person, home's renders say one failed, and the
      // failure is listed: the rows this measures are drawn.
      const needsYou = slot.getByRole("region", { name: BOARD_WORDS.needsYou })
      await expect(needsYou.getByRole("link").first()).toBeVisible()
      await expect(slot.locator('a[href="/journal/renders"]')).toContainText(
        SHAPE_WORDS.words.failed
      )
      await expect(slot.locator("ol li").first()).toBeVisible()
      await expectFitsPhone(page, FIXTURE)
      await slot.locator("summary").click()
      await expect(slot.locator("details[open]")).toBeVisible()
      const across = await page
        .locator('[data-scroll-intent="page"]')
        .evaluate((body) => body.scrollWidth - body.clientWidth)
      expect(across, "its marks unfolded, sideways").toBeLessThanOrEqual(2)
      expect(errors, errors.join("\n")).toEqual([])
    })
  }
})
