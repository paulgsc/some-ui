/**
 * A video's theme: one whole opinion about how it looks. The content (what is
 * said, who is on screen, what is lit and when) never reads which one is on:
 * `frame = draw(content, theme, season, t)`. Every part is required, so a
 * theme that leaves one out does not compile, and none borrows another's.
 *
 * Its colours are the video's, burned into it, not the app's (`../captions/theme`).
 */

import type { CaptionTheme } from "@burn-ins/lib/captions/theme"

type V = ReadonlyArray<number>
type Box = {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** The few choices everything else in a theme is derived from. */
export type Roots = {
  /** The ground at night, darkest first. */
  readonly night: string
  readonly dusk: string
  /** A terminal's ground, and what is written on it: the filmed Vim's own colours. */
  readonly glass: string
  readonly glassLit: string
  readonly ink: string
  /** A page, and what is written on it: the filmed page's own colours. */
  readonly paper: string
  readonly paperInk: string
  /** What is clicked, what it opens, and what is neither. */
  readonly love: string
  readonly glow: string
  readonly calm: string
  /** A container's corner, in px. */
  readonly corner: number
  /** How slowly things come and go: 1 is the content's own pace. */
  readonly tempo: number
}

/** Every colour the Vim scheme takes (gruvbox-material's own override setting). */
export const VIM_COLOURS = [
  "bg_dim",
  "bg0",
  "bg1",
  "bg2",
  "bg3",
  "bg4",
  "bg5",
  "bg_statusline1",
  "bg_statusline2",
  "bg_statusline3",
  "bg_visual_red",
  "bg_visual_yellow",
  "bg_visual_green",
  "bg_visual_blue",
  "bg_visual_purple",
  "bg_current_word",
  "fg0",
  "fg1",
  "red",
  "orange",
  "yellow",
  "green",
  "aqua",
  "blue",
  "purple",
  "bg_red",
  "bg_green",
  "bg_yellow",
  "grey0",
  "grey1",
  "grey2",
] as const

/** What the footage is filmed in: Vim's scheme, tmux's bar and the page. */
type Filmed = {
  readonly vim: Readonly<Record<(typeof VIM_COLOURS)[number], string>>
  readonly bar: string
  /** The page's ink for a link, a rule, and what it marks. */
  readonly page: {
    readonly link: string
    readonly rule: string
    readonly wash: string
    readonly mark: string
  }
}

/** How a container is built around the footage it holds: its own shape, in CSS and what is drawn on it. */
type Container = {
  readonly css: string
  /** Its furniture (a title bar, a spine), at any size, naming what it holds. */
  readonly furniture: (title: string) => string
  /** What is not the point goes this colour, and this strongly. */
  readonly dim: readonly [string, number]
}

/** Where something is on its way in (`p` from 0 to 1) or out (from 1 to 0). */
type Move = (
  p: number,
  leaving: boolean
) => {
  readonly dx: number
  readonly dy: number
  readonly turn: number
  readonly scale: number
  readonly solid: number
}

export type VideoTheme = {
  readonly id: string
  readonly name: string
  readonly roots: Roots
  /** What the footage is filmed in, so no colour is laid over it later. */
  readonly filmed: Filmed
  readonly place: {
    /** What never moves. */
    readonly still: () => string
    /** Its slow life, a function of time alone; `far` while a house stands in the view. */
    readonly moving: (t: number, far?: boolean) => string
    /** What stands on the ground, nearest the viewer. */
    readonly near: (t: number) => string
    /** Where a far, small thing can happen without anyone reading there. */
    readonly horizon: V
    /** What the other computer is behind, around its screen. */
    readonly far: (screen: Box) => string
    /** Its smallest light, on a string or in a burst. */
    readonly light: (
      x: number,
      y: number,
      s: number,
      c: string,
      o: number
    ) => string
    /** How soft it goes while something else is the point, in px. */
    readonly soft: number
  }
  readonly page: Container
  readonly code: Container
  /** A thing lifted out of a container, by which one it came from, and the small words on it. */
  readonly lifted: { readonly css: string; readonly tag: string }
  /** From what is clicked to what it opens. */
  readonly trail: (
    at: (s: number) => V,
    drawn: number,
    t: number,
    tones: readonly [string, string]
  ) => string
  /** The mouse pointer, its tip at 0,0, and the ring of a click. */
  readonly pointer: { readonly drawn: string; readonly ring: string }
  /** The captions, as the stage draws them (`../captions/theme`). */
  readonly caption: CaptionTheme
  readonly keys: string
  /** An ingredient's picture: the desk's own screen, and the words beside things. */
  readonly ingredient: {
    readonly laptop: (screen: Box) => string
    readonly chip: string
  }
  readonly moves: {
    readonly page: Move
    readonly code: Move
    readonly lift: (u: number) => number
  }
  /** The place's light on the two who talk. */
  readonly cast: { readonly light: string; readonly shadow: string }
}

/** What the time of year adds over any theme, or nothing. */
export type Season = {
  readonly id: string
  readonly pointer: ((r: Roots, lit: number) => string) | null
  /** One small thing in the sky, `u` from 0 to 1 through its life; the content says when. */
  readonly sky:
    | ((u: number, horizon: V, r: Roots, seed: number) => string)
    | null
  /** Along a container's lower edge; it never moves. */
  readonly edge: ((b: Box, r: VideoTheme) => string) | null
}
