/**
 * The landing (PAGES, #3401): what the public site's front page says, read
 * from `renderLanding` on the résumé's real data and the show resolved
 * against its real walkthroughs, so a change to any of them shows here.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { DECK_QUERY } from "@/landing/deck"
import { pageFilterFigureKey } from "@/landing/frozen-evidence"
import { COMIC_INSETS } from "@/landing/investigation-comic"
import { landingMochi, mochiSvg } from "@/landing/mochi"
import { SITE_BASE } from "@/landing/output"
import type { LandingAsset, LandingMedia } from "@/landing/render"
import {
  escapeHtml,
  landingSlotKeys,
  pairTall,
  PHOTO,
  previewKey,
  renderLanding,
  renderLandingHead,
  TALL,
  WIDE_MOTION,
} from "@/landing/render"
import type { ResolvedEpisode } from "@/landing/show"
import { SHOW, showFor } from "@/landing/show"
import {
  PORTFOLIO_STORIES,
  storyRecording,
  storyStill,
} from "@/landing/stories"
import { variantKey } from "@/landing/variants"
import { LANDING_WORDS } from "@/landing/words"
import { resumeData } from "@some-ui/resume"
import { MOCHI_BODY } from "@some-ui/styles/brand/mark"
import { describe, expect, it } from "vitest"

const ROOT = join(import.meta.dirname, "../../../../..")

// The whole show, drafts included, as the owner's preview draws it.
const resolved = showFor(
  SHOW,
  (path): unknown => JSON.parse(readFileSync(join(ROOT, path), "utf8")),
  true
)
if (!resolved.ok) throw new Error(resolved.problems.join("; "))
const EPISODES: ReadonlyArray<ResolvedEpisode> = resolved.episodes

const resume = resumeData.fullstack
const page = renderLanding(
  resume,
  landingMochi(),
  LANDING_WORDS,
  new Map(),
  EPISODES
)

/** The show's first scene with a clip on its left face and a still on its right. */
const clipScene = EPISODES.flatMap((e) => e.scenes).find(
  (s) => s.faces[0].key.endsWith(".mp4") && s.faces[1].key.endsWith(".png")
)
if (clipScene === undefined)
  throw new Error("no scene shows a clip beside a still")
const firstFaces = clipScene.faces
/** The pools' snacks that show that scene's clip: each is in its pool's template too. */
const POOLED = EPISODES.flatMap((e) => e.pool?.snacks ?? []).filter(
  (s) => s.faces[0].key === firstFaces[0].key
).length
/**
 * The dashboard band's plate rules (C1443) in a head's CSS: each plate's
 * class and the tracks it names, in order. Read with one fixed pattern, so
 * nothing taken from the page is ever read as a pattern itself.
 */
