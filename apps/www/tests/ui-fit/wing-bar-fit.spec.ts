/**
 * Does the wing bar get out of the way of a page being read (#4357), and does
 * Speak, its last tab, move nothing (#4724)? What it measures:
 * docs/ui-fit/README.md, 2g.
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

    test(`goes on the way down, returns on the way up, and moves nothing, ${at}`, async ({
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
      await expect(
        page.getByRole("button", { name: "Every scenario" })
      ).toBeVisible()
      await expect(bar).toHaveCSS("opacity", "1")
      // The link tapped still holds focus, which must not hold the bar.
      await scroll(page, 600)
      await expect(bar).toHaveCSS("opacity", "0")

      await back.dispatchEvent("click")
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(left)
      await expect(bar).toHaveCSS("opacity", "1")

      // Another view of the same page, by its search.
      await page
        .getByRole("button", { name: "Other view" })
        .dispatchEvent("click")
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
      await scroll(page, 600)
      await expect(bar).toHaveCSS("opacity", "0")
      await back.dispatchEvent("click")
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(left)
      await expect(bar).toHaveCSS("opacity", "1")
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
      await expect(
        bar.getByRole("button", { name: "Speak a note" })
      ).toBeFocused()
      await expect(bar).toHaveCSS("opacity", "1")
      expect(await takesTaps(page)).toBe(true)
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

test.describe("Speak is a tab of the bar, and moves nothing (#4724)", () => {
  PAGE.skipUnbuilt()

  const bars = (page: Page): Locator =>
    page.getByRole("navigation", { name: "Jobs" })
  /** Each tab but Speak, and the page's lines on screen. */
  const still = (page: Page): Promise<ReadonlyArray<string>> =>
    page.evaluate(() =>
      [...document.querySelectorAll("nav, nav a, li:nth-child(-n+8)")].map(
        (each) => JSON.stringify(each.getBoundingClientRect())
      )
    )

  for (const phone of PHONE_VIEWPORTS) {
    const at = `at ${phone.name} (${phone.width}x${phone.height})`
    const size = { width: phone.width, height: phone.height }

    test(`only its own tab changes, and the bar stays, ${at}`, async ({
      page,
    }) => {
      await page.setViewportSize(size)
      await page.goto(PAGE.url("speak"), { waitUntil: "load" })
      await expect(bars(page)).toBeVisible()
      const before = await still(page)
      await bars(page).getByRole("button", { name: "Speak a note" }).click()
      const stop = bars(page).getByRole("button", { name: /^Stop/ })
      await expect(stop).toHaveText("0:01")
      expect(await still(page)).toEqual(before)

      await scroll(page, 600)
      await expect(bars(page)).toHaveCSS("opacity", "1")
      await expect(bars(page)).toHaveAttribute("data-wing-bar", "shown")
      await stop.click()
      await expect(page.getByRole("status")).toBeVisible()
      await expect(
        bars(page).getByRole("button", { name: "Speak a note" })
      ).toHaveText("Speak")
    })

    test(`leaves one closed line at the page's end, ${at}`, async ({
      page,
    }) => {
      await page.setViewportSize(size)
      await page.goto(PAGE.url("speak"), { waitUntil: "load" })
      await expect(bars(page)).toBeVisible()
      const before = await still(page)
      const resting = await bars(page).boundingBox()
      await bars(page).getByRole("button", { name: "Speak a note" }).click()
      await expect(
        bars(page).getByRole("button", { name: /^Stop/ })
      ).toHaveText("0:01")
      await bars(page).getByRole("button", { name: /^Stop/ }).click()
      const line = page.getByRole("button", { name: /^1 note, today/ })
      await expect(line).toBeAttached()
      expect(await still(page), "the page stays put").toEqual(before)

      await scroll(page, 6_000)
      const end = async (): Promise<number> => {
        const box = await line.locator("..").boundingBox()
        return box!.y + box!.height
      }
      // Beside a rail it may reach the foot of the screen.
      const foot =
        phone.height < phone.width ? phone.height : Math.ceil(resting!.y)
      await expect.poll(end, "clear of the bar").toBeLessThanOrEqual(foot)
      await line.click()
      await expect(
        page.getByRole("button", { name: /^Let it go the note/ })
      ).toBeVisible()
      await expect(
        page.getByRole("button", { name: /^Play the/ })
      ).toBeVisible()
      await page.getByRole("button", { name: /^Let it go the note/ }).click()
      await expect(line).toBeHidden()
    })

    test(`keeps the line clear of a button floating over its page, ${at}`, async ({
      page,
    }) => {
      await page.setViewportSize(size)
      await page.goto(PAGE.url("speak-over-float"), { waitUntil: "load" })
      const nav = page.getByRole("navigation", { name: "Studio" })
      await nav.getByRole("button", { name: "Speak a note" }).click()
      const stop = nav.getByRole("button", { name: /^Stop/ })
      await expect(stop).toHaveText("0:01")
      await stop.click()
      const line = page.getByRole("button", { name: /^1 note, today/ })
      await expect(line).toBeAttached()
      await scroll(page, 6_000)
      const float = page.locator(".above-wing-bar")
      await expect
        .poll(async () => {
          const [end, over] = [
            await line.locator("..").boundingBox(),
            await float.boundingBox(),
          ]
          return over!.y - (end!.y + end!.height)
        })
        .toBeGreaterThanOrEqual(0)
    })

    test(`is in the same place under an open sheet, ${at}`, async ({
      page,
    }) => {
      await page.setViewportSize(size)
      await page.goto(PAGE.url("speak"), { waitUntil: "load" })
      const resting = await bars(page).boundingBox()
      // Every frame from the tap until the sheet has settled, and as it goes.
      const places = (): Promise<ReadonlyArray<string>> =>
        page.evaluate(
          () =>
            new Promise((done) => {
              const seen = new Set<string>()
              const end = performance.now() + 700
              const look = (): void => {
                for (const bar of document.querySelectorAll(
                  "[role=dialog] [data-wing-bar]"
                )) {
                  const { x, y, width, height } = bar.getBoundingClientRect()
                  seen.add(JSON.stringify({ x, y, width, height }))
                }
                if (performance.now() < end) requestAnimationFrame(look)
                else done([...seen])
              }
              look()
            })
        )
      const opening = places()
      await page.getByRole("button", { name: "Open the sheet" }).click()
      expect(await opening, "never moves as it opens").toEqual([
        JSON.stringify(resting),
      ])
      const closing = places()
      await page.keyboard.press("Escape")
      expect(await closing, "nor as it closes").toEqual([
        JSON.stringify(resting),
      ])
      await page.getByRole("button", { name: "Open the sheet" }).click()
      const sheet = page.getByRole("dialog", { name: "A sheet" })
      const bar = sheet.getByRole("navigation", { name: "Jobs" })
      await expect(
        sheet.getByRole("button", { name: "The last button" })
      ).toBeVisible()
      await page.waitForTimeout(600)
      const last = await sheet
        .getByRole("button", { name: "The last button" })
        .boundingBox()
      const clear =
        phone.height < phone.width
          ? resting!.x + resting!.width <= last!.x
          : last!.y + last!.height <= resting!.y
      expect(clear, "the sheet's own is clear of the bar").toBe(true)

      await bar.getByRole("button", { name: "Speak a note" }).click()
      await expect(bar.getByRole("button", { name: /^Stop/ })).toHaveText(
        "0:01"
      )
      await expect(sheet).toBeVisible()
      await bar.getByRole("button", { name: /^Stop/ }).click()

      await bar.getByRole("link", { name: "Jobs" }).click()
      await expect(sheet).toBeHidden()
      await expect(
        page.getByRole("button", { name: "Open the sheet" })
      ).toBeHidden()
    })
  }
})

