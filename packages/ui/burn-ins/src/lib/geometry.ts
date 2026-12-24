/**
 * The frames a burn-in is drawn into, and where in each it may sit
 * (SFEED11, #2707): the 9:16 short (1080x1920: Playoff Delta, the Build
 * Journal shorts) and the 16:9 video (1920x1080: the weekly call). Any other
 * frame is refused, by name (`frameProblem`), never stretched to one of them.
 *
 * YouTube draws its own controls over a video, and anything under them is
 * hidden, so a burn-in stays inside the frame's safe area. The insets are
 * generous rounded fractions of the frame rather than YouTube's exact
 * figures, which move with each app release and screen.
 *
 * A frame is arranged in one of a closed family of layouts (`LAYOUTS`), one
 * per scene state; the cards layout is every video's before PDIP2 (#3668).
 * Placement is the class's, not each kind's: a burn-in names a region, and
 * a layout's regions never overlap, so two burn-ins on screen together never
 * cover each other (`__tests__/placement.test.ts`). A region's name keeps
 * one box in every layout of a frame (the same test), so a burn-in over the
 * whole video sits still across its scenes' layouts, and `./clash` can
 * compare burn-ins of scenes in different layouts by name. The host (`./host`) is
 * the exception the owner chose (C1485): it names no region and floats over
 * the safe area, covering what it covers. Each kind lays itself
 * out from the regions of the frame it is drawn for, so the same design
 * draws in either.
 *
 * Type is sized for a frame whose shorter side is 1080 px, as both are:
 * `typeScale` is the shorter side over 1080, so a caption reads at the same
 * size against the frame's shorter side whichever way the frame is turned.
 */

export type Box = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** A frame's size in pixels. */
export type FrameSize = { readonly width: number; readonly height: number }

/** The 9:16 short. */
export const PORTRAIT = { width: 1080, height: 1920 } as const

/** The 16:9 video. */
export const LANDSCAPE = { width: 1920, height: 1080 } as const

/**
 * How a frame is arranged (PDIP2, #3668): a closed family, one member per
 * scene state, each with its own regions over the same frame.
 *
 * - `cards`: a scene's card or picture under its headline, captions in the
 *   lower third. Every video before PDIP2 drew in it, and it draws as it did.
 * - `sideline-talk`: a conversation essay's talk, the cast on the sidelines
 *   either side of the stadium board, under a title bar, over captions.
 * - `sideline-card`: a card panel over the left sideline and the board, the
 *   right sideline still held.
 * - `sideline-moment`: the camera pushed into the board, under the title bar.
 * - `beside`: a guide's app screen (C2742, #2980): the phone the scene's own
 *   picture holds down the left at the frame's height, and the words and
 *   captions beside it, so neither covers the other.
 * - `cast-cards`: a conversation essay's card with a character who points at
 *   it (C2967): the cards layout's header and body whole, and a place for each
 *   of the cast either side of the captions under them, so it covers neither.
 *
 * A scene names its layout, and a series version names the one its scenes
 * take unless they say otherwise (`@some-ui/video-render`), so a published
 * video's layout never changes under it.
 */
export const LAYOUTS = [
  "cards",
  "sideline-talk",
  "sideline-card",
  "sideline-moment",
  "ember",
  "beside",
  "cast-cards",
] as const
export type Layout = (typeof LAYOUTS)[number]

export const isLayout = (value: unknown): value is Layout =>
  LAYOUTS.some((l) => l === value)

/** The regions each layout has. */
type RegionsIn = {
  readonly cards: "header" | "body" | "lower-third" | "gutter" | "foot"
  readonly "sideline-talk":
    | "title-bar"
    | "stage-left"
    | "board"
    | "stands"
    | "stage-right"
    | "disclosure"
    | "captions"
    | "foot"
  readonly "sideline-card":
    | "title-bar"
    | "panel"
    | "stage-right"
    | "disclosure"
    | "captions"
    | "foot"
  readonly "sideline-moment": "title-bar" | "close-up"
  readonly ember: "sidebar"
  readonly beside: "beside-captions" | "foot"
  readonly "cast-cards":
    | "header"
    | "body"
    | "cast-left"
    | "cast-captions"
    | "cast-right"
    | "foot"
}

