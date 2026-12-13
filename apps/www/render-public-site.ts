// Renders the public site's pages (PAGES, #3401; C1055) from the résumé's
// data, into node_modules' cache, where vite.config.ts's `publicSite` reads
// them for the Pages build: the landing, the résumé's page for each version,
// the authorship record's page, and the page for a path the site doesn't
// have. The www build runs it before `vite build`, beside
// scripts/sync-resume.mjs, as check-bundle-paths.ts does.
//
// A step of its own rather than an import in vite.config.ts: every build
// loads that config, and the recording stage's walk (scripts/stage-packages.ts,
// RI3) reads its imports as the packages the render image must build. The
// site is the Pages build's alone, so @some-ui/resume stays off that walk.
//
// Run with tsx, from apps/www: tsx render-public-site.ts. tsx, not node's
// own type stripping, because the brand's cast (the photo slot's mochi) is
// written for a bundler's resolution. It sits beside vite.config.ts and
// check-bundle-paths.ts, so it reaches the site's modules by a
// same-directory path, as they do.

import { createHash } from "node:crypto"
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { createElement } from "react"
import { resumeData, ResumeDocument } from "@some-ui/resume"
import { SESSION_THEMES } from "@some-ui/styles/theme/registry"
import { sessionColours } from "@some-ui/styles/theme/sources"
import { renderToStaticMarkup } from "react-dom/server"

import {
  investigationFigureKeys,
  renderInvestigations,
} from "./scripts/render-investigations.tsx"
import {
  frozenFigureMatches,
  PAGE_FILTER_ROOT,
} from "./src/landing/frozen-evidence.ts"
import {
  mp4HasSound,
  mp4Seconds,
  mp4Size,
  pngSize,
} from "./src/landing/media.ts"
import { landingMochi } from "./src/landing/mochi.ts"
import type { RenderedSite, SitePage } from "./src/landing/output.ts"
import { SITE_FILE, SITE_MEDIA_DIR } from "./src/landing/output.ts"
import type { ResumeVersion } from "./src/landing/pages.ts"
import { renderNotFound, renderResumePages } from "./src/landing/pages.ts"
import type { LandingAsset, LandingMedia } from "./src/landing/render.ts"
import {
  landingSlotKeys,
  PHOTO,
  PREVIEW_BUDGET,
  previewKey,
  renderLanding,
  renderLandingHead,
} from "./src/landing/render.ts"
import { SHOW, showFor } from "./src/landing/show.ts"
import { THEME_ICONS } from "./src/landing/theme-icons.ts"
import type { ThemePicker } from "./src/landing/themes.ts"
import { landingThemes } from "./src/landing/themes.ts"
import { MEDIA_VARIANTS, themedOf, variantKey } from "./src/landing/variants.ts"
import type { ResumeComposition } from "./src/lib/resume-files.ts"
import {
  DEFAULT_RESUME_COMPOSITION,
  RESUME_VERSIONS,
  resumeStem,
} from "./src/lib/resume-files.ts"

/** A version's page: the default at `resume/`, the rest beneath it. */
const dirOf = (id: ResumeComposition): string =>
  id === DEFAULT_RESUME_COMPOSITION ? "resume/" : `resume/${id}/`

const versions: ReadonlyArray<ResumeVersion> = RESUME_VERSIONS.map((id) => ({
  dir: dirOf(id),
  pdf: `${resumeStem(id)}.pdf`,
  data: resumeData[id],
  documentHtml: renderToStaticMarkup(
    createElement(ResumeDocument, { data: resumeData[id] })
  ),
}))

/**
 * What the build was given for `key` (SITE_MEDIA_DIR): undefined where there
 * is no regular file (never a link, which could name a file elsewhere on the
 * machine), or one the landing won't show; else the picture's size, which
 * the card takes as its shape (null for the photo, whose slot is round).
 * A clip with a sound track is refused: the landing plays no sound (C1064).
 */
function mediaFor(key: string): LandingAsset | null | undefined {
  const file = resolve(import.meta.dirname, join(SITE_MEDIA_DIR, key))
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (stat?.isFile() !== true) return undefined
  const historical = key.startsWith(PAGE_FILTER_ROOT)
  if (historical && stat.size > 512 * 1024) return undefined
  if (key === PHOTO) return null
  const bytes = readFileSync(file)
  if (
    historical &&
    !frozenFigureMatches(
      key,
      bytes.length,
      createHash("sha256").update(bytes).digest("hex")
    )
  )
    return undefined
  const size = key.endsWith(".mp4") ? mp4Size(bytes) : pngSize(bytes)
  const why =
    size === null
      ? "its size can't be read"
      : key.endsWith(".mp4") && mp4HasSound(bytes)
        ? "it carries sound"
        : null
  if (why === null) {
    // A clip's length, which a feature's demo button says (#3792).
    const seconds = key.endsWith(".mp4") ? mp4Seconds(bytes) : null
    return size === null || seconds === null ? size : { ...size, seconds }
  }
  process.stdout.write(`[www] not showing ${key}: ${why}\n`)
  return undefined
}

