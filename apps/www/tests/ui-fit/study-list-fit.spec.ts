/**
 * Does the phone's study list fit the phone? (EDGES, #3981.)
 *
 * The study list is the phone's alone (the desktop draws its own), so it is
 * swept on the phone page (`./phone-page`, built under the Android app's
 * profile) at the phone's sizes (`PHONE_VIEWPORTS`, 780x390 among them):
 * the list with long names, every status and two activities a session, its
 * filter chips picked, and the list with nothing in it, each leaving the
 * page as it was and never wider than the phone; and a session's
 * reflections, and those on sessions not here, read in their sheet and its
 * menu open, each sheet inside the
 * screen once it has slid in (`sheetFits`).
 *
 * Run against a built phone page:
 *
 *   pnpm --filter www build:fit-phone
 *   pnpm --filter www test:e2e tests/ui-fit/study-list-fit.spec.ts
 */

import { expect, test } from "@playwright/test"

import {
  expectFitsPhone,
  PHONE_VIEWPORTS,
  servePhonePage,
  sheetFits,
} from "./harness"
import type { StudyListId } from "./phone-page/study-list"

const PAGE = servePhonePage()

const FIXTURES: ReadonlyArray<StudyListId> = ["study-list", "study-list-empty"]

test.describe("the study list fits the phone", () => {
  PAGE.skipUnbuilt()

  for (const phone of PHONE_VIEWPORTS) {
    for (const fixture of FIXTURES) {
      test(`${fixture} at ${phone.name} (${phone.width}x${phone.height})`, async ({
        page,
      }) => {
        PAGE.expectBuilt()
        await page.setViewportSize({ width: phone.width, height: phone.height })
        const errors: Array<string> = []
        page.on("pageerror", (error) => errors.push(error.message))
        await page.goto(PAGE.url(fixture), { waitUntil: "load" })
        await expect(page.getByRole("heading", { name: "Study" })).toBeVisible()
        expect(errors, errors.join("\n")).toEqual([])
        await expectFitsPhone(page, fixture)
        if (fixture !== "study-list") return

        // A card beside Read and More keeps room for a name (#4133, item 7).
        const widths = await page
          .getByRole("listitem")
          .getByRole("link")
          .evaluateAll((cards) =>
            cards.map((card) => card.getBoundingClientRect().width)
          )
        expect(widths.length).toBeGreaterThan(0)
        expect(Math.min(...widths)).toBeGreaterThanOrEqual(208)

        await page.getByRole("button", { name: /^Completed/ }).click()
        await expectFitsPhone(page, `${fixture}, completed only`)
        await page.getByRole("button", { name: /^All/ }).click()

        await page
          .getByRole("button", { name: /^Read the reflections on An evening/ })
          .click()
        await expect(page.getByRole("dialog")).toBeVisible()
        await sheetFits(page, `${fixture}, reflections read`)
        await page.keyboard.press("Escape")
        await expect(page.getByRole("dialog")).toHaveCount(0)

        await page
          .getByRole("button", { name: /^Reflections on other sessions/ })
          .click()
        await expect(page.getByRole("dialog")).toBeVisible()
        await sheetFits(page, `${fixture}, reflections on other sessions`)
        await page.keyboard.press("Escape")
        await expect(page.getByRole("dialog")).toHaveCount(0)

        await page
          .getByRole("button", { name: /^More for Morning drill 1$/ })
          .click()
        await expect(page.getByRole("dialog")).toBeVisible()
        await sheetFits(page, `${fixture}, its menu`)
        await expect(
          page.getByRole("button", { name: "Let it go" })
        ).toBeVisible()
        await page.keyboard.press("Escape")
        await expect(page.getByRole("dialog")).toHaveCount(0)

        // Another phone's: a copy to study again, and nothing here to let go.
        await page
          .getByRole("button", { name: /^More for Morning drill 4$/ })
          .click()
        await expect(
          page.getByRole("button", { name: "Duplicate" })
        ).toBeVisible()
        await expect(
          page.getByRole("button", { name: "Let it go" })
        ).toHaveCount(0)
      })
    }
  }
})