const plateRules = (
  css: string
): Array<{ plate: string; names: Array<string> }> =>
  [...css.matchAll(/\.dash-band \.(s-\d+) \{ animation-name: ([^;]+);/g)].map(
    (m) => ({ plate: m[1], names: m[2].split(", ") })
  )

/** A build given that scene's two faces, the first gap's still and the photo. */
const MEDIA: LandingMedia = new Map([
  [firstFaces[0].key, { width: 1080, height: 1920 }],
  [firstFaces[1].key, { width: 800, height: 600 }],
  [pageFilterFigureKey("pf-comic-settled.png"), { width: 800, height: 600 }],
  [PHOTO, null],
])
/** A build that carries every asset the page names, so every link is drawn. */
const full = renderLanding(
  resume,
  landingMochi(),
  LANDING_WORDS,
  new Map(
    landingSlotKeys(LANDING_WORDS, EPISODES).map((key) => [
      key,
      key === PHOTO
        ? null
        : {
            width: 1080,
            height: 1920,
            ...(key.startsWith("clips/stories/") ? { seconds: 12 } : {}),
          },
    ])
  ),
  EPISODES
)
const withMedia = renderLanding(
  resume,
  landingMochi(),
  LANDING_WORDS,
  MEDIA,
  EPISODES
)

describe("renderLanding", () => {
  it("says who, what, and how to reach them before anything else", () => {
    const header = page.slice(0, page.indexOf("<main>"))
    expect(header).toContain(`<h1>${resume.profile.name}</h1>`)
    expect(header).toContain(escapeHtml(LANDING_WORDS.role))
    expect(header).toContain(`href="mailto:${resume.profile.email}"`)
    expect(header).toContain(`href="https://${resume.profile.github}"`)
    expect(header).toContain('href="resume.pdf"')
    expect(header).toContain('href="resume/"')
  })

  it("has the photo slot, holding the mochi until a photo is bundled", () => {
    expect(page).toContain('data-slot="photo"')
    expect(page).toContain(`data-asset="${PHOTO}"`)
    expect(page).toContain(`d="${MOCHI_BODY}"`)
  })

  it("lets a reader send the mochi a hug, a button with no script, moving at every width where motion is allowed, and drops it for a photo (C1187, C1423)", () => {
    const slot = page.slice(
      page.indexOf('<figure class="photo"'),
      page.indexOf("</figure>", page.indexOf('<figure class="photo"'))
    )
    expect(slot).toContain(
      `<button type="button" class="hug" aria-label="${LANDING_WORDS.hug}">`
    )
    expect(slot).toContain('<span class="hug-heart" aria-hidden="true"><svg')
    expect(page).not.toMatch(/<script|onclick|onpointer/i)
    // The hug moves wherever motion is allowed, at every width, and by the
    // individual properties, never transform, which would stop the idle
    // loops.
    const template = readFileSync(
      join(import.meta.dirname, "../../../landing/index.html"),
      "utf8"
    )
    // The motion block, to its own closing brace.
    const open = template.indexOf(
      "@media (prefers-reduced-motion: no-preference) {"
    )
    let depth = 0
    let close = open
    for (let i = template.indexOf("{", open); i < template.length; i++) {
      if (template[i] === "{") depth++
      else if (template[i] === "}" && --depth === 0) {
        close = i
        break
      }
    }
    const moving = template.slice(open, close)
    // Not tied to a width: the hug and the idle loops play on a phone too.
    expect(moving).toMatch(/\.hug:active \.hug-body \{/)
    expect(moving).toMatch(/animation: mochi-blink /)
    expect(
      template.slice(template.indexOf(`@media ${WIDE_MOTION} {`))
    ).not.toMatch(/mochi-(blink|sway|lean) \d/)
    const pressed = [...template.matchAll(/\.hug:active[^{]*\{([^}]*)\}/g)]
    expect(pressed.length).toBeGreaterThan(1)
    for (const [rule, body] of pressed) {
      expect(body, rule).not.toMatch(/(^|[\s;{])transform\s*:/)
      if (/\b(scale|rotate|translate):/.test(body))
        expect(moving, rule).toContain(rule)
    }
    const withPhoto = renderLanding(
      resume,
      landingMochi(),
      LANDING_WORDS,
      new Map([[PHOTO, { width: 400, height: 400 }]])
    )
    expect(withPhoto).not.toContain('class="hug"')
    expect(withPhoto).toContain(
      `role="img" aria-label="${LANDING_WORDS.photoAlt}"`
    )
  })

  it("moves only the mochi's own named parts (C1186)", () => {
    const template = readFileSync(
      join(import.meta.dirname, "../../../landing/index.html"),
      "utf8"
    )
    const moved = [
      ...new Set(
        [...template.matchAll(/\[data-part="([a-z-]+)"\]/g)].map((m) => m[1])
      ),
    ]
    expect(moved.length).toBeGreaterThan(0)
    for (const part of moved)
      expect(mochiSvg()).toContain(`data-part="${part}"`)
  })

  it("shows the show, then the experience, then each gap under its own title, with a slot each (#3792)", () => {
    const projects = page.indexOf(escapeHtml(LANDING_WORDS.projectsTitle))
    const gaps = page.indexOf(escapeHtml(LANDING_WORDS.gapsTitle))
    expect(projects).toBeGreaterThan(-1)
    expect(gaps).toBeGreaterThan(projects)
    expect(gaps).toBeGreaterThan(
      page.indexOf(escapeHtml(LANDING_WORDS.experienceTitle))
    )
    for (const episode of EPISODES) {
      const at = page.indexOf(escapeHtml(episode.title))
      expect(at).toBeGreaterThan(projects)
      expect(at).toBeLessThan(gaps)
      for (const scene of episode.scenes)
        for (const face of scene.faces)
          expect(page).toContain(`data-asset="${face.key}"`)
    }
    for (const g of LANDING_WORDS.gaps) {
      expect(page.indexOf(escapeHtml(g.title))).toBeGreaterThan(gaps)
      expect(page).toContain(escapeHtml(g.summary))
    }
  })

  /** The stage: everything from its opening to the flat show. */
  const stageOf = (html: string): string =>
    html.slice(
      html.indexOf('<div class="stage">'),
      html.indexOf('<div class="flat">')
    )

  it("stages every episode as a copy face, and a pair of four-faced cubes (C1180)", () => {
    const stage = stageOf(page)
    const copyFaces = stage.match(/<section class="face copy"/g) ?? []
    expect(copyFaces).toHaveLength(EPISODES.length)
    const pairs = [
      ...stage.matchAll(
        /<div class="pair tk [^"]+" data-episode="([^"]+)" aria-hidden="true" style="--tall: [\d.]+">/g
      ),
    ]
    expect(pairs.map((m) => m[1])).toEqual(EPISODES.map((e) => e.id))
    // Each pair is two cubes of four faces, the episode's scenes first.
    expect(stage.match(/<div class="block block--cube">/g)).toHaveLength(
      EPISODES.length * 2
    )
    for (const episode of EPISODES) {
      const pair = stage.slice(stage.indexOf(`data-episode="${episode.id}"`))
      const cube = pair.slice(
        0,
        pair.indexOf(
          '<div class="block block--cube">',
          pair.indexOf('<div class="block block--cube">') + 1
        )
      )
      expect(cube.match(/<div class="face[ "]/g)).toHaveLength(4)
      for (const scene of episode.scenes)
        expect(cube).toContain(`data-asset="${scene.faces[0].key}" data-on="`)
      episode.scenes.forEach((_, s) =>
        expect(cube).toContain(`style="--i: ${String(s)}"`)
      )
    }
  })

  it("streams each scene's copy in the copy block, a line at a time", () => {
    const stage = stageOf(page)
    const streamed = [
      ...stage.matchAll(/<p class="line tk s-\d+">([^<]*)<\/p>/g),
    ].map((m) => m[1])
    for (const episode of EPISODES)
      for (const scene of episode.scenes) {
        expect(stage).toContain(`${escapeHtml(scene.title)}</span></p>`)
        for (const line of scene.narration)
          expect(streamed).toContain(escapeHtml(line))
      }
  })

  it("stands a skeleton where each episode's first faces will come, telling a clip from a still", () => {
    const blocks = [
      ...stageOf(page).matchAll(
        /<div class="skeletons tk s-\d+" data-episode="([a-z]+)" aria-hidden="true" style="[^"]*">([\s\S]*?)<div class="pair /g
      ),
    ]
    expect(blocks.map((b) => b[1])).toEqual(EPISODES.map((e) => e.id))
    for (const [k, episode] of EPISODES.entries()) {
      const block = blocks[k]?.[2] ?? ""
      const kinds = [...block.matchAll(/data-skeleton="([a-z]+)"/g)].map(
        (m) => m[1]
      )
      expect(kinds, episode.id).toEqual(
        episode.scenes[0]?.faces.map((f) => f.slot)
      )
      // A glyph each, and no words to take for content.
      expect(block.match(/<svg /g)).toHaveLength(2)
      const text = [...block.matchAll(/>([^<]*)</g)].map((m) => m[1].trim())
      expect(text.filter((t) => t !== "")).toEqual([])
    }
  })

  it("lays every scene flat for a phone and less motion: its copy, then its two faces", () => {
    const flat = page.slice(page.indexOf('<div class="flat">'))
    for (const episode of EPISODES)
      for (const scene of episode.scenes) {
        const at = flat.indexOf(`<h4>${escapeHtml(scene.title)}</h4>`)
        expect(at).toBeGreaterThan(-1)
        const block = flat.slice(
          at,
          flat.indexOf("</div>\n          </div>", at)
        )
        for (const face of scene.faces) {
          expect(block).toContain(`data-asset="${face.key}"`)
          expect(block).toContain(
            `<div class="caption"><p>${escapeHtml(face.label)}</p></div>`
          )
        }
      }
  })

  it("shows each slot's asset when the build carries it, and only then", () => {
    const [clip, still] = firstFaces
    expect(withMedia).toContain(
      `<video class="media" src="${SITE_BASE}media/${clip.key}"`
    )
    expect(withMedia).toContain(
      `<img class="media" src="${SITE_BASE}media/${still.key}"`
    )
    expect(withMedia).toContain(`<img src="${SITE_BASE}media/${PHOTO}"`)
    expect(withMedia).not.toContain('class="hug"')
    expect(withMedia).toContain("GitHub, with Page Filter on")
    expect(page).not.toMatch(/<video|<img/)
  })

  it("shows a slot's light and dark variants, each kept to its theme, the hidden one never fetched (C1925)", () => {
    const [clip, still] = firstFaces
    const android = LANDING_WORDS.features.find((f) =>
      f.actions.some((a) => a.kind === "demo")
    )
    const demo = android?.actions.find((a) => a.kind === "demo")
    if (android === undefined || demo?.kind !== "demo")
      throw new Error("no feature with a demo")
    const pair = (key: string): Array<[string, LandingAsset]> =>
      (["light", "dark"] as const).map((v) => [
        variantKey(key, v),
        {
          width: 1080,
          height: 1920,
          seconds: 20,
          preview: previewKey(variantKey(key, v)),
        },
      ])
    const html = renderLanding(
      resume,
      landingMochi(),
      LANDING_WORDS,
      new Map([
        ...pair(clip.key),
        ...pair(still.key),
        ...pair(android.picture.still),
        ...pair(demo.clip),
      ]),
      EPISODES
    )
    const src = (key: string): string => `${SITE_BASE}media/${key}`
    const dark = (key: string): string =>
      `<picture data-themed><source data-variant="dark" media="(prefers-color-scheme: dark)" srcset="${src(variantKey(key, "dark"))}" width="1080" height="1920" />`
    // A still is one picture: the device's setting picks its source, so
    // only the shown one is fetched.
    expect(html).toContain(
      `${dark(still.key)}<img class="media" src="${src(variantKey(still.key, "light"))}" alt="" aria-hidden="true" decoding="async" /></picture>`
    )
    expect(html).toContain(
      `<source data-variant="dark" media="(prefers-color-scheme: dark)" srcset="${src(previewKey(variantKey(still.key, "dark")))}"`
    )
    expect(html.replace(/\s+</g, "<")).toContain(
      `${dark(android.picture.still)}<img class="still" src="${src(variantKey(android.picture.still, "light"))}"`
    )
    // A clip is one video, a source for each device setting.
    expect(html).toContain(
      `<source data-variant="light" media="(prefers-color-scheme: light)" src="${src(variantKey(clip.key, "light"))}" type="video/mp4" /><source data-variant="dark" media="(prefers-color-scheme: dark)" src="${src(variantKey(clip.key, "dark"))}" type="video/mp4" /></video>`
    )
    expect(html).not.toContain(`src="${src(clip.key)}"`)
    expect(html).toContain('<div class="aperture" data-themed')
    // A demo opens the light variant with no script; the script plays the theme's.
    expect(html).toContain(
      `href="${src(variantKey(demo.clip, "light"))}" data-demo data-dark="${src(variantKey(demo.clip, "dark"))}"`
    )
  })

  it("sets a face's media in an aperture of its own shape, over its preview, its title card kept for a failure (C1422)", () => {
    const [clip, still] = firstFaces
    const withPreview = renderLanding(
      resume,
      landingMochi(),
      LANDING_WORDS,
      new Map([
        [
          clip.key,
          { width: 1080, height: 1920, preview: previewKey(clip.key) },
        ],
        [still.key, { width: 800, height: 600 }],
      ]),
      EPISODES
    )
    const apertureOf = (key: string): string => {
      const at = withPreview.indexOf(`data-asset="${key}"`)
      const from = withPreview.indexOf('<div class="aperture"', at)
      return withPreview.slice(from, withPreview.indexOf('class="media"', from))
    }
    const clipped = apertureOf(clip.key)
    expect(clipped).toContain('style="--ar: 1080 / 1920; --r: 0.5625"')
    expect(clipped).toContain(
      `<img src="${SITE_BASE}media/${previewKey(clip.key)}" alt=""`
    )
    expect(clipped).toContain(
      'title-card title-card--failed" aria-hidden="true"'
    )
    expect(clipped).toMatch(/<div class="preview" aria-hidden="true">/)
    // Without a preview: the themed screen and the still's mark alone.
    const plain = apertureOf(still.key)
    expect(plain).toContain('style="--ar: 800 / 600; --r: 1.3333"')
    expect(plain).toMatch(
      /<div class="preview" aria-hidden="true"><span class="mark"><svg /
    )
  })

  it("stands an episode's cubes as tall as its narrowest picture needs, within bounds", () => {
    const episode = EPISODES.find((e) => e.scenes.includes(clipScene))
    if (episode === undefined) throw new Error("no episode")
    // A title card is 4:3, and its band below it.
    expect(pairTall(episode, new Map())).toBeCloseTo(0.75 + 0.16)
    // A 9:16 clip asks more than the bound gives.
    expect(pairTall(episode, MEDIA)).toBe(TALL.max)
    const square = new Map([[firstFaces[0].key, { width: 1000, height: 1000 }]])
    expect(pairTall(episode, square)).toBeCloseTo(1.16)
  })

  it("gives a face whose asset the build lacks its title card, its label on it", () => {
    for (const episode of EPISODES)
      for (const scene of episode.scenes)
        for (const face of scene.faces) {
          const at = page.indexOf(`data-asset="${face.key}"`)
          const card = page.slice(
            at,
            page.indexOf("</div>", page.indexOf("title-card", at))
          )
          expect(card).toContain(
            `<div class="title-card" aria-hidden="true"><span>${escapeHtml(face.label)}</span>`
          )
        }
  })

  it("lays a clip in its face as a background, never a player (C1064)", () => {
    const videos = [...withMedia.matchAll(/<video\b[^>]*>/g)].map((m) => m[0])
    // The stage's face and the flat card's, and its snack's in the pool's
    // template (#3473), which a draw may put on the page.
    expect(videos).toHaveLength(2 + POOLED)
    for (const video of videos) {
      for (const attribute of [
        "autoplay",
        "muted",
        "loop",
        "playsinline",
        "disablepictureinpicture",
        'aria-hidden="true"',
      ])
        expect(video).toContain(attribute)
      expect(video).not.toMatch(/\bcontrols\b|tabindex|aria-label/)
    }
  })

  it("gives each card laid flat its picture's own shape, and its placeholder's without one", () => {
    const styles = new Map(
      [
        ...withMedia.matchAll(
          /class="card(?: investigation-card)?" data-slot="[a-z]+" data-asset="([^"]+)" style="([^"]+)"/g
        ),
      ].map((m) => [m[1], m[2]])
    )
    const style = (key: string): string => styles.get(key) ?? ""
    expect(style(firstFaces[0].key)).toBe("--ar: 1080 / 1920; --r: 0.5625")
    expect(style(firstFaces[1].key)).toBe("--ar: 800 / 600; --r: 1.3333")
  })

  it("puts no link or control on a card but a feature's proof or demo (C1065, moved by C1919)", () => {
    const cards = [...full.matchAll(/<article\b[\s\S]*?<\/article>/g)].map(
      ([card]) => card
    )
    const features = cards.filter((card) =>
      card.startsWith('<article class="feature')
    )
    expect(features.length).toBe(LANDING_WORDS.features.length)
    for (const card of cards.filter((c) => !features.includes(c))) {
      if (!card.includes('data-portfolio-item="investigations"')) {
        expect(card).not.toMatch(/<a\b|<button|controls/)
        continue
      }
      const links = [...card.matchAll(/<a\b[^>]*>/g)]
      expect(links).toHaveLength(0)
      expect(card).not.toMatch(/<button|controls/)
    }
    // A feature's only links are its proof and its demo.
    const proofs = LANDING_WORDS.features.flatMap((f) =>
      f.actions.flatMap((a) => (a.kind === "proof" ? [a.href] : []))
    )
    for (const f of LANDING_WORDS.features) {
      const card = features.find((c) => c.includes(`data-feature="${f.id}"`))
      expect(card).toBeDefined()
      if (f.actions.some((a) => a.kind === "demo"))
        expect(card).toContain(" data-demo ")
    }
    for (const card of features) {
      expect(card).not.toMatch(/<button|controls/)
      for (const [a] of card.matchAll(/<a\b[^>]*>/g))
        expect(
          a.includes(" data-demo") ||
            proofs.some((href) => a.includes(`href="${escapeHtml(href)}"`))
        ).toBe(true)
    }
  })

  it("leads with each feature: its claim, its still as sample data, and what proves it (#3792)", () => {
    const projects = page.indexOf(escapeHtml(LANDING_WORDS.projectsTitle))
    const show = page.indexOf(escapeHtml(LANDING_WORDS.showTitle))
    for (const f of LANDING_WORDS.features) {
      const at = page.indexOf(`data-feature="${f.id}"`)
      expect(at).toBeGreaterThan(projects)
      expect(at).toBeLessThan(show)
      for (const line of f.lines) expect(page).toContain(escapeHtml(line))
      expect(page).toContain(
        `${escapeHtml(f.picture.note)} · ${escapeHtml(LANDING_WORDS.rowSample)}`
      )
    }
    const proofs = LANDING_WORDS.features.flatMap((f) =>
      f.actions.flatMap((a) => (a.kind === "proof" ? [a] : []))
    )
    expect(proofs.length).toBeGreaterThan(0)
    for (const proof of proofs) {
      // A permalink: one commit's full id, so the lines it names never move.
      expect(proof.href).toMatch(/\/blob\/[0-9a-f]{40}\//)
      expect(page).toContain(`href="${escapeHtml(proof.href)}"`)
    }
  })

  it("heads each feature in words of its own, never holding an episode's title, so a reader hears each episode once", () => {
    // The e2e test finds a heading by name as Playwright does: a
    // case-insensitive substring, so a feature's heading may not even
    // contain an episode's title.
    for (const f of LANDING_WORDS.features)
      for (const e of EPISODES)
        expect(f.title.toLowerCase()).not.toContain(e.title.toLowerCase())
  })

  it("offers a feature's demo only where the build carries its clip, and its still as a picture", () => {
    const android = LANDING_WORDS.features.find((f) => f.id === "android")
    const demo = android?.actions.find((a) => a.kind === "demo")
    if (android === undefined || demo?.kind !== "demo")
      throw new Error("the Android feature has no demo")
    expect(page).not.toContain("data-demo")
    const built = renderLanding(
      resume,
      landingMochi(),
      LANDING_WORDS,
      new Map([
        [android.picture.still, { width: 1080, height: 1920 }],
        [demo.clip, { width: 1080, height: 1920, seconds: 20.2 }],
      ]),
      EPISODES
    )
    // The button says the clip's own length, read from its file.
    expect(built).toContain(
      `media/${demo.clip}" data-demo data-label="${escapeHtml(demo.clipLabel)}">Watch 20-second demo</a>`
    )
    expect(demo.label(null)).not.toMatch(/\d/)
    expect(built).toContain(`alt="${escapeHtml(android.picture.alt)}"`)
    expect(built).toContain('class="feature feature--tall"')
  })

  it("lets a plate's row still load only once the band is shown, so a phone never fetches one (C1443)", () => {
    const rows = EPISODES.flatMap((ep) =>
      ep.scenes.flatMap((sc) => (sc.row === null ? [] : [sc.row.key]))
    )
    expect(rows.length).toBeGreaterThan(0)
    const built = renderLanding(
      resume,
      landingMochi(),
      LANDING_WORDS,
      new Map(rows.map((key) => [key, { width: 1440, height: 700 }])),
      EPISODES
    )
    const imgs = [...built.matchAll(/<img class="plate-media"[^>]*>/g)]
    // The drawn plates and the pool's template (#3473) both carry them.
    expect(imgs.length).toBeGreaterThanOrEqual(rows.length)
    for (const [img] of imgs) expect(img).toContain(' loading="lazy"')
  })

  it("shows each dashboard row of a banded episode on the band under the stage, named, as sample data (C1443)", () => {
    const banded = EPISODES.filter((ep) =>
      ep.scenes.some((sc) => sc.row !== null)
    )
    expect(banded.length).toBeGreaterThan(0)
    for (const ep of banded) {
      const band = new RegExp(
        `<div class="dash-band" data-episode="${ep.id}" aria-hidden="true">([\\s\\S]*?)\\n        </div>`
      ).exec(page)?.[1]
      expect(band).toBeDefined()
      const plates = [
        ...(band ?? "").matchAll(
          /<figure class="plate tk (s-\d+)" data-asset="([^"]+)"/g
        ),
      ]
      expect(plates.map((m) => m[2])).toEqual(
        ep.scenes.map((sc) => sc.row?.key)
      )
      for (const sc of ep.scenes) {
        expect(band).toContain(
          `<span class="plate-label">${escapeHtml(sc.row?.label ?? "")}</span> · ${LANDING_WORDS.rowSample}`
        )
      }
      // Its first plate shows on the page's first round, and its last does
      // not, until the episode has played.
      const head = renderLandingHead(LANDING_WORDS, EPISODES)
      const rules = plateRules(head)
      const first = plates.at(0)?.[1] ?? ""
      const last = plates.at(-1)?.[1] ?? ""
      // Each names its own loop first, then its first round's track.
      const intro = (n: string): string => {
        const names = rules.find((r) => r.plate === n)?.names ?? []
        expect(names, n).toHaveLength(2)
        expect(names[0]).toBe(n)
        return names[1] ?? ""
      }
      expect(head).toContain(
        `@keyframes ${intro(first)} { from { opacity: 1; } to { opacity: 1; } }`
      )
      expect(head).toContain(
        `@keyframes ${intro(last)} { from { opacity: 0; } to { opacity: 0; } }`
      )
    }
    // Episodes with no rows have no band.
    for (const ep of EPISODES.filter((x) => !banded.includes(x))) {
      expect(page).not.toContain(
        `<div class="dash-band" data-episode="${ep.id}"`
      )
    }
  })

  it("puts an episode's standing line under its title, on the stage and laid flat", () => {
    for (const ep of EPISODES.filter((x) => x.standing !== null)) {
      const line = `<p class="standing">${escapeHtml(ep.standing ?? "")}</p>`
      expect(page.split(line).length - 1).toBe(2)
    }
    expect(EPISODES.some((x) => x.standing !== null)).toBe(true)
  })

  it("names every track only where the show moves, on the show's one clock", () => {
    const head = renderLandingHead(LANDING_WORDS, EPISODES)
    const names = [...head.matchAll(/@keyframes (s-\d+) /g)].map((m) => m[1])
    expect(names.length).toBeGreaterThan(EPISODES.length * 3)
    expect(new Set(names).size).toBe(names.length)
    const wide = head.slice(head.indexOf(`@media ${WIDE_MOTION} {`))
    const classLists = [...page.matchAll(/class="([^"]*)"/g)].map((m) =>
      m[1].split(" ")
    )
    for (const name of names) {
      // A dashboard band's plate (C1443) is named under the band, and its
      // first-round track only beside its loop's, on the same element.
      const plate = plateRules(wide).find((r) => r.names.includes(name))
      if (plate === undefined) {
        expect(wide).toContain(`.${name} { animation-name: ${name}; }`)
      }
      // Every element a track moves names it, beside the one clock's class.
      expect(classLists).toContainEqual(
        expect.arrayContaining(["tk", plate?.plate ?? name])
      )
    }
    const outside = head.slice(0, head.indexOf(`@media ${WIDE_MOTION} {`))
    expect(outside).not.toMatch(/animation-name\s*:/)
    expect(outside).toMatch(
      /\.show \{ --show: [\d.]+s; --show-start: -[\d.]+s; \}/
    )
    const template = readFileSync(
      join(import.meta.dirname, "../../../landing/index.html"),
      "utf8"
    )
    expect(template).toMatch(
      /\.tk \{\s*animation-delay: var\(--show-start\);\s*animation-duration: var\(--show\);/
    )
  })

  it("moves only where motion is allowed: the stage on a wide screen, the deck under a finger, the sheen and the mochi", () => {
    const template = readFileSync(
      join(import.meta.dirname, "../../../landing/index.html"),
      "utf8"
    )
    const css = template.slice(template.indexOf("<style>"))
    const start = css.indexOf(`@media ${WIDE_MOTION} {`)
    expect(start).toBeGreaterThan(-1)
    // The block ends where the next top-level rule starts.
    const end = css.indexOf("\n      }\n", start)
    const outside = css.slice(0, start) + css.slice(end)
    // Outside it, the rest move each in a block of its own: the phone's
    // deck, which turns only under the reader's finger (C1422), and, where
    // motion is allowed at any width, a preview's sheen and the mochi's
    // idle loops and hug (C1186, C1423). Nothing else is set moving or
    // turned: transforms live only in keyframes.
    const blockAt = (query: string): string => {
      const from = outside.indexOf(`@media ${query} {`)
      expect(from, query).toBeGreaterThan(-1)
      return outside.slice(from, outside.indexOf("\n      }\n", from))
    }
    const deck = blockAt(DECK_QUERY)
    const motion = blockAt("(prefers-reduced-motion: no-preference)")
    expect(deck).toMatch(/\.show\[data-deck\] [^{]*\{[^}]*transform:/)
    expect(motion).toMatch(/\.preview::after \{\s*animation: pass [^;]* 2;/)
    const cubeMotion =
      /@media \(prefers-reduced-motion: no-preference\) \{\s*\.story-cube > \[data-cube-face="active"\][\s\S]*?\n {6}\}/.exec(
        outside
      )?.[0] ?? ""
    expect(cubeMotion).toContain('.story-cube > [data-cube-face="incoming"]')
    // For a reader who prefers less motion, a view transition already under
    // way stops with the style: that block only ever sets motion to none.
    const stopTransitions =
      /@media \(prefers-reduced-motion: reduce\) \{\s*::view-transition-group\(\*\)[\s\S]*?\n {6}\}/.exec(
        outside
      )?.[0] ?? ""
    const stops = [...stopTransitions.matchAll(/\{([^{}]*)\}/g)].map((m) =>
      m[1].trim()
    )
    expect(stops).toEqual(["animation: none;"])
    const comicMotion =
      /@media \(prefers-reduced-motion: no-preference\) \{\s*\.comic-character[\s\S]*?\n {6}\}/.exec(
        outside
      )?.[0] ?? ""
    expect(comicMotion).toContain(".comic-reveal[open] .comic-flash-frame")
    expect(comicMotion).toContain("comic-flash 0.72s step-end 1")
    const investigationMotion =
      /@media \(prefers-reduced-motion: no-preference\) \{\s*\.portfolio-stage \.investigation-disclosure::details-content[\s\S]*?\n {8}\}/.exec(
        outside
      )?.[0] ?? ""
    expect(investigationMotion).toContain("transform: translateY(4px)")
    expect(investigationMotion).toContain(
      "content-visibility 220ms allow-discrete"
    )
    const keyframes = /@keyframes [a-z-]+ \{(?:[^{}]*\{[^{}]*\})*\s*\}/g
    const rules = outside
      .replace(deck, "")
      .replace(motion, "")
      .replace(cubeMotion, "")
      .replace(comicMotion, "")
      .replace(investigationMotion, "")
      .replace(stopTransitions, "")
      .replace(keyframes, "")
    expect(outside.match(keyframes)?.length).toBeGreaterThan(0)
    expect(rules).not.toMatch(/\banimation(-name)?:/)
    expect(rules).not.toMatch(/(^|\s)transform:/m)
    // A slot's clip or still is never cropped and never something to click.
    expect(css).toMatch(
      /\.media\s*\{[^}]*object-fit:\s*contain;[^}]*pointer-events:\s*none;/
    )
  })

  it("names every slot's asset among the keys the build looks for", () => {
    const slots = landingSlotKeys(LANDING_WORDS, EPISODES)
    for (const key of slots) {
      if (Object.values(COMIC_INSETS).some((inset) => key === inset)) {
        expect(full).toContain(`${SITE_BASE}media/${key}`)
        continue
      }
      const markup = key.includes("/stories/") ? full : page
      expect(markup).toContain(`data-asset="${key}"`)
    }
    expect(slots).toContain(PHOTO)
  })

  const scenarioArticles = (markup: string): Array<string> =>
    [
      ...markup.matchAll(
        /<article class="portfolio-story"[\s\S]*?<\/article>/g
      ),
    ].map(([story]) => story)

  it("keeps the primer and every readable scenario without any media", () => {
    expect(page).toContain(
      `<p class="portfolio-story-intro">${escapeHtml(LANDING_WORDS.portfolio.storyIntro)}</p>`
    )
    expect(page).not.toContain("data-complete-walk")
    const stories = scenarioArticles(page)
    expect(stories).toHaveLength(PORTFOLIO_STORIES.length)
    stories.forEach((markup, index) => {
      const story = PORTFOLIO_STORIES[index]
      expect(markup).toContain(escapeHtml(story.title))
      expect(markup).toContain(escapeHtml(story.purpose))
      expect(markup.match(/Screenshot not available\./g)).toHaveLength(
        story.beats.length
      )
      expect(markup).toContain("A screen recording is not available.")
      expect(markup).not.toMatch(/<img|<video/)
      story.beats.forEach(([frame, title, caption]) => {
        expect(markup).toContain(
          `<div class="pic--missing"><div class="title-card"><span>${escapeHtml(frame)}</span></div></div>`
        )
        expect(markup).toContain(escapeHtml(title))
        expect(markup).toContain(escapeHtml(caption))
      })
    })
  })

  it("keeps available captures without requesting missing stills or the replay poster", () => {
    const story = PORTFOLIO_STORIES[0]
    const first = storyStill(story, 0)
    const missing = storyStill(story, 1)
    const clip = storyRecording(story)
    const [markup] = scenarioArticles(
      renderLanding(
        resume,
        landingMochi(),
        LANDING_WORDS,
        new Map([
          [first, { width: 1080, height: 1920 }],
          [missing, null],
          [clip, { width: 1080, height: 1920, seconds: 12 }],
        ]),
        EPISODES
      )
    )
    expect(markup).toContain(`src="${SITE_BASE}media/${first}"`)
    expect(markup).toContain(`data-source="${SITE_BASE}media/${clip}"`)
    expect(markup).not.toContain(`src="${SITE_BASE}media/${missing}"`)
    expect(markup).not.toContain("poster=")
    expect(markup).toContain("Screenshot not available.")
    expect(markup).not.toContain("A screen recording is not available.")
  })

  it("shows the scenario captures and uses the last still as the replay poster when bundled", () => {
    expect(full).toContain("data-complete-walk")
    const stories = scenarioArticles(full)
    expect(stories).toHaveLength(PORTFOLIO_STORIES.length)
    for (const story of stories) {
      expect(story).toContain("Step 1 of")
      expect(story).toContain("Step 3 of")
      expect(story).toContain("muted playsinline preload=")
      expect(story).toContain(`poster="${SITE_BASE}media/stills/stories/`)
      expect(story).not.toMatch(/\bcontrols\b|<audio|<button/)
      // Each step says both counts, and the style shows the one that holds:
      // without the script the recording is not shown, so it is not counted.
      const beats = story.split("data-story-beat>").length - 1
      expect(story).toContain(
        `<span class="steps-shown" data-with-recording="false">Step 1 of ${String(beats)}</span>`
      )
      expect(story).toContain(
        `<span class="steps-shown" data-with-recording="true">Step 1 of ${String(beats + 1)}</span>`
      )
    }
  })

  it("renders the complete static comics and routes technical readers to the write-ups", () => {
    expect(page).not.toContain("data-investigation-pane")
    expect(page.match(/class="comic-panel"/g)).toHaveLength(11)
    expect(page).not.toContain("Read the technical write-up")
    expect(page).toContain('aria-label="Browse investigations"')
    expect(page).toContain(">Comic</a>")
    expect(page).not.toContain(">TL;DR</a>")
    for (const gap of LANDING_WORDS.gaps) {
      const disclosure = `<details class="investigation-disclosure" name="investigation-${gap.id}-view"`
      expect(page).toContain(`${disclosure}>\n      <summary>TL;DR</summary>`)
      expect(page).toContain(
        `${disclosure} open>\n      <summary>Comic</summary>`
      )
    }
    expect(page).toContain(
      '<details class="comic-lens-toggle"><summary aria-label='
    )
    expect(page).toContain('class="comic-lens" aria-hidden="true"')
    expect(page).toContain("Picture not built for this deploy")
    expect(page).toContain("334–400 ms in the measured runs.")
    for (const gap of LANDING_WORDS.gaps) {
      expect(page).toContain(`href="${SITE_BASE}${gap.writeup}"`)
      expect(page).toContain(escapeHtml(gap.status))
    }
    expect(withMedia).toContain(
      `href="${SITE_BASE}media/${pageFilterFigureKey("pf-comic-settled.png")}"`
    )
  })

  it("lists every role the résumé holds, with its dates", () => {
    expect(page).toContain(escapeHtml(resume.engagement.role))
    expect(page).toContain(escapeHtml(resume.engagement.dates))
    expect(resume.additionalExperience.length).toBeGreaterThan(0)
    for (const r of resume.additionalExperience) {
      expect(page).toContain(escapeHtml(`${r.role}, ${r.org}`))
      expect(page).toContain(escapeHtml(r.dates))
    }
    for (const ed of resume.education) {
      expect(page).toContain(escapeHtml(ed.institution))
    }
  })

  it("renders no script of its own (the template's one enhancement aside, C1422) and only links to allowed destinations", () => {
    // Built with every asset it names, so the demo's link is drawn too.
    expect(full).toContain(" data-demo ")
    const html = page + full + renderLandingHead()
    expect(html).not.toMatch(/<script/i)
    const template = readFileSync(
      join(import.meta.dirname, "../../../landing/index.html"),
      "utf8"
    )
    expect(
      [...template.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0])
    ).toEqual(['<script type="module" src="/src/landing/enhance.ts">'])
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1])
    expect(hrefs.length).toBeGreaterThan(0)
    for (const href of hrefs) {
      expect(href).toMatch(
        /^(https:\/\/github\.com\/paulgsc|https:\/\/paulgsc\.github\.io\/some-ui\/$|mailto:|resume\.pdf$|resume\/$|%site:base%(?:media\/(?:clips|investigations|stills)\/|investigations\/(?:page-filter|cores)\/$)|#[a-z0-9_-]+$)/i
      )
    }
  })

  it("writes text as text", () => {
    const words = {
      ...LANDING_WORDS,
      lede: '<img src=x onerror="alert(1)">',
    }
    expect(renderLanding(resume, landingMochi(), words)).toContain(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"
    )
  })
})
