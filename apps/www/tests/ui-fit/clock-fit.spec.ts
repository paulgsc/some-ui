/**
 * Does Clock's Now (#3938) fit the phone's page at each of its sizes,
 * held sideways included, measured as the panel sweep measures a page
 * (`findViolations`): nothing leaks past the column, and the page scrolls
 * down where it must.
 *
 * Does the gap deck (#3845), a sheet over the Now face, fit as the dial's
 * sheets do?
 *
 * Do Now's sheets (#3938) fit the phone, at each of its sizes, held
 * sideways included: the layer sheet and the start sheet, on the overlay
 * plane the sweep's layout scan leaves out (`findViolations` skips what is
 * fixed, not what is inside it), so each is measured as an overlay: inside
 * the screen, never wider than it.
 *
 *   pnpm --filter www build:fit-phone
 *   pnpm --filter www test:e2e tests/ui-fit/clock-fit.spec.ts
 */
import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"

import { OFFER_WORDS } from "@/lib/clock/offer-words"
import { CLOCK_WORDS } from "@/lib/clock/words"

import {
  describeViolation,
  findViolations,
  PHONE_VIEWPORTS,
  servePhonePage,
} from "./harness"
import type { ClockId } from "./phone-page/clock"

const W = CLOCK_WORDS.now
const FIXTURE: ClockId = "clock-say"

/** The open sheet on top fits the screen, once it has slid in: inside it, nothing across. */
async function sheetFits(page: Page, where: string): Promise<void> {
  const sheet = page.getByRole("dialog").last()
  await sheet.evaluate((el) =>
    Promise.all(el.getAnimations().map((a) => a.finished))
  )
  const box = await sheet.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return {
      top: r.top,
      bottom: r.bottom,
      left: r.left,
      right: r.right,
      across: el.scrollWidth - el.clientWidth,
      screen: { width: window.innerWidth, height: window.innerHeight },
    }
  })
  expect(box.top, `${where}: above the screen`).toBeGreaterThanOrEqual(0)
  expect(box.bottom, `${where}: below the screen`).toBeLessThanOrEqual(
    box.screen.height + 1
  )
  expect(box.left, `${where}: left of the screen`).toBeGreaterThanOrEqual(0)
  expect(box.right, `${where}: right of the screen`).toBeLessThanOrEqual(
    box.screen.width + 1
  )
  expect(box.across, `${where}: scrolls across`).toBeLessThanOrEqual(1)
}

/** The page fits as the panel sweep measures one: nothing leaks past the column. */
async function fits(page: Page, where: string): Promise<void> {
  const { mounted, violations } = await findViolations(page)
  expect(mounted).toBe(true)
  expect(
    violations.map((violation) => describeViolation(where, violation))
  ).toEqual([])
}

test.describe("Now's sheets fit the phone", () => {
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
      await page.goto(PAGE.url(FIXTURE), { waitUntil: "load" })
      await expect(page.getByRole("region", { name: W.title })).toBeVisible()
      await fits(page, "Now")

      await page
        .getByRole("button", { name: new RegExp(`^${W.role.place}:`) })
        .click()
      await sheetFits(page, "the layer sheet")
      await page.keyboard.press("Escape")
      await expect(page.getByRole("dialog")).toHaveCount(0)

      await page.getByRole("button", { name: W.otherTime }).click()
      await expect(page.getByLabel(W.started)).toBeVisible()
      await sheetFits(page, "the start sheet")

      expect(errors, errors.join("\n")).toEqual([])
    })
  }
})

test.describe("Clock's Now face fits the phone", () => {
  const PAGE = servePhonePage()
  PAGE.skipUnbuilt()
  for (const NOW of [
    "clock-now",
    "clock-routine",
    "clock-costly",
    "clock-guess",
    "clock-offer",
  ] as const satisfies ReadonlyArray<ClockId>)
    for (const phone of PHONE_VIEWPORTS) {
      test(`${NOW} at ${phone.name} (${phone.width}x${phone.height})`, async ({
        page,
      }) => {
        PAGE.expectBuilt()
        await page.setViewportSize({ width: phone.width, height: phone.height })
        const errors: Array<string> = []
        page.on("pageerror", (error) => errors.push(error.message))
        await page.goto(PAGE.url(NOW), { waitUntil: "load" })
        await expect(
          page.getByRole("button", { name: W.timesheet })
        ).toBeVisible()
        // The practice that fits (#3933): offered in the planned hour and in
        // the break, with both its actions on the page.
        if (NOW === "clock-guess" || NOW === "clock-offer") {
          await expect(
            page.getByRole("button", { name: /^Open / })
          ).toBeVisible()
          await expect(
            page.getByRole("button", { name: OFFER_WORDS.notNow })
          ).toBeVisible()
        }
        expect(errors, errors.join("\n")).toEqual([])
        const { mounted, violations } = await findViolations(page)
        expect(mounted).toBe(true)
        expect(
          violations.map((violation) => describeViolation(NOW, violation))
        ).toEqual([])
      })
    }
})

test.describe("Clock's gap deck fits the phone", () => {
  const PAGE = servePhonePage()
  PAGE.skipUnbuilt()
  const DECK: ClockId = "clock-deck"
  for (const phone of PHONE_VIEWPORTS) {
    test(`at ${phone.name} (${phone.width}x${phone.height})`, async ({
      page,
    }) => {
      PAGE.expectBuilt()
      await page.setViewportSize({ width: phone.width, height: phone.height })
      const errors: Array<string> = []
      page.on("pageerror", (error) => errors.push(error.message))
      await page.goto(PAGE.url(DECK), { waitUntil: "load" })
      await expect(page.getByText(CLOCK_WORDS.deck.title)).toBeVisible()
      await sheetFits(page, "the gap deck")
      expect(errors, errors.join("\n")).toEqual([])
    })
  }
})
