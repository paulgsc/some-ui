import { escapeText as e } from "@some-ui/styles/brand/cast"
import { hostSvg } from "@some-ui/styles/brand/host"
import type { Beat, EmotionOf } from "@some-ui/styles/brand/host"

import { pageFilterFigureKey } from "./frozen-evidence.ts"
import { MEDIA_PATH, SITE_BASE } from "./output.ts"

export const COMIC_INSETS = {
  settled: pageFilterFigureKey("pf-comic-settled.png"),
  flash: pageFilterFigureKey("pf-comic-flash.png"),
  log: pageFilterFigureKey("pf-comic-click.png"),
  cores: "stills/cores.png",
} as const

export type InvestigationId = "page-filter" | "cores"
export type ComicPanel = {
  readonly id: string
  readonly mochi: EmotionOf<"mochi">
  readonly tin: EmotionOf<"tin-owlet">
  readonly says: ReadonlyArray<readonly ["mochi" | "tin", string]>
} & (
  | { readonly inset?: never; readonly insetNote?: never }
  | { readonly inset: keyof typeof COMIC_INSETS; readonly insetNote: string }
)

export const investigationMediaUrl = (key: string): string =>
  `${SITE_BASE}${MEDIA_PATH}${key}`

function castSvg(
  beat: Beat,
  id: string,
  x: number,
  y: number,
  size: number
): string {
  const mochi = beat.character === "mochi"
  const svg = hostSvg(
    beat,
    1200,
    mochi ? 7 : 11,
    size,
    { x: mochi ? 0.6 : -0.6, y: 0 },
    id
  )
  return `<g class="comic-character" aria-hidden="true">${svg.replace(/^<svg /u, `<svg x="${String(x)}" y="${String(y)}" `)}</g>`
}

function wrap(text: string): ReadonlyArray<string> {
  const rows: Array<string> = []
  let row = ""
  for (const word of text.split(" ")) {
    const joined = row === "" ? word : `${row} ${word}`
    if (row !== "" && joined.length > 23) {
      rows.push(row)
      row = word
    } else row = joined
  }
  if (row !== "") rows.push(row)
  return rows
}

function drawInset(panel: ComicPanel, has: (key: string) => boolean): string {
  if (panel.inset === undefined) return ""
  const key = COMIC_INSETS[panel.inset]
  const img = has(key)
    ? `<image href="${e(investigationMediaUrl(key))}" x="135" y="20" width="530" height="220" preserveAspectRatio="xMidYMid meet"/>`
    : '<text x="400" y="126" text-anchor="middle">Picture not built for this deploy.</text>'
  return `<g class="comic-inset"><rect x="135" y="20" width="530" height="220" rx="9"/>${img}<text class="comic-caption" x="400" y="266" text-anchor="middle">${e(panel.insetNote)}</text></g>`
}

export function drawComicPanel(
  story: InvestigationId,
  panel: ComicPanel,
  has: (key: string) => boolean
): string {
  const id = `${story}-panel-${panel.id}`
  const inset = panel.inset !== undefined
  const y = inset ? 288 : 32
  const next = { mochi: y, tin: y }
  const lenses: Array<string> = []
  const bubbles = panel.says
    .map(([speaker, line], i) => {
      const left = speaker === "mochi"
      const x = left ? 22 : 409
      const top = next[speaker]
      const rows = wrap(line)
      const height = rows.length * 30 + 30
      next[speaker] += height + 20
      const label = `${left ? "Mochi" : "Tin Bird"}: ${line}`
      lenses.push(`<div class="comic-target" style="--bubble-x:${String((x / 800) * 100)}%;--bubble-y:${String((top / 640) * 100)}%;--bubble-h:${String((height / 640) * 100)}%;--lens-y:${String((top < 200 ? top + height : Math.max(0, top - 150)) / 6.4)}%">
        <details class="comic-lens-toggle"><summary aria-label="${e(label)}"></summary></details>
        <div class="comic-lens" aria-hidden="true"><strong>${left ? "Mochi" : "Tin Bird"}</strong><p>${e(line)}</p></div>
      </div>`)
      const text = rows
        .map(
          (row, index) =>
            `<text x="${String(x + 15)}" y="${String(top + 37 + index * 30)}">${e(row)}</text>`
        )
        .join("")
      return `<g class="comic-bubble" style="--comic-delay:${String(i * 130)}ms"><rect x="${String(x)}" y="${String(top)}" width="369" height="${String(height)}" rx="21"/>${text}</g>`
    })
    .join("")
  const castY = Math.max(inset ? 465 : 320, Math.max(next.mochi, next.tin) - 8)
  const size = Math.min(inset ? 159 : 250, 625 - castY)
  const mochi = castSvg(
    {
      atMs: 0,
      character: "mochi",
      emotion: panel.mochi,
      shot: "close-up",
      placement: "center",
      speaking: false,
    },
    `${id}-mochi`,
    35,
    castY,
    size
  )
  const tin = castSvg(
    {
      atMs: 0,
      character: "tin-owlet",
      emotion: panel.tin,
      shot: "close-up",
      placement: "center",
      speaking: false,
    },
    `${id}-tin`,
    765 - size,
    castY,
    size
  )
  const artwork =
    panel.inset === undefined
      ? "Mochi and Tin Bird"
      : `${panel.insetNote}${has(COMIC_INSETS[panel.inset]) ? "" : " Picture not built for this deploy."}`
  const transcript = panel.says
    .map(
      ([speaker, line]) =>
        `${speaker === "mochi" ? "Mochi" : "Tin Bird"}: ${line}`
    )
    .join(" ")
  const flash =
    panel.inset === "flash" &&
    has(COMIC_INSETS.settled) &&
    has(COMIC_INSETS.flash)
      ? `<details class="comic-reveal"><summary>Compare frames (optional flash)</summary>
        <div class="comic-frames"><img src="${e(investigationMediaUrl(COMIC_INSETS.settled))}" loading="lazy" alt="The settled dark issue">
        <img class="comic-flash-frame" src="${e(investigationMediaUrl(COMIC_INSETS.flash))}" loading="lazy" alt="The bright issue body before it settled"></div></details>`
      : ""
  return `<li><div class="comic-sheet"><svg xmlns="http://www.w3.org/2000/svg" class="comic-panel" width="800" height="640" viewBox="0 0 800 640" role="img" aria-label="${e(artwork)}">
    <rect class="comic-ground" x="3" y="3" width="794" height="634" rx="18"/>${drawInset(panel, has)}${mochi}${tin}${bubbles}</svg>${lenses.join("")}<p class="comic-transcript">${e(transcript)}</p></div>
    ${panel.inset === "flash" ? '<p class="comic-caption-html">334–400 ms in the measured runs.</p>' : ""}${flash}</li>`
}
