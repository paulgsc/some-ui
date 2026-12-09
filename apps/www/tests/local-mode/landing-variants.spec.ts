/**
 * The landing's media in the reader's theme (C1925, C1926, #3792), observed
 * in a real browser, since only a browser shows what it fetches.
 *
 * Every slot here has a light and a dark variant. The page shows the
 * device's, or the picked theme's, and fetches only the one it shows: each
 * slot is one element whose sources the device's setting picks, so this
 * holds with scripting off as much as on. The page's own script (bundled
 * here from enhance.ts) moves each slot to a picked theme's variant, and
 * gives a themed clip whose source fails its title card.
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
import type { Browser, Page } from "@playwright/test"
import { resumeData } from "@some-ui/resume"
import { SESSION_THEMES } from "@some-ui/styles/theme/registry"
import { sessionColours } from "@some-ui/styles/theme/sources"
import { build } from "vite"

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

/** The page's one script, as the Pages build bundles it. */
let script = ""
test.beforeAll(async () => {
  const out = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      minify: false,
      lib: {
        entry: join(REPO_ROOT, "apps/www/src/landing/enhance.ts"),
        formats: ["es"],
        fileName: "enhance",
      },
    },
  })
  const [first] = Array.isArray(out) ? out : [out]
  if (!("output" in first)) throw new Error("enhance.ts did not bundle")
  script = first.output[0].code
})

/** The page as Pages serves it, its script served at /enhance.js. */
function page(): string {
  const template = readFileSync(
    join(REPO_ROOT, "apps/www/landing/index.html"),
    "utf8"
  ).replace(
    /<script type="module"[^>]*><\/script>/,
    '<script type="module" src="/enhance.js"></script>'
  )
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

type Opened = { readonly page: Page; readonly asked: Set<string> }

/**
 * Opens the page in a fresh context, and returns each media key it asks
 * for, as it asks. `failing` media answer 404.
 */
async function open(
  browser: Browser,
  options: {
    readonly scheme: "light" | "dark"
    readonly js: boolean
    readonly failing?: (key: string) => boolean
  }
): Promise<Opened> {
  const context = await browser.newContext({
    colorScheme: options.scheme,
    javaScriptEnabled: options.js,
    viewport: { width: 1280, height: 900 },
  })
  const p = await context.newPage()
  // The page draws each pool's snacks from Math.random: one fixed draw, so
  // every run shows the same faces, themed clips among them.
  await p.addInitScript(() => {
    Math.random = (): number => 0.25
  })
  const html = page()
  const asked = new Set<string>()
  await p.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/enhance.js")
      return route.fulfill({ contentType: "text/javascript", body: script })
    const at = path.indexOf(`/${MEDIA_PATH}`)
    if (at === -1)
      return route.fulfill({ contentType: "text/html", body: html })
    const key = path.slice(at + MEDIA_PATH.length + 1)
    asked.add(key)
    if (options.failing?.(key) === true) return route.fulfill({ status: 404 })
    return key.endsWith(".mp4")
      ? route.fulfill({ contentType: "video/mp4", body: FRAME })
      : route.fulfill({ contentType: "image/png", body: PIXEL })
  })
  await p.goto(`${ORIGIN}/`)
  await expect(p.locator("h1")).toBeVisible()
  await p.waitForLoadState("networkidle")
  return { page: p, asked }
}

const of = (asked: Set<string>, variant: string): Array<string> =>
  [...asked].filter((k) => k.includes(`/${variant}/`))

for (const js of [false, true])
  for (const [scheme, other] of [
    ["light", "dark"],
    ["dark", "light"],
  ] as const)
    test(`with the device ${scheme} and scripting ${js ? "on" : "off"}, fetches its variant and never the ${other} one`, async ({
      browser,
    }) => {
      const { page: p, asked } = await open(browser, { scheme, js })
      try {
        expect(of(asked, scheme).some((k) => k.endsWith(".mp4"))).toBe(true)
        expect(of(asked, scheme).some((k) => k.endsWith(".png"))).toBe(true)
        expect(of(asked, other)).toEqual([])
      } finally {
        await p.context().close()
      }
    })

test("the script moves each slot to a picked theme's variant", async ({
  browser,
}) => {
  const { page: p, asked } = await open(browser, { scheme: "light", js: true })
  try {
    expect(of(asked, "dark")).toEqual([])
    const still = p.locator(".feature .pic img.still").first()
    const clip = p.locator(".show video.media[data-themed]").first()
    expect(
      await still.evaluate((img: HTMLImageElement) => img.currentSrc)
    ).toContain("/light/")
    await p.locator(".themes-toggle").click()
    await p.locator('label[for="theme-mochi-night"]').click()
    await expect
      .poll(() => still.evaluate((img: HTMLImageElement) => img.currentSrc))
      .toContain("/dark/")
    await expect
      .poll(() => clip.evaluate((v: HTMLVideoElement) => v.currentSrc))
      .toContain("/dark/")
    await expect
      .poll(() => of(asked, "dark").some((k) => k.endsWith(".mp4")))
      .toBe(true)
  } finally {
    await p.context().close()
  }
})

for (const scheme of ["light", "dark"] as const)
  test(`with the device ${scheme}, no themed face fails, and a clip shows`, async ({
    browser,
  }) => {
    const { page: p } = await open(browser, { scheme, js: true })
    try {
      const clips = p
        .locator(".aperture[data-themed]")
        .filter({ has: p.locator("video.media") })
      expect(await clips.count()).toBeGreaterThan(0)
      // A source the browser passes over for this device is no failure.
      await expect(p.locator('.aperture[data-state="failed"]')).toHaveCount(0)
      await expect(clips.first()).toHaveAttribute("data-state", "ready")
    } finally {
      await p.context().close()
    }
  })

test("a themed clip whose source for this device fails gives way to its title card", async ({
  browser,
}) => {
  const { page: p } = await open(browser, {
    scheme: "dark",
    js: true,
    failing: (key) => key.endsWith(".mp4") && key.includes("/dark/"),
  })
  try {
    const clips = p
      .locator(".aperture[data-themed]")
      .filter({ has: p.locator("video.media") })
    expect(await clips.count()).toBeGreaterThan(0)
    await expect(
      clips.and(p.locator(':not([data-state="failed"])'))
    ).toHaveCount(0)
  } finally {
    await p.context().close()
  }
})