// Scenes the owner hasn't read yet show only in a preview on their machine
// (preview-pages.sh sets SITE_SHOW_DRAFTS); Pages never shows them (C1181).
const withDrafts = process.env["SITE_SHOW_DRAFTS"] === "1"
const show = showFor(
  SHOW,
  (path): unknown =>
    JSON.parse(
      readFileSync(resolve(import.meta.dirname, "../..", path), "utf8")
    ),
  withDrafts
)
if (!show.ok) {
  throw new Error(`the landing's show: ${show.problems.join("; ")}`)
}
const { episodes, drafts } = show
if (drafts > 0) {
  process.stdout.write(
    withDrafts
      ? `[www] showing the show's ${String(drafts)} draft scenes, for the owner to read\n`
      : `[www] leaving out the show's ${String(drafts)} draft scenes (SITE_SHOW_DRAFTS=1 shows them)\n`
  )
}

// Every session theme the repo offers, its colours read from
// @some-ui/styles' own CSS (C1184), so the landing keeps no palette.
const themes = landingThemes(SESSION_THEMES, sessionColours)
// The picker wears the app's own theme switcher's icons (theme-icons.ts).
const picker: ThemePicker = { themes, icons: THEME_ICONS }

/**
 * A slot's preview, when the producer wrote one (show-faces.ts) and the
 * page can still afford it (PREVIEW_BUDGET): its size in bytes, else
 * undefined, and the slot shows the themed screen instead.
 */
let previewLeft: number = PREVIEW_BUDGET.page
function previewFor(key: string): number | undefined {
  const file = resolve(import.meta.dirname, SITE_MEDIA_DIR, previewKey(key))
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (stat?.isFile() !== true || stat.size === 0) return undefined
  if (stat.size > Math.min(PREVIEW_BUDGET.each, previewLeft)) {
    process.stdout.write(
      `[www] no preview for ${key}: its ${String(stat.size)} bytes are over the budget\n`
    )
    return undefined
  }
  previewLeft -= stat.size
  return stat.size
}

// Each slot's files: its light and dark variants where the build has both
// (C1925), else its own, read in that order so a file the page won't show
// spends nothing of the preview budget.
const media: LandingMedia = new Map(
  [
    ...new Set([
      ...landingSlotKeys(undefined, episodes),
      ...investigationFigureKeys,
    ]),
  ].flatMap((slot): ReadonlyArray<readonly [string, LandingAsset | null]> => {
    const variants = MEDIA_VARIANTS.map((v) => variantKey(slot, v))
    const found = new Map(
      (slot === PHOTO ? [slot] : [...variants, slot]).map(
        (key) => [key, mediaFor(key)] as const
      )
    )
    const t = themedOf(found, slot)
    const shown = t === undefined ? [] : t.kind === "pair" ? variants : [t.key]
    return shown.flatMap(
      (key): ReadonlyArray<readonly [string, LandingAsset | null]> => {
        const asset = found.get(key)
        if (asset === undefined) return []
        if (asset === null) return [[key, null] as const]
        return [
          [
            key,
            previewFor(key) === undefined
              ? asset
              : { ...asset, preview: previewKey(key) },
          ] as const,
        ]
      }
    )
  })
)
// Each preview the page shows ships beside its asset.
const previews = [...media.values()].flatMap((asset) =>
  asset?.preview === undefined ? [] : [asset.preview]
)

const pages: ReadonlyArray<SitePage> = [
  {
    file: "index.html",
    template: "landing",
    head: renderLandingHead(undefined, episodes, themes),
    body: renderLanding(
      resumeData.fullstack,
      landingMochi(),
      undefined,
      media,
      episodes,
      picker
    ),
  },
  ...renderResumePages(versions),
  ...(await renderInvestigations((key) => media.get(key) != null, themes)),
  { file: "authorship/index.html", template: "authorship", head: "", body: "" },
  renderNotFound(dirOf(DEFAULT_RESUME_COMPOSITION)),
]

const out = resolve(import.meta.dirname, SITE_FILE)
mkdirSync(dirname(out), { recursive: true })
writeFileSync(
  out,
  JSON.stringify({
    pages,
    media: [...media.keys(), ...previews],
  } satisfies RenderedSite)
)
process.stdout.write(
  `[www] rendered the public site's ${pages.length} pages, with ${media.size} media for its ${landingSlotKeys(undefined, episodes).length} slots, into ${SITE_FILE}\n`
)
