/**
 * A caption look: its type, its colours, its outline and plate, and its
 * effects. Colours here are the video's, not the app's: they are burned into
 * a short and do not follow the site's light or dark theme, so they are
 * literals rather than the design system's tokens.
 *
 * Fonts must be free to embed in video. Every look uses Barlow Condensed
 * (SIL Open Font License 1.1), which the host page loads in the weights
 * named here (apps/www, `lib/web-surface/captions`).
 */

import type { Emotion } from "@some-ui/styles/brand/host"

const FONT_STACK = '"Barlow Condensed", "Arial Narrow", sans-serif'

export const THEME_IDS = ["gridiron", "broadcast", "chalk", "sideline"] as const
export type ThemeId = (typeof THEME_IDS)[number]

export type CaptionTheme = {
  readonly id: ThemeId
  readonly font: {
    readonly family: string
    readonly weight: 600 | 800
    /** In a frame whose shorter side is 1080 px (`sizedFor`). */
    readonly sizePx: number
    /** Line height as a multiple of the size. */
    readonly lineHeight: number
    readonly letterSpacingEm: number
    readonly uppercase: boolean
  }
  readonly colours: {
    readonly text: string
    /** The word being said, when `effects.highlight` is on. */
    readonly highlight: string
    readonly stroke: string
    /**
     * Words still to come, shown dim in this colour before they are said;
     * absent, they show as `text` does (PDIP2).
     */
    readonly ahead?: string
  }
  /**
   * A word's colour, from the moment it is said (the reference essay's,
   * PDIP2), for the feeling its notes carry most, by the
   * host's emotions (`@some-ui/styles/brand/host`); a feeling with no colour
   * here leaves the word as it is. Absent, no word is tinted (PDIP2).
   */
  readonly tints?: Partial<Readonly<Record<Emotion, string>>>
  /**
   * A chip over the caption naming who says it, in whose colour
   * (`../whose`), when the line names a speaker; absent, none (PDIP2).
   */
  readonly speaker?: {
    readonly sizePx: number
    readonly heightPx: number
    readonly padXPx: number
    readonly radiusPx: number
    /** Between the chip and the caption under it. */
    readonly gapPx: number
    /** The name's colour, over whose colour. */
    readonly ink: string
  }
  /** The outline's width, as `font.sizePx` is; 0 for none. */
  readonly strokePx: number
  readonly plate: {
    readonly colour: string
    readonly opacity: number
    readonly radiusPx: number
    readonly padXPx: number
    readonly padYPx: number
  } | null
  readonly effects: {
    /** Colour the word being said. */
    readonly highlight: boolean
    /**
     * How long a word takes to pop in once it is said; 0 shows every word of
     * a caption from its first.
     */
    readonly popInMs: number
  }
}

export const THEMES: Readonly<Record<ThemeId, CaptionTheme>> = {
  gridiron: {
    id: "gridiron",
    font: {
      family: FONT_STACK,
      weight: 800,
      sizePx: 84,
      lineHeight: 1.08,
      letterSpacingEm: 0.01,
      uppercase: true,
    },
    colours: { text: "#ffffff", highlight: "#ffd60a", stroke: "#0b0b0f" },
    strokePx: 12,
    plate: null,
    effects: { highlight: true, popInMs: 140 },
  },
  broadcast: {
    id: "broadcast",
    font: {
      family: FONT_STACK,
      weight: 600,
      sizePx: 68,
      lineHeight: 1.18,
      letterSpacingEm: 0,
      uppercase: false,
    },
    colours: { text: "#f4f6fb", highlight: "#4cc9f0", stroke: "#000000" },
    strokePx: 0,
    plate: {
      colour: "#0a1630",
      opacity: 0.86,
      radiusPx: 18,
      padXPx: 28,
      padYPx: 16,
    },
    effects: { highlight: true, popInMs: 0 },
  },
  chalk: {
    id: "chalk",
    font: {
      family: FONT_STACK,
      weight: 800,
      sizePx: 76,
      lineHeight: 1.1,
      letterSpacingEm: 0.02,
      uppercase: false,
    },
    colours: { text: "#f2efe6", highlight: "#7ae582", stroke: "#1b2a1f" },
    strokePx: 8,
    plate: null,
    effects: { highlight: false, popInMs: 220 },
  },
  // A conversation essay's sideline (PDIP2, the owner's "Playoff Delta IP"):
  // a dark plate, the speaker's chip over it, words still to come dim,
  // the word being said bright, and a word carrying a feeling in its
  // colour from the moment it is said.
  sideline: {
    id: "sideline",
    font: {
      family: FONT_STACK,
      weight: 600,
      // Studio's smallest (apps/www's LOOK_RANGES), so it can tune it.
      sizePx: 48,
      lineHeight: 1.2,
      letterSpacingEm: 0,
      uppercase: false,
    },
    colours: {
      text: "#e8efe9",
      highlight: "#ffffff",
      stroke: "#000000",
      ahead: "#6f8478",
    },
    strokePx: 0,
    plate: {
      colour: "#07120c",
      opacity: 0.88,
      radiusPx: 28,
      padXPx: 24,
      padYPx: 12,
    },
    effects: { highlight: true, popInMs: 0 },
    tints: {
      intuition: "#f2c14e",
      curious: "#7fb7e6",
      frustrated: "#ef6b57",
      perplexed: "#c3a6ff",
      ceremonious: "#ffb300",
    },
    speaker: {
      sizePx: 24,
      heightPx: 36,
      padXPx: 16,
      radiusPx: 18,
      gapPx: 8,
      ink: "#0f1720",
    },
  },
}

/** A look at the size it draws in a frame: every length times its `typeScale` (`../geometry`). */
export function sizedFor(
  theme: CaptionTheme,
  geometry: { readonly typeScale: number }
): CaptionTheme {
  const k = geometry.typeScale
  return {
    ...theme,
    font: { ...theme.font, sizePx: theme.font.sizePx * k },
    strokePx: theme.strokePx * k,
    plate:
      theme.plate === null
        ? null
        : {
            ...theme.plate,
            radiusPx: theme.plate.radiusPx * k,
            padXPx: theme.plate.padXPx * k,
            padYPx: theme.plate.padYPx * k,
          },
    ...(theme.speaker === undefined
      ? {}
      : {
          speaker: {
            ...theme.speaker,
            sizePx: theme.speaker.sizePx * k,
            heightPx: theme.speaker.heightPx * k,
            padXPx: theme.speaker.padXPx * k,
            radiusPx: theme.speaker.radiusPx * k,
            gapPx: theme.speaker.gapPx * k,
          },
        }),
  }
}

export const isThemeId = (value: unknown): value is ThemeId =>
  THEME_IDS.some((id) => id === value)