/** The bands a burn-in may draw in, in layout `L`. */
export type RegionOf<L extends Layout> = RegionsIn[L]

/** A frame in one layout: its safe area, and where in it a burn-in may sit. */
export type Geometry<L extends Layout = "cards"> = {
  readonly frame: FrameSize
  readonly layout: L
  /** Where YouTube draws nothing over the video. */
  readonly safeArea: Box
  readonly regions: Readonly<Record<RegionOf<L>, Box>>
  /** The frame's shorter side over 1080: what type sizes are multiplied by. */
  readonly typeScale: number
}

/** A frame in any layout; its `layout` says which regions it has. */
export type AnyGeometry = { [L in Layout]: Geometry<L> }[Layout]

/** The layouts a conversation essay's sideline is drawn in. */
export type SidelineGeometry = Exclude<
  AnyGeometry,
  Geometry | Geometry<"ember"> | Geometry<"beside"> | Geometry<"cast-cards">
>

/** The Ember stage's frame: the fire, the cast and the sky are drawn under it. */
export type EmberGeometry = Geometry<"ember">

type Insets = {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}

const safeAreaOf = (frame: FrameSize, insets: Insets): Box => ({
  x: insets.left,
  y: insets.top,
  width: frame.width - insets.left - insets.right,
  height: frame.height - insets.top - insets.bottom,
})

/** Under the safe area, across its width, to the frame's bottom edge. */
const footOf = (frame: FrameSize, safe: Box): Box => ({
  x: safe.x,
  y: safe.y + safe.height,
  width: safe.width,
  height: frame.height - safe.y - safe.height,
})

const typeScaleOf = (frame: FrameSize): number =>
  Math.min(frame.width, frame.height) / 1080

/** Each inset of the 1080x1920 short, in its pixels, and why it is there. */
const PORTRAIT_INSETS = {
  /** 8%: the search and menu buttons along the top. */
  top: 154,
  /** 15%: the like, comment, share and sound column on the right. */
  right: 162,
  /** 20%: the title, channel, subscribe button and sound line. */
  bottom: 384,
  /** 6%: a margin so nothing touches the edge. */
  left: 65,
} as const

const PORTRAIT_SAFE = safeAreaOf(PORTRAIT, PORTRAIT_INSETS)

/**
 * The short's bands:
 *
 * - `header`: the band above the picture, where a scene's kicker, headline
 *   and line sit, where the Build Journal shorts have always had them
 *   (54 px in, above the picture at 250 px). It reaches into the safe
 *   area's top and right insets, as those shorts' headers do; a header
 *   design that must clear YouTube's top buttons keeps to its safe part.
 * - `body`: the picture's window below it, down to the lower third, where a
 *   card's text sits.
 * - `lower-third`: the safe area's bottom band, where captions sit.
 * - `gutter`: the strip of ground left of the picture's window, where the
 *   authorship mark stays small between its intro and its end card. Like the header it is
 *   outside the safe area's left margin; nothing of YouTube's is drawn there.
 * - `foot`: under the safe area, across its width, to the frame's bottom
 *   edge: inside the band a stage leaves empty for captions, below the
 *   lower third they are drawn in. YouTube draws its title there, so only
 *   what is never uploaded sits in it: a preview's mark (`./preview-mark`).
 */
const PORTRAIT_GEOMETRY: Geometry = {
  frame: PORTRAIT,
  layout: "cards",
  safeArea: PORTRAIT_SAFE,
  regions: {
    header: { x: 54, y: 40, width: 972, height: 210 },
    body: { x: 54, y: 250, width: 972, height: 1000 },
    "lower-third": {
      x: PORTRAIT_SAFE.x,
      y: 1250,
      width: PORTRAIT_SAFE.width,
      height: PORTRAIT_SAFE.y + PORTRAIT_SAFE.height - 1250,
    },
    gutter: { x: 6, y: 250, width: 42, height: 1000 },
    foot: footOf(PORTRAIT, PORTRAIT_SAFE),
  },
  typeScale: typeScaleOf(PORTRAIT),
}

