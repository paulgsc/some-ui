/**
 * The composer's bottom tab bar (`BottomTabBar`, @some-ui/shared) gets out of
 * the way of a pane being read, in a real browser: only one says whether a
 * tab's focus is the keyboard's (`:focus-visible`) or a tap's.
 *
 * TAB1: a pane scrolled down hides the bar, a tab tapped before it or not,
 * unless the keyboard's focus is on a tab; that keeps the bar shown until it
 * leaves the tab, a tap on the same one included.
 *
 * - Family: how the focus on the bar came (none, a tap on a tab, the
 *   keyboard, a key after a tap, a tap after the keyboard) and the way the
 *   pane scrolls.
 * - Proof: this spec, each way the focus came.
 */

import { expect, test } from "@playwright/test"
import type { Locator, Page } from "@playwright/test"

import { signIn, startAppServer, stopAppServer } from "./harness"

test.use({
  viewport: { width: 390, height: 640 },
  hasTouch: true,
  isMobile: true,
})

test.beforeAll(async () => {
  await startAppServer()
})

test.afterAll(() => {
  stopAppServer()
})

const tab = (page: Page, name: string): Locator =>
  page.getByRole("tab", { name: new RegExp(`^${name}(,|$)`) })

const bar = (page: Page): Locator => page.locator("[data-shown]")

const scrollTo = (page: Page, top: number): Promise<void> =>
  page.locator('[data-scroll-intent="editor"]').evaluate((box, to) => {
    box.scrollTop = to
  }, top)

/** Opens Arrange's advanced timeline, the one pane that really scrolls. */
async function openTimeline(page: Page): Promise<void> {
  await signIn(page)
  const cards = page.locator("#composer-pane-browse .grid > button")
  await cards.nth(0).tap()
  await expect(tab(page, "Added")).toHaveAccessibleName(/1/)
  await cards.nth(0).tap()
  await tab(page, "Arrange").tap()
  await page.getByRole("switch").tap()
  await expect(bar(page)).toHaveAttribute("data-shown", "true")
}

test.describe("the tab bar gets out of the way (TAB1)", () => {
  test("with no focus on it, down hides it and up brings it back", async ({
    page,
  }) => {
    await openTimeline(page)
    await scrollTo(page, 150)
    await expect(bar(page)).toHaveAttribute("data-shown", "false")
    await scrollTo(page, 60)
    await expect(bar(page)).toHaveAttribute("data-shown", "true")
  })

  test("after a tap on a tab, down hides it and up brings it back", async ({
    page,
  }) => {
    await openTimeline(page)
    await tab(page, "Review").tap()
    await tab(page, "Arrange").tap()
    await expect(tab(page, "Arrange")).toBeFocused()
    await scrollTo(page, 150)
    await expect(bar(page)).toHaveAttribute("data-shown", "false")
    await scrollTo(page, 60)
    await expect(bar(page)).toHaveAttribute("data-shown", "true")
  })

  test("a key pressed on a tapped tab brings it back", async ({ page }) => {
    await openTimeline(page)
    await tab(page, "Review").tap()
    await tab(page, "Arrange").tap()
    await scrollTo(page, 150)
    await expect(bar(page)).toHaveAttribute("data-shown", "false")
    await page.keyboard.press("Shift")
    await expect(bar(page)).toHaveAttribute("data-shown", "true")
  })

  test("the keyboard's focus on a tab keeps it shown", async ({ page }) => {
    await openTimeline(page)
    await tab(page, "Review").focus()
    await page.keyboard.press("Shift+Tab")
    await expect(tab(page, "Arrange")).toBeFocused()
    await scrollTo(page, 150)
    // The pane's own scroll is read a frame later: let it land first.
    await page.waitForTimeout(300)
    await expect(bar(page)).toHaveAttribute("data-shown", "true")

    await tab(page, "Arrange").tap()
    await scrollTo(page, 220)
    await page.waitForTimeout(300)
    await expect(bar(page)).toHaveAttribute("data-shown", "true")
  })
})