/**
 * The windows Self and Jobs are used in. The window a page has is the screen less the phone's own bars: an 800px
 * screen leaves 752 with a gesture bar and 728 with three buttons.
 */
const WINDOWS = [
  // Too short for the whole Log: its Save is still never under the bar.
  { width: 320, height: 560 },
  { width: 360, height: 640 },
  { width: 360, height: 728 },
  { width: 360, height: 752 },
  { width: 360, height: 780 },
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 412, height: 915 },
]

test.describe("a page that gained the bar keeps its main button clear of it (#4724)", () => {
  PAGE.skipUnbuilt()
  for (const [panel, side, main] of [
    ["bar-aph", "Mine", /^Save/],
    ["bar-aph", "Theirs", /^Save/],
    ["bar-scout", null, "Start talking"],
  ] as const)
    for (const size of WINDOWS)
      test(`${panel} ${side ?? ""} at ${size.width}x${size.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(size)
        await page.goto(PAGE.url(panel), { waitUntil: "load" })
        if (side !== null)
          await page
            .getByRole("radio", { name: new RegExp(`^${side}`) })
            .click()
        const button = await page
          .getByRole("button", { name: main })
          .boundingBox()
        // The wing's bar, not its strip of views, which has its name too.
        const bar = await page.locator("[data-wing-bar]").boundingBox()
        expect(button!.y).toBeGreaterThan(0)
        expect(button!.y + button!.height).toBeLessThanOrEqual(bar!.y)
        // And nothing else is under it, where the page fits at all.
        if (side === null || size.height < 728) return
        for (const key of ["00", "0", "Delete digit"])
          await page
            .getByRole("button", { name: key, exact: true })
            .click({ trial: true, timeout: 1_000 })
        expect(await page.evaluate(() => window.scrollY)).toBe(0)
      })
})

test.describe("Self's Log keeps its place once a note was said on it (#4724)", () => {
  PAGE.skipUnbuilt()
  for (const size of WINDOWS.filter(({ height }) => height >= 728))
    test(`at ${size.width}x${size.height}`, async ({ page }) => {
      await page.setViewportSize(size)
      await page.goto(PAGE.url("bar-aph"), { waitUntil: "load" })
      const bar = page.locator("[data-wing-bar]")
      const places = (): Promise<ReadonlyArray<unknown>> =>
        Promise.all(
          ["1", "0", "Delete digit", /^Save/].map((name) =>
            page.getByRole("button", { name, exact: true }).boundingBox()
          )
        )
      const before = await places()
      await bar.getByRole("button", { name: "Speak a note" }).click()
      const stop = bar.getByRole("button", { name: /^Stop/ })
      await expect(stop).toHaveText("0:01")
      await stop.click()
      const line = page.getByRole("button", { name: /^1 note, today/ })
      await expect(line).toBeAttached()
      expect(await places()).toEqual(before)
      await scroll(page, 6_000)
      const box = (await line.boundingBox())!
      const over = (await bar.boundingBox())!
      await expect(bar).toBeVisible()
      expect(box.y + box.height).toBeLessThanOrEqual(over.y)
    })
})

test.describe("Self's Log with the phone's text made larger (#4724)", () => {
  PAGE.skipUnbuilt()
  for (const scale of [1, 1.15, 1.3, 2])
    test(`hides none of the figure at ${scale}x`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 })
      await page.goto(PAGE.url("bar-aph"), { waitUntil: "load" })
      for (const key of ["8", "8", "8", "8", "8"])
        await page.getByRole("button", { name: key, exact: true }).click()
      // As Android's text size reaches the page: every size, as computed.
      await page.evaluate((by) => {
        const all = [...document.querySelectorAll<HTMLElement>("body *")]
        const sizes = all.map((each) => getComputedStyle(each).fontSize)
        for (const [n, each] of all.entries())
          each.style.fontSize = `${Number.parseFloat(sizes[n] ?? "") * by}px`
      }, scale)
      const text = page.getByText("88,888").last()
      const line = (await text.locator("..").boundingBox())!
      // As wide as its digits, and as tall as its line: a font's box is taller.
      const figure = {
        ...(await text.boundingBox())!,
        y: line.y,
        height: line.height,
      }
      expect(figure.x).toBeGreaterThanOrEqual(0)
      expect(figure.x + figure.width).toBeLessThanOrEqual(360)
      for (const name of ["Minus 100", "Plus 100"]) {
        const step = (await page.getByRole("button", { name }).boundingBox())!
        const apart =
          step.x + step.width <= figure.x ||
          step.x >= figure.x + figure.width ||
          step.y + step.height <= figure.y ||
          step.y >= figure.y + figure.height
        expect(apart, name).toBe(true)
      }
    })
})

test.describe("the bar is gone while the keyboard is up (#4724)", () => {
  PAGE.skipUnbuilt()
  for (const size of [
    { width: 360, height: 800, typing: 440 },
    { width: 390, height: 844, typing: 480 },
    // The room left is wider than it is tall, as if the phone lay on its side.
    { width: 412, height: 915, typing: 400 },
  ])
    test(`over a sheet's field at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size)
      await page.goto(PAGE.url("bar-aph-history"), { waitUntil: "load" })
      await page
        .getByRole("button", { name: "7:00: Awaiting theirs" })
        .first()
        .click()
      const sheet = page.getByRole("dialog")
      const bar = sheet.locator("[data-wing-bar]")
      await expect(bar).toBeVisible()
      const note = sheet.getByRole("textbox", { name: "Note" })
      await note.focus()
      await expect(bar, "no keyboard yet").toBeVisible()
      // Android gives the keyboard its room out of the window's.
      await page.setViewportSize({ width: size.width, height: size.typing })
      await expect(bar).toBeHidden()
      await note.scrollIntoViewIfNeeded()
      const box = await note.boundingBox()
      expect(box!.y + box!.height).toBeLessThanOrEqual(size.typing)

      // A tap takes the focus before it is over: the bar is not back under it.
      const remove = sheet.getByRole("button", { name: "Remove from the log" })
      await remove.scrollIntoViewIfNeeded()
      await remove.hover()
      await page.mouse.down()
      await expect(note).not.toBeFocused()
      await expect(bar).toBeHidden()
      await page.mouse.up()
      await expect(remove).toHaveCount(0)

      await page.setViewportSize(size)
      await expect(bar).toBeVisible()
    })
})