/**
 * Each inset of the 1920x1080 video, in its pixels, and why it is there.
 * YouTube's landscape player draws a title band along the top and the
 * progress bar and controls along the bottom, and nothing down either side.
 */
const LANDSCAPE_INSETS = {
  /** 8%: the title, the channel's picture and the buttons beside them. */
  top: 86,
  /** 5%: a margin so nothing touches the edge. */
  right: 96,
  /** 12%: the progress bar and the row of controls under it. */
  bottom: 130,
  /** 5%: a margin so nothing touches the edge. */
  left: 96,
} as const

const LANDSCAPE_SAFE = safeAreaOf(LANDSCAPE, LANDSCAPE_INSETS)

/** Where the 16:9 video's lower third starts: room for two rows of captions. */
const LANDSCAPE_LOWER_THIRD_Y = 700

/**
 * The 16:9 video's bands, the short's turned on its side:
 *
 * - `header`: across the top of the safe area's width, as deep as the
 *   short's (40 px down, 210 px deep), so a scene's kicker, headline and
 *   line sit at the same depths; like the short's it reaches into the top
 *   inset.
 * - `body`: the safe area's width below it, down to the lower third.
 * - `lower-third`: the safe area's bottom 250 px, which holds a caption's
 *   two rows in any look above its lift (`captions/layout`).
 * - `gutter`: a strip in the left margin beside the body, as on the short.
 * - `foot`: under the safe area, as on the short.
 */
const LANDSCAPE_GEOMETRY: Geometry = {
  frame: LANDSCAPE,
  layout: "cards",
  safeArea: LANDSCAPE_SAFE,
  regions: {
    header: {
      x: LANDSCAPE_SAFE.x,
      y: 40,
      width: LANDSCAPE_SAFE.width,
      height: 210,
    },
    body: {
      x: LANDSCAPE_SAFE.x,
      y: 250,
      width: LANDSCAPE_SAFE.width,
      height: LANDSCAPE_LOWER_THIRD_Y - 250,
    },
    "lower-third": {
      x: LANDSCAPE_SAFE.x,
      y: LANDSCAPE_LOWER_THIRD_Y,
      width: LANDSCAPE_SAFE.width,
      height:
        LANDSCAPE_SAFE.y + LANDSCAPE_SAFE.height - LANDSCAPE_LOWER_THIRD_Y,
    },
    gutter: { x: 48, y: 250, width: 42, height: LANDSCAPE_LOWER_THIRD_Y - 250 },
    foot: footOf(LANDSCAPE, LANDSCAPE_SAFE),
  },
  typeScale: typeScaleOf(LANDSCAPE),
}

/**
 * The sideline layouts' bands, in the 16:9 video only, measured from the
 * essay the owner picked the layout from ("Playoff Delta IP", CONVO-PD's
 * renderer at 960x540, doubled) and moved inside the safe area where it
 * strayed:
 *
 * - `title-bar`: the frame's whole width above the safe area's top, where
 *   the reference's bar sits (80 px and a 6 px rule). Its ground runs edge
 *   to edge; its words keep to the safe area's width.
 * - `stage-left`, `board`, `stage-right`: the sidelines either side of the
 *   stadium board (576x324, 16:9, above the stands), from just under the
 *   bar down to the disclosure's band. The cast stands in the sidelines.
 * - `panel`: a card over the left sideline and the board, where the
 *   reference's verdict panel sits (48, 116, 1224x768 doubled, cut to the
 *   band above the disclosure).
 * - `disclosure`: the lower third's band above the captions, where who made
 *   what is said.
 * - `captions`: the safe area's bottom 214 px: a speaker chip over two rows.
 *   The reference ran its captions under YouTube's controls; here they end
 *   at the safe area's bottom.
 * - `close-up`: the board as the camera's push leaves it, 90% of the frame's
 *   width (the owner's ceremony, on #3668) and 16:9, under the bar. At that
 *   width it runs into the foot, under YouTube's controls, so the moment
 *   layout has no foot, and what the board says keeps to the safe area.
 * - `foot`: as in the cards layout, the same box.
 */
const SIDELINE_TOP = 96
const SIDELINE_BOTTOM = 616
const CAPTIONS_TOP = 736
const BOARD = { width: 576, height: 324 } as const

