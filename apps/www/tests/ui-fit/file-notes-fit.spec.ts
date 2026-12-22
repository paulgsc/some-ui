/**
 * Do notes on a file fit the phone when the file is audio (#4125): the
 * player with no picture, the notes along it and their list
 * (`./phone-page/file-notes.tsx`), and a note opened at a moment, which sits
 * under the file rather than over a picture. At each of the phone's sizes,
 * held sideways included.
 *
 *   pnpm --filter www build:fit-phone
 *   pnpm --filter www test:e2e tests/ui-fit/file-notes-fit.spec.ts
 */
import { expect, test } from "@playwright/test"

import {
  expectFitsPhone,
  fitsEachPhone,
  PHONE_VIEWPORTS,
  servePhonePage,
} from "./harness"
import type { FileNotesId } from "./phone-page/file-notes"

const FIXTURE: FileNotesId = "file-notes-audio"

fitsEachPhone("Notes on audio fit the phone", [FIXTURE])

test.describe("A note opened on audio fits the phone", () => {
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
      // A bar on the strip goes to its first note's moment, a note open there.
      await page
        .getByRole("group", { name: "Your notes along the audio" })
        .getByRole("button")
        .first()
        .click()
      await expect(
        page.getByRole("button", { name: "Keep listening" })
      ).toBeVisible()
      expect(errors, errors.join("\n")).toEqual([])
      await expectFitsPhone(page, `${FIXTURE}, a note open`)
    })
  }
})
