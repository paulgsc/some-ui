/**
 * EF2 (`@some-ui/video-render`'s `interview-essay-fit.ts`): the model never
 * says a scene of the interview essay it sets is shorter than the stage's
 * real frame draws it, and no such scene of an essay it accepts overflows,
 * for the essays of `./panel-page/interview-essays.ts`: the sample, each
 * text grown to the most it accepts and through each size it sets, and
 * every transcript and script far past what the frame holds, clamped. The
 * page computes the model, being built with the stage; this reads what it
 * publishes.
 *
 *   pnpm --filter www build:fit
 *   pnpm --filter www test:ui-fit tests/ui-fit/interview-essay-fit.spec.ts
 */

import { expect, test, type Page } from "@playwright/test"

import { expectHeld as held } from "./essay-fit-drawn"
import { INTERVIEW_ESSAY_STAGE_FIXTURE, servePanelPage } from "./harness"

const PAGE = servePanelPage()

test.describe.configure({ timeout: 20 * 60 * 1000 })

const expectHeld = (page: Page, name: string): Promise<boolean> =>
  held(page, `${PAGE.url(INTERVIEW_ESSAY_STAGE_FIXTURE)}&essay=${name}`, name)

test.describe("EF2: the interview essay's model holds the frame the stage draws", () => {
  PAGE.skipUnbuilt()

  test.beforeEach(async ({ page }) => {
    PAGE.expectBuilt()
    await page.setViewportSize({ width: 1920, height: 1080 })
  })

  test("the sample essay", async ({ page }) => {
    expect(await expectHeld(page, "sample")).toBe(true)
  })

  test("every text at the most the model accepts, at each size, and every take at length", async ({
    page,
  }) => {
    await page.goto(`${PAGE.url(INTERVIEW_ESSAY_STAGE_FIXTURE)}&essay=none`)
    const limits = Number(
      await page
        .locator("[data-essay-fit-limits]")
        .getAttribute("data-essay-fit-limits")
    )
    expect(limits).toBeGreaterThan(10)
    for (let n = 1; n <= limits; n += 1)
      expect(await expectHeld(page, `limit-${String(n)}`)).toBe(true)
  })
})