const TITLE_BAR: Box = {
  x: 0,
  y: 0,
  width: LANDSCAPE.width,
  height: LANDSCAPE_INSETS.top,
}
const STAGE_LEFT: Box = {
  x: LANDSCAPE_SAFE.x,
  y: SIDELINE_TOP,
  width: (LANDSCAPE.width - BOARD.width) / 2 - LANDSCAPE_SAFE.x,
  height: SIDELINE_BOTTOM - SIDELINE_TOP,
}
const BOARD_BOX: Box = {
  x: (LANDSCAPE.width - BOARD.width) / 2,
  y: SIDELINE_TOP,
  ...BOARD,
}
const STAGE_RIGHT: Box = {
  ...STAGE_LEFT,
  x: BOARD_BOX.x + BOARD_BOX.width,
}
/** Under the board, between the sidelines, down to the disclosure's band. */
const STANDS: Box = {
  x: BOARD_BOX.x,
  y: BOARD_BOX.y + BOARD_BOX.height,
  width: BOARD_BOX.width,
  height: SIDELINE_BOTTOM - BOARD_BOX.y - BOARD_BOX.height,
}
const PANEL: Box = {
  ...STAGE_LEFT,
  width: STAGE_RIGHT.x - STAGE_LEFT.x,
}
const DISCLOSURE: Box = {
  x: LANDSCAPE_SAFE.x,
  y: SIDELINE_BOTTOM,
  width: LANDSCAPE_SAFE.width,
  height: CAPTIONS_TOP - SIDELINE_BOTTOM,
}
const CAPTIONS: Box = {
  x: LANDSCAPE_SAFE.x,
  y: CAPTIONS_TOP,
  width: LANDSCAPE_SAFE.width,
  height: LANDSCAPE_SAFE.y + LANDSCAPE_SAFE.height - CAPTIONS_TOP,
}
const CLOSE_UP: Box = {
  x: LANDSCAPE_SAFE.x,
  y: TITLE_BAR.height,
  width: LANDSCAPE_SAFE.width,
  height: LANDSCAPE.height - TITLE_BAR.height,
}

/**
 * The Ember stage (the conversation template's fire scene, the owner's
 * "Ember"): the sky's right edge, under the score and clear of Tin Bird, the
 * fire and the captions. A layer drawn here is subtle, for an eye that
 * wanders to it, never centre stage (the owner, 2026-12-20).
 */
const EMBER_SIDEBAR: Box = { x: 1560, y: 190, width: 320, height: 700 }

/**
 * Beside a guide's phone: the `captions` band's depth, right of where the
 * screen-zoom composition holds the phone (`ASIDE_LEFT` there, 0.385 of the
 * frame's width).
 */
const BESIDE_CAPTIONS: Box = {
  ...CAPTIONS,
  x: 740,
  width: CAPTIONS.x + CAPTIONS.width - 740,
}

/**
 * Where the cast stands under a data card (C2967): the two ends of the lower
 * third, as large as it floats in the cards layout, with the captions
 * between them.
 */
const CAST_PX = 228
const CAST_GAP = 16
const LANDSCAPE_THIRD = LANDSCAPE_GEOMETRY.regions["lower-third"]
const CAST_LEFT: Box = {
  x: LANDSCAPE_THIRD.x,
  y: LANDSCAPE_THIRD.y + LANDSCAPE_THIRD.height - CAST_PX,
  width: CAST_PX,
  height: CAST_PX,
}
const CAST_RIGHT: Box = {
  ...CAST_LEFT,
  x: LANDSCAPE_THIRD.x + LANDSCAPE_THIRD.width - CAST_PX,
}
const CAST_CAPTIONS: Box = {
  ...LANDSCAPE_THIRD,
  x: CAST_LEFT.x + CAST_PX + CAST_GAP,
  width: LANDSCAPE_THIRD.width - 2 * (CAST_PX + CAST_GAP),
}

const sideline = <L extends Exclude<Layout, "cards">>(
  layout: L,
  regions: Readonly<Record<RegionOf<L>, Box>>
): Geometry<L> => ({
  frame: LANDSCAPE,
  layout,
  safeArea: LANDSCAPE_SAFE,
  regions,
  typeScale: typeScaleOf(LANDSCAPE),
})

