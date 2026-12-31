/**
 * Does Quickfire fit the phone? (QF2, #4471.) Its list, a card with code
 * before and after a pick, the copy the clipboard refused, and what home heard
 * in a reason, and the page after the last card, at each of the phone's sizes; a pick moves nothing above what
 * it adds, and home's words move nothing.
 *
 *   pnpm --filter www build:fit-phone
 *   pnpm --filter www test:ui-fit tests/ui-fit/quickfire-fit.spec.ts
 */
import { expect, test } from "@playwright/test"

import { expectFitsPhone, PHONE_VIEWPORTS, servePhonePage } from "./harness"

const PAGE = servePhonePage()

test.describe("Quickfire fits the phone", () => {
  PAGE.skipUnbuilt()

  for (const phone of PHONE_VIEWPORTS) {
    test(`at ${phone.name} (${phone.width}x${phone.height})`, async ({
      page,
    }) => {
      PAGE.expectBuilt()
      await page.setViewportSize({ width: phone.width, height: phone.height })
      const errors: Array<string> = []
      page.on("pageerror", (error) => errors.push(error.message))
      await page.goto(PAGE.url("quickfire"), { waitUntil: "load" })
      const set = page.getByRole("button", { name: /^TypeScript/ })
      await expect(set).toBeVisible()
      await expectFitsPhone(page, "the week's sets")

      await set.click()
      const choice = page.getByRole("button", { name: /^B ?done/ })
      await expect(choice).toBeVisible()
      await expectFitsPhone(page, "a card, nothing picked")

      // In view first: a click scrolls to what is below the fold, sideways.
      await choice.scrollIntoViewIfNeeded()
      const before = await choice.boundingBox()
      await choice.click()
      await expect(page.getByText("Say why")).toBeVisible()
      expect(await choice.boundingBox()).toEqual(before)
      await expectFitsPhone(page, "a card, picked")

      await page.getByRole("button", { name: "Copy for a chatbot" }).click()
      await page.getByText(/wouldn't copy it/).click()
      await expect(page.getByText(/I picked B/)).toBeVisible()
      await expectFitsPhone(page, "the copy, to select by hand")

      const said = page.getByRole("region", { name: "Say why" })
      await said.getByRole("button").first().click()
      await said.getByRole("button", { name: /stop/i }).click()
      const next = page.getByRole("button", { name: /^next/i })
      await expect(page.getByText("Asking home.")).toBeVisible()
      const unheard = await next.boundingBox()
      await page.evaluate(() => dispatchEvent(new Event("fit:heard")))
      await expect(page.getByText(/It starts each one/)).toBeVisible()
      expect(await next.boundingBox()).toEqual(unheard)
      await expectFitsPhone(page, "a reason said, and what home heard")

      await next.click()
      await next.click()
      await expect(page.getByText("Look back on this round")).toBeVisible()
      await expectFitsPhone(page, "the page after the last card")
      const say = page.getByRole("region", { name: "Say it" })
      await say.getByRole("button").first().click()
      await say.getByRole("button", { name: /stop/i }).click()
      await expect(page.getByText("What came of it")).toBeVisible()
      const waiting = await next.boundingBox()
      await page.evaluate(() => {
        dispatchEvent(new Event("fit:heard"))
        dispatchEvent(new Event("fit:came"))
      })
      await expect(page.getByText(/^No reading on this/)).toBeVisible()
      expect(await next.boundingBox()).toEqual(waiting)
      await expectFitsPhone(page, "a reflection said, and what came of it")
      expect(errors, errors.join("\n")).toEqual([])
    })
  }
})
