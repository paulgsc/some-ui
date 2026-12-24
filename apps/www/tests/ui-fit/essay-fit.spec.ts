/**
 * EF1 (`@some-ui/video-render`'s `essay-fit.ts`): the model never says a
 * question, best, beside or deep dive scene is shorter than the stage's real frame
 * draws it, and no such scene of an essay it accepts overflows or cuts off a
 * code line, for the essays of `./panel-page/essays.ts`. The page computes
 * the model, being built with the stage; this reads what it publishes.
 *
 *   pnpm --filter www build:fit
 *   pnpm --filter www test:ui-fit tests/ui-fit/essay-fit.spec.ts
 */

import { expect, test, type Page } from "@playwright/test"

import { expectHeld as held } from "./essay-fit-drawn"
import { ESSAY_STAGE_FIXTURE, servePanelPage } from "./harness"

const PAGE = servePanelPage()

test.describe.configure({ timeout: 4 * 60 * 1000 })

const expectHeld = (page: Page, name: string): Promise<boolean> =>
  held(page, `${PAGE.url(ESSAY_STAGE_FIXTURE)}#${name}`, name)

test.describe("EF1: the essay's model holds the frame the stage draws", () => {
  PAGE.skipUnbuilt()

  test.beforeEach(async ({ page }) => {
    PAGE.expectBuilt()
    await page.setViewportSize({ width: 1920, height: 1080 })
  })

  test("the sample essay", async ({ page }) => {
    expect(await expectHeld(page, "sample")).toBe(true)
  })

  test("points answered by takes of their own, each cited (RR24)", async ({
    page,
  }) => {
    expect(await expectHeld(page, "by-points")).toBe(true)
  })

  test("w47's HF-202, whose question scene ran past the frame (#3547)", async ({
    page,
  }) => {
    expect(await expectHeld(page, "hf-202")).toBe(true)
  })

  test("a fork scene holds its table and its place between A and A′ (RR29)", async ({
    page,
  }) => {
    await page.goto(`${PAGE.url(ESSAY_STAGE_FIXTURE)}#forks`, {
      waitUntil: "load",
    })
    const frame = page.locator("[data-fork] [data-scene]")
    await frame.first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    expect(await frame.count()).toBe(1)
    expect(await frame.first().getAttribute("data-overflow")).not.toBe("true")
  })

  test("every text and the code at the most the model accepts", async ({
    page,
  }) => {
    await page.goto(`${PAGE.url(ESSAY_STAGE_FIXTURE)}#none`)
    const limits = Number(
      await page
        .locator("[data-essay-fit-limits]")
        .getAttribute("data-essay-fit-limits")
    )
    expect(limits).toBeGreaterThan(0)
    for (let n = 1; n <= limits; n += 1)
      expect(await expectHeld(page, `limit-${String(n)}`)).toBe(true)
  })
})