const GEOMETRIES: ReadonlyArray<AnyGeometry> = [
  PORTRAIT_GEOMETRY,
  LANDSCAPE_GEOMETRY,
  sideline("sideline-talk", {
    "title-bar": TITLE_BAR,
    "stage-left": STAGE_LEFT,
    board: BOARD_BOX,
    stands: STANDS,
    "stage-right": STAGE_RIGHT,
    disclosure: DISCLOSURE,
    captions: CAPTIONS,
    foot: LANDSCAPE_GEOMETRY.regions.foot,
  }),
  sideline("sideline-card", {
    "title-bar": TITLE_BAR,
    panel: PANEL,
    "stage-right": STAGE_RIGHT,
    disclosure: DISCLOSURE,
    captions: CAPTIONS,
    foot: LANDSCAPE_GEOMETRY.regions.foot,
  }),
  sideline("sideline-moment", {
    "title-bar": TITLE_BAR,
    "close-up": CLOSE_UP,
  }),
  sideline("ember", { sidebar: EMBER_SIDEBAR }),
  sideline("beside", {
    "beside-captions": BESIDE_CAPTIONS,
    foot: LANDSCAPE_GEOMETRY.regions.foot,
  }),
  sideline("cast-cards", {
    header: LANDSCAPE_GEOMETRY.regions.header,
    body: LANDSCAPE_GEOMETRY.regions.body,
    "cast-left": CAST_LEFT,
    "cast-captions": CAST_CAPTIONS,
    "cast-right": CAST_RIGHT,
    foot: LANDSCAPE_GEOMETRY.regions.foot,
  }),
]

const sameSize = (a: FrameSize, b: FrameSize): boolean =>
  a.width === b.width && a.height === b.height

/** The frames burn-ins are drawn for. */
export const FRAMES: ReadonlyArray<FrameSize> = GEOMETRIES.filter(
  (g) => g.layout === "cards"
).map((g) => g.frame)

/** A frame as its size reads, `1080x1920`. */
export const frameName = (frame: FrameSize): string =>
  `${frame.width}x${frame.height}`

/** The layouts `frame` is drawn in, `cards` first. */
export const layoutsOf = (frame: FrameSize): ReadonlyArray<Layout> =>
  GEOMETRIES.filter((g) => sameSize(g.frame, frame)).map((g) => g.layout)

const find = (frame: FrameSize, layout: Layout): AnyGeometry | undefined =>
  GEOMETRIES.find((g) => g.layout === layout && sameSize(g.frame, frame))

/** Why burn-ins can't be drawn into `frame`; null when they can. */
export const frameProblem = (frame: FrameSize): string | null =>
  find(frame, "cards") === undefined
    ? `burn-ins are drawn for ${FRAMES.map(frameName).join(" or ")}, not ${frameName(frame)}`
    : null

/** Why `frame` can't be drawn in `layout`; null when it can. */
export function layoutProblem(frame: FrameSize, layout: Layout): string | null {
  const unsupported = frameProblem(frame)
  if (unsupported !== null) return unsupported
  if (find(frame, layout) !== undefined) return null
  const frames = GEOMETRIES.filter((g) => g.layout === layout).map((g) =>
    frameName(g.frame)
  )
  return `the ${layout} layout is drawn in ${frames.join(" or ")}, not ${frameName(frame)}`
}

/**
 * The frame's safe area and regions in `layout` (the cards layout when it
 * names none); throws for a frame or layout burn-ins aren't drawn in.
 */
export function geometryOf(frame: FrameSize): Geometry
export function geometryOf(frame: FrameSize, layout: Layout): AnyGeometry
export function geometryOf(
  frame: FrameSize,
  layout: Layout = "cards"
): AnyGeometry {
  const found = find(frame, layout)
  if (found === undefined)
    throw new Error(layoutProblem(frame, layout) ?? "no frame")
  return found
}

/** Whether two boxes share any area; touching edges do not. */
export const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height

/** Whether `inner` lies wholly inside `outer`. */
export const inside = (inner: Box, outer: Box): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height
