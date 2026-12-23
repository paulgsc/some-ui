/**
 * Do notes on a file fit the phone when the file is audio (#4125): the
 * player with no picture, the notes along it and their list
 * (`./phone-page/file-notes.tsx`), and a note opened at a moment, which sits
 * under the file rather than over a picture. At each of the phone's sizes,
 * held sideways included. And a video's, full screen, which sits over the
 * picture: its way on is in view without a scroll.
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
      // A bar on the strip goes to its first note's moment; a note there is
      // asked for.
      await page
        .getByRole("group", { name: "Your notes along the audio" })
        .getByRole("button")
        .first()
        .click()
      await page.getByRole("button", { name: "Speak a note here" }).click()
      await expect(
        page.getByRole("button", { name: "Keep listening" })
      ).toBeVisible()
      expect(errors, errors.join("\n")).toEqual([])
      await expectFitsPhone(page, `${FIXTURE}, a note open`)
    })
  }
})

test.describe("A note on a video, full screen, shows its way on", () => {
  const PAGE = servePhonePage()
  PAGE.skipUnbuilt()
  for (const phone of PHONE_VIEWPORTS) {
    test(`at ${phone.name} (${phone.width}x${phone.height})`, async ({
      page,
    }) => {
      PAGE.expectBuilt()
      await page.setViewportSize({ width: phone.width, height: phone.height })
      await page.goto(PAGE.url(FIXTURE), { waitUntil: "load" })
      // Nothing here plays it, so what is in it doesn't matter.
      await page.locator('input[type="file"]').setInputFiles({
        name: "an-essay.webm",
        mimeType: "video/webm",
        buffer: Buffer.from("no picture"),
      })
      await page
        .getByRole("button", { name: "Let them go and load another" })
        .click()
      await page
        .getByRole("button", { name: "Full screen", exact: true })
        .click()
      const bar = page.getByRole("slider")
      const before = await bar.boundingBox()
      await page.getByRole("button", { name: "Speak a note here" }).click()
      await expect(
        page.getByRole("button", { name: "Keep watching" })
      ).toBeInViewport({ ratio: 1 })
      expect(await bar.boundingBox()).toEqual(before)
      await expectFitsPhone(page, "a note open on a video, full screen")
    })
  }
})

test.describe("A note's moment holds under a finger (NM1, #4259)", () => {
  const PAGE = servePhonePage()
  PAGE.skipUnbuilt()
  test("the bar, a strip bar and the file itself leave it where the pause was", async ({
    page,
  }) => {
    PAGE.expectBuilt()
    await page.setViewportSize({ width: 412, height: 915 })
    await page.goto(PAGE.url(FIXTURE), { waitUntil: "load" })
    const bar = page.getByRole("slider")
    const strip = page
      .getByRole("group", { name: "Your notes along the audio" })
      .getByRole("button")
    const stands = (): Promise<number> =>
      page
        .locator("audio")
        .evaluate((audio: HTMLAudioElement) =>
          Math.round(audio.currentTime * 1000)
        )
    await strip.first().click()
    await page.getByRole("button", { name: "Speak a note here" }).click()
    const moment = await stands()
    expect(moment).toBe(200)
    const box = await bar.boundingBox()
    if (box === null) throw new Error("the bar is drawn")
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width * 0.2, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.9, y, { steps: 8 })
    await expect(bar).toHaveValue(String(moment))
    await page.mouse.up()
    await strip.last().click({ force: true })
    expect(await stands()).toBe(moment)
    await page.locator("audio").evaluate((audio: HTMLAudioElement) => {
      audio.currentTime = 0.9
      return audio.play().catch(() => undefined)
    })
    await expect.poll(stands).toBe(moment)
    await expect(page.getByText("At 0:00", { exact: true })).toBeVisible()
    // Put away, the bar moves again under the same drag.
    await page.getByRole("button", { name: "Not now" }).click()
    const free = await bar.boundingBox()
    if (free === null) throw new Error("the bar is drawn")
    const at = free.y + free.height / 2
    await page.mouse.move(free.x + free.width * 0.2, at)
    await page.mouse.down()
    await page.mouse.move(free.x + free.width * 0.8, at, { steps: 8 })
    await page.mouse.up()
    expect(await stands()).toBeGreaterThan(moment + 300)
  })
})
