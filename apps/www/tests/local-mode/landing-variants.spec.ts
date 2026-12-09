/**
 * The landing's media in the reader's theme (C1925, #3792), observed in a
 * real browser with no script, since only a browser shows what it fetches.
 *
 * Every slot here has a light and a dark variant. The page shows the
 * device's, or the picked theme's, and never fetches the one it hides: a
 * still's hidden variant is `display: none` and lazy, and a clip's sources
 * load only the one the device's setting picks. A theme picked with no
 * script shows its variant of each still.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { landingMochi } from "@/landing/mochi"
import { MEDIA_PATH, SITE_BASE } from "@/landing/output"
import type { LandingMedia } from "@/landing/render"
import {
  landingSlotKeys,
  PHOTO,
  renderLanding,
  renderLandingHead,
} from "@/landing/render"
import type { ResolvedEpisode } from "@/landing/show"
import { SHOW, showFor } from "@/landing/show"
import { THEME_ICONS } from "@/landing/theme-icons"
import { landingThemes } from "@/landing/themes"
import { MEDIA_VARIANTS, variantKey } from "@/landing/variants"
import { LANDING_WORDS } from "@/landing/words"
import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { resumeData } from "@some-ui/resume"
import { SESSION_THEMES } from "@some-ui/styles/theme/registry"
import { sessionColours } from "@some-ui/styles/theme/sources"

import { REPO_ROOT } from "./harness"

const ORIGIN = "http://landing.test"

const show = showFor(
  SHOW,
  (path): unknown => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8")),
  false
)
if (!show.ok) throw new Error(show.problems.join("; "))
const episodes: ReadonlyArray<ResolvedEpisode> = show.episodes

// Every slot but the photo carries both variants, and no file of its own.
const slots = landingSlotKeys(LANDING_WORDS, episodes).filter(
  (k) => k !== PHOTO
)
const media: LandingMedia = new Map(
  slots.flatMap((key) =>
    MEDIA_VARIANTS.map(
      (v) =>
        [
          variantKey(key, v),
          { width: 1080, height: 1920, seconds: 20 },
        ] as const
    )
  )
)
const themes = landingThemes(SESSION_THEMES, sessionColours)

/** The page as Pages serves it, with no script. */
function page(): string {
  const template = readFileSync(
    join(REPO_ROOT, "apps/www/landing/index.html"),
    "utf8"
  ).replace(/<script type="module"[^>]*><\/script>/, "")
  return template
    .replace("<!--site:head-->", () =>
      renderLandingHead(LANDING_WORDS, episodes, themes)
    )
    .replace("<!--site:body-->", () =>
      renderLanding(
        resumeData.fullstack,
        landingMochi(),
        LANDING_WORDS,
        media,
        episodes,
        { themes, icons: THEME_ICONS }
      )
    )
    .replaceAll(SITE_BASE, "/")
}

/** A 1×1 PNG, for every still the page asks for. */
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/58BAwAI/AL+hc2rNAAAAABJRU5ErkJggg==",
  "base64"
)

/**
 * A one-frame 16×16 MP4, for every clip the page asks for. A clip that
 * failed to load would send the browser on to its next source, so each must
 * play.
 */
