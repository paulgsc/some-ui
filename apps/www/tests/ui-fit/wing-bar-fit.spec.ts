/**
 * Does the wing bar get out of the way of a page being read? (#4357.) What
 * it measures: docs/ui-fit/README.md, 2g.
 *
 *   pnpm --filter www build:fit-phone
 *   pnpm --filter www test:e2e tests/ui-fit/wing-bar-fit.spec.ts
 */

import { expect, test, type Locator, type Page } from "@playwright/test"

import { PHONE_VIEWPORTS, servePhonePage } from "./harness"

const PAGE = servePhonePage()

const UPRIGHT = PHONE_VIEWPORTS.filter((phone) => phone.height > phone.width)
const SIDEWAYS = PHONE_VIEWPORTS.filter((phone) => phone.height < phone.width)

const barOf = (page: Page): Locator =>
  page.getByRole("navigation", { name: "Studio" })

/** Turn the wheel `by`, in steps, as a finger's scroll arrives. */
async function scroll(page: Page, by: number): Promise<void> {
  const from = await page.evaluate(() => window.scrollY)
  await page.mouse.move(180, 300)
  for (let step = 0; step < 6; step++) {
    await page.mouse.wheel(0, by / 6)
    // A frame each, so each step is a scroll event of its own.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => done(null)))
    )
  }
  await expect.poll(() => page.evaluate(() => window.scrollY)).not.toBe(from)
}

async function open(
  page: Page,
  fixture: string,
  size: { width: number; height: number }
): Promise<void> {
  PAGE.expectBuilt()
  await page.setViewportSize({ width: size.width, height: size.height })
  await page.goto(PAGE.url(fixture), { waitUntil: "load" })
  await expect(barOf(page)).toHaveCSS("opacity", "1")
}

/** Whether a tap where the bar rests would land on it. */
const takesTaps = (page: Page): Promise<boolean> =>
  barOf(page).evaluate((bar) => {
    const box = bar.getBoundingClientRect()
    return bar.contains(
      document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2
      )
    )
  })

const pageHeight = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollHeight)

test.describe("the wing bar leaves a page that is being read", () => {
  PAGE.skipUnbuilt()

  for (const phone of UPRIGHT) {
    const at = `at ${phone.name} (${phone.width}x${phone.height})`

    test(`goes on the way down, returns on the way up and at the top, and moves nothing, ${at}`, async ({
      page,
    }) => {
      await open(page, "wing-bar", phone)
      const bar = barOf(page)
      const tall = await pageHeight(page)

      await scroll(page, 600)
      await expect(bar).toHaveCSS("opacity", "0")
      expect(await takesTaps(page), "the page takes the tap").toBe(false)
      expect(await pageHeight(page), "the page's height").toBe(tall)

      await scroll(page, -120)
      await expect(bar).toHaveCSS("opacity", "1")
      expect(await takesTaps(page)).toBe(true)
      expect(await pageHeight(page), "the page's height").toBe(tall)

      await scroll(page, 200)
      await expect(bar).toHaveCSS("opacity", "0")
      await scroll(page, -2_000)
      await expect(bar).toHaveCSS("opacity", "1")
    })

    test(`never covers the last thing on the page, ${at}`, async ({ page }) => {
      await open(page, "wing-bar", phone)
      const resting = await barOf(page).boundingBox()
      await scroll(page, 6_000)
      await expect(barOf(page)).toHaveCSS("opacity", "0")
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document.documentElement.scrollHeight -
              window.innerHeight -
              window.scrollY
          )
        )
        .toBeLessThanOrEqual(1)
      const last = await page.locator("[data-last]").boundingBox()
      expect(last!.y + last!.height).toBeLessThanOrEqual(resting!.y)
    })

    test(`comes back with another page, and a page returned to where it was left, ${at}`, async ({
      page,
    }) => {
      await open(page, "wing-bar", phone)
      const bar = barOf(page)
      await scroll(page, 900)
      await scroll(page, -120)
      await expect(bar).toHaveCSS("opacity", "1")
      const left = await page.evaluate(() => window.scrollY)

      await bar.getByRole("link", { name: "Game day" }).click()
      const back = page.getByRole("button", { name: "Android back" })
      await expect(back).toBeVisible()
      await expect(bar).toHaveCSS("opacity", "1")
      // The link tapped still holds focus, which must not hold the bar.
      await scroll(page, 600)
      await expect(bar).toHaveCSS("opacity", "0")

      await back.dispatchEvent("click")
      await expect(back).toBeHidden()
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(left)
      await expect(bar).toHaveCSS("opacity", "1")
      await scroll(page, 200)
      await expect(bar).toHaveCSS("opacity", "0")
    })

    test(`takes a page's own button down with it and lifts it back, ${at}`, async ({
      page,
    }) => {
      await open(page, "wing-bar", phone)
      const bar = barOf(page)
      await bar.getByRole("link", { name: "Game day" }).click()
      const bubble = page.getByRole("button", { name: "Every scenario" })
      const foot = async (): Promise<number> => {
        const box = await bubble.boundingBox()
        return box!.y + box!.height
      }
      const barTop = (await bar.boundingBox())!.y
      await expect.poll(foot).toBeLessThan(barTop)
      await scroll(page, 600)
      await expect.poll(foot).toBe(phone.height - 12)
      await scroll(page, -120)
      await expect.poll(foot).toBeLessThan(barTop)
    })

    test(`comes back to the keyboard's focus, ${at}`, async ({ page }) => {
      await open(page, "wing-bar", phone)
      const bar = barOf(page)
      await scroll(page, 600)
      await expect(bar).toHaveCSS("opacity", "0")
      // The bar is the last thing on the page, so the first back from its end.
      await page.keyboard.press("Shift+Tab")
      await expect(bar.getByRole("link", { name: "Game day" })).toBeFocused()
      await expect(bar).toHaveCSS("opacity", "1")
      expect(await takesTaps(page)).toBe(true)
    })

    test(`stays on a page too short to scroll, ${at}`, async ({ page }) => {
      await open(page, "wing-bar-short", phone)
      await page.mouse.move(180, 300)
      await page.mouse.wheel(0, 600)
      await expect(barOf(page)).toHaveAttribute("data-wing-bar", "shown")
      await expect(barOf(page)).toHaveCSS("opacity", "1")
    })
  }

  for (const phone of SIDEWAYS) {
    test(`stays as a rail beside the page, at ${phone.name} (${phone.width}x${phone.height})`, async ({
      page,
    }) => {
      await open(page, "wing-bar", phone)
      const bar = barOf(page)
      await scroll(page, 600)
      await expect(bar).toHaveAttribute("data-wing-bar", "away")
      await expect(bar).toHaveCSS("opacity", "1")
      expect(await takesTaps(page)).toBe(true)
      const rail = await bar.boundingBox()
      const line = await page.locator("[data-last]").boundingBox()
      expect(rail!.x + rail!.width, "clear of the page").toBeLessThanOrEqual(
        line!.x
      )
    })
  }
})
