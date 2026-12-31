/**
 * Does a week of Rust Rounds fit, step by step? (RR25, #3249; RR29, #3257.)
 *
 * The `rust-week` fixture (`./phone-page/rust-week.tsx`) is the `/2`
 * sample week on the phone. This walks it by its own buttons, as the owner
 * would: the brief, then TB-101's read (the constraints by id, the program,
 * rustc's E0507, both forks' options and what there is to read), a reading opened and a thought
 * said on it, its reply, its academy, an exercise opened
 * and ticked, and its voice with a pick at the open fork. Each screen is
 * measured for what leaves the room the shell gives it (`expectFitsPhone`).
 *
 * `rust-week-checking` is the brief of a week sent while the phone still
 * reads its pairing (PO1), measured as it opens.
 *
 * At the four sizes of `VIEWPORTS` (the APK on a tablet gets the wide
 * window too) and the two phones of `PHONE_VIEWPORTS` that `VIEWPORTS`
 * lacks.
 *
 * UF3: a collapsed fork row fits every phone size on the font CI's ui-fit
 * step renders with, wider than Inter (DejaVu Sans reproduces it); its
 * summary wraps so the question keeps its share (#3944).
 *
 * Run against a built phone page:
 *
 *   pnpm --filter www build:fit-phone
 *   pnpm --filter www test:ui-fit tests/ui-fit/rust-week-fit.spec.ts
 */

import { expect, test } from "@playwright/test"

import {
  expectFitsPhone,
  PHONE_VIEWPORTS,
  servePhonePage,
  VIEWPORTS,
} from "./harness"

const PAGE = servePhonePage()

const SIZES = [
  ...VIEWPORTS,
  ...PHONE_VIEWPORTS.filter(
    (phone) => !VIEWPORTS.some((each) => each.name === phone.name)
  ),
]

test.describe.configure({ timeout: 2 * 60 * 1000 })

test.describe("a week's flow fits, step by step", () => {
  PAGE.skipUnbuilt()

  for (const size of SIZES) {
    test(`a sent week, checking, at ${size.name} (${size.width}x${size.height})`, async ({
      page,
    }) => {
      PAGE.expectBuilt()
      await page.setViewportSize({ width: size.width, height: size.height })
      await page.goto(PAGE.url("rust-week-checking"), { waitUntil: "load" })
      await expect(page.getByText(/Checking whether home has it/)).toBeVisible()
      await expectFitsPhone(page, "the brief, checking what home has")
    })

    test(`at ${size.name} (${size.width}x${size.height})`, async ({ page }) => {
      PAGE.expectBuilt()
      await page.setViewportSize({ width: size.width, height: size.height })
      const errors: Array<string> = []
      page.on("pageerror", (error) => errors.push(error.message))
      await page.goto(PAGE.url("rust-week"), { waitUntil: "load" })
      await expect(
        page.getByRole("button", { name: /^TB-101 · Print each queued/ })
      ).toBeVisible()
      await expectFitsPhone(page, "the brief")

      // Sunday's thought, answered on Monday, a week on (RR40).
      const lastWeek = page.getByText("Last week's thoughts")
      await lastWeek.click()
      await expect(
        page.getByRole("heading", { name: "The reply" })
      ).toBeVisible()
      await expectFitsPhone(page, "the brief, last week's thoughts open")
      await lastWeek.click()

      await page
        .getByRole("button", { name: /^TB-101 · Print each queued/ })
        .click()
      await expect(
        page.getByRole("region", { name: "TB-101 · Read" })
      ).toBeVisible()
      await expectFitsPhone(page, "read")

      await page
        .getByRole("button", { name: /^What the borrow checker keeps/ })
        .first()
        .click()
      await expect(page.getByText("In plain words")).toBeVisible()
      await expectFitsPhone(page, "a reading")

      // A thought said on it: its button floats clear of the last of the page.
      await page.getByRole("button", { name: "Say a thought" }).click()
      await page.waitForTimeout(1_500)
      await expectFitsPhone(page, "a reading, a thought recording")
      await page.getByRole("button", { name: "Stop, and keep it" }).click()
      const again = page.getByRole("button", { name: "Say another" })
      await expect(again).toBeVisible()
      await again.click()
      await page.waitForTimeout(1_500)
      await page.getByRole("button", { name: "Stop, and keep it" }).click()
      await expect(again).toBeVisible()
      const thoughts = page.getByRole("region", { name: "Your thoughts on it" })
      await page.locator("[data-scroll-intent=page]").evaluate((body) => {
        body.scrollTop = body.scrollHeight
      })
      await expect(thoughts.getByRole("listitem")).toHaveCount(2)
      const list = await thoughts.boundingBox()
      const button = await again.boundingBox()
      expect((list?.y ?? 0) + (list?.height ?? 0)).toBeLessThanOrEqual(
        button?.y ?? 0
      )
      await expectFitsPhone(page, "a reading, a thought kept")
      await page.getByRole("button", { name: "Back to TB-101" }).click()

      // Opened again, each thought has what came of it under it (RR40).
      const card = page
        .getByRole("button", { name: /^What the borrow checker keeps/ })
        .first()
      await card.click()
      await expect(
        thoughts.getByRole("heading", { name: "The reply" })
      ).toBeVisible()
      await expectFitsPhone(page, "a reading, a reply")
      await page.getByRole("button", { name: "Back to TB-101" }).click()
      await expect(card).toContainText("A reply is here")
      await expectFitsPhone(page, "a reading's card, a reply here")

      await page.getByRole("button", { name: "On to the academy" }).click()
      await expect(
        page.getByRole("region", { name: "TB-101 · Academy" })
      ).toBeVisible()
      await expectFitsPhone(page, "the academy")

      // What the desk measured of one needs no tick (RR43).
      await page.getByRole("button", { name: /Worked 5 h 42 m/ }).click()
      const worked = page.getByRole("button", { name: /^Worked at your desk/ })
      await expect(worked).toContainText("5 h 42 m")
      await expect(
        page.getByRole("button", { name: "I did this at my desk" })
      ).toHaveCount(0)
      await expectFitsPhone(page, "an exercise worked at the desk")
      await worked.click()
      const stretches = page.getByRole("dialog")
      await expect(stretches.getByRole("listitem")).toHaveCount(1)
      await page.keyboard.press("Escape")
      await expect(stretches).toBeHidden()
      await page.getByRole("button", { name: "The academy" }).click()

      await page
        .getByRole("button", { name: /A struct of plain fields still moves/ })
        .click()
      await expect(
        page.getByRole("button", { name: "I did this at my desk" })
      ).toBeVisible()
      await expectFitsPhone(page, "an exercise")
      await page.getByRole("button", { name: "I did this at my desk" }).click()
      await page.getByRole("button", { name: "The academy" }).click()

      await page.getByRole("button", { name: "On to your decisions" }).click()
      const voice = page.getByRole("region", { name: "TB-101 · Voice" })
      await expect(voice).toBeVisible()
      const fork = voice.getByRole("group").first()
      await fork.getByRole("button").nth(1).click()
      await expect(fork.getByRole("button").nth(1)).toHaveAttribute(
        "aria-pressed",
        "true"
      )
      await expectFitsPhone(page, "voice, a fork picked")
      expect(errors, errors.join("\n")).toEqual([])
    })
  }
})