const FRAME = Buffer.from(
  "AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMNbW9vdgAAAGxtdmhkAAAAAA" +
    "AAAAAAAAAAAAAD6AAAACgAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAA" +
    "AAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAjd0cmFrAA" +
    "AAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAACgAAAAAAAAAAAAAAAAAAAAAAAEAAAAA" +
    "AAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbH" +
    "N0AAAAAAAAAAEAAAAoAAAAAAABAAAAAAGvbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAy" +
    "AAAAAgBVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZX" +
    "IAAAABWm1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAA" +
    "AQAAAAx1cmwgAAAAAQAAARpzdGJsAAAAtnN0c2QAAAAAAAAAAQAAAKZhdmMxAAAAAAAAAA" +
    "EAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFUxhdmM2MC4zMS4xMDIgbGli" +
    "eDI2NAAAAAAAAAAAAAAAGP//AAAALGF2Y0MBQsAK/+EAFWdCwAraewEQAAADABAAAAMDIP" +
    "EiagEABGjOD8gAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAHfsAAB37AAAAAYc3R0" +
    "cwAAAAAAAAABAAAAAQAAAgAAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAEAAAABAAAAFHN0c3" +
    "oAAAAAAAACZgAAAAEAAAAUc3RjbwAAAAAAAAABAAADPQAAAGJ1ZHRhAAAAWm1ldGEAAAAA" +
    "AAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALWlsc3QAAAAlqXRvbwAAAB" +
    "1kYXRhAAAAAQAAAABMYXZmNjAuMTYuMTAwAAAACGZyZWUAAAJubWRhdAAAAlQGBf//UNxF" +
    "6b3m2Ui3lizYINkj7u94MjY0IC0gY29yZSAxNjQgcjMxMDggMzFlMTlmOSAtIEguMjY0L0" +
    "1QRUctNCBBVkMgY29kZWMgLSBDb3B5bGVmdCAyMDAzLTIwMjMgLSBodHRwOi8vd3d3LnZp" +
    "ZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvcHRpb25zOiBjYWJhYz0wIHJlZj0xIGRlYmxvY2" +
    "s9MDowOjAgYW5hbHlzZT0wOjAgbWU9ZGlhIHN1Ym1lPTAgcHN5PTEgcHN5X3JkPTEuMDA6" +
    "MC4wMCBtaXhlZF9yZWY9MCBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVsbGlzPTAgOH" +
    "g4ZGN0PTAgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9v" +
    "ZmZzZXQ9MCB0aHJlYWRzPTEgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz" +
    "0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0" +
    "cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0wIHdlaWdodHA9MCBrZXlpbnQ9MjUwIGtleWludF" +
    "9taW49MjUgc2NlbmVjdXQ9MCBpbnRyYV9yZWZyZXNoPTAgcmM9Y3JmIG1idHJlZT0wIGNy" +
    "Zj0yMy4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz" +
    "0xLjQwIGFxPTAAgAAAAApliIQ6JigACQLg",
  "base64"
)

/** Opens the page, and returns each media key it asks for, as it asks. */
async function open(p: Page): Promise<Set<string>> {
  const html = page()
  const asked = new Set<string>()
  await p.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname
    const at = path.indexOf(`/${MEDIA_PATH}`)
    if (at === -1)
      return route.fulfill({ contentType: "text/html", body: html })
    asked.add(path.slice(at + MEDIA_PATH.length + 1))
    return path.endsWith(".mp4")
      ? route.fulfill({ contentType: "video/mp4", body: FRAME })
      : route.fulfill({ contentType: "image/png", body: PIXEL })
  })
  await p.goto(`${ORIGIN}/`)
  await expect(p.locator("h1")).toBeVisible()
  // Lazy stills near the view load once laid out.
  await p.waitForLoadState("networkidle")
  return asked
}

const of = (asked: Set<string>, variant: string): Array<string> =>
  [...asked].filter((k) => k.includes(`/${variant}/`))

for (const [scheme, other] of [
  ["light", "dark"],
  ["dark", "light"],
] as const) {
  test(`with the device ${scheme}, fetches its variant and never the ${other} one`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      colorScheme: scheme,
      viewport: { width: 1280, height: 900 },
    })
    try {
      const asked = await open(await context.newPage())
      expect(of(asked, scheme).length).toBeGreaterThan(0)
      // A clip as much as a still.
      expect(of(asked, scheme).some((k) => k.endsWith(".mp4"))).toBe(true)
      expect(of(asked, scheme).some((k) => k.endsWith(".png"))).toBe(true)
      expect(of(asked, other)).toEqual([])
    } finally {
      await context.close()
    }
  })
}

test("a theme picked with no script shows its variant of each still", async ({
  browser,
}) => {
  const context = await browser.newContext({
    colorScheme: "light",
    viewport: { width: 1280, height: 900 },
  })
  try {
    const p = await context.newPage()
    const asked = await open(p)
    expect(of(asked, "dark")).toEqual([])
    const still = p.locator(".feature .pic img.still").first()
    await expect(still).toHaveAttribute("data-variant", "light")
    await expect(still).toBeVisible()
    const night = themes.find((t) => t.id === "mochi-night")
    if (night === undefined) throw new Error("no Mochi Night")
    await p.locator(".themes-toggle").click()
    await p.locator(`label[for="theme-${night.id}"]`).click()
    await expect(still).toBeHidden()
    const dark = p.locator('.feature .pic img.still[data-variant="dark"]')
    await expect(dark.first()).toBeVisible()
    await expect
      .poll(() => of(asked, "dark").some((k) => k.endsWith(".png")))
      .toBe(true)
  } finally {
    await context.close()
  }
})
