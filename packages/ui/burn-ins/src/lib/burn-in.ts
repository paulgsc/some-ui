/**
 * The burn-in contract (STUDIO ST15): what code draws into a video's frame.
 *
 * A burn-in is a `kind` (a closed union), a named, frozen `design` of how it
 * looks, and `params`, this video's data for it, carried in the cut list
 * (`@some-ui/video-render`'s `BurnInSchema`). `prepare` validates the params
 * against the kind's schema once, saying every reason they can't be drawn,
 * and `frameAt` gives what is on screen `t` ms after the burn-in starts: pure,
 * so the preview page, the recorder and a test agree at every moment. A
 * burn-in is prepared for one frame (`./geometry`: the 9:16 short or the
 * 16:9 video) in one of its layouts (the cards layout unless it says), and
 * laid out from that layout's regions. A kind draws in the layouts
 * `REGIONS_OF` names for it, and is refused, by name, in any other.
 *
 * A design a published video used is never edited; a change is a new design.
 * Each kind draws only inside its regions (`./geometry`), so two burn-ins on
 * screen together never cover each other; the one exception is the host
 * (`./host`), in the cards layout a layer of its own over the card that claims
 * no region (C1485).
 */

import { assertNever } from "@some-ui/intent-kit"
import { EMOTIONS } from "@some-ui/styles/brand/host"
import { z } from "zod"

import {
  AUTHORSHIP_DESIGNS,
  authorshipAt,
  authorshipBoxes,
  AuthorshipParamsSchema,
  drawAuthorship,
  type AuthorshipDrawing,
  type AuthorshipFrame,
} from "./authorship"
import {
  badgeBoxes,
  drawStatusBadge,
  STATUS_BADGE_DESIGNS,
  statusBadgeAt,
  StatusBadgeParamsSchema,
  type StatusBadgeDrawing,
  type StatusBadgeFrame,
} from "./badge"
import {
  BARS_DESIGNS,
  barsAt,
  barsBoxes,
  BarsParamsSchema,
  drawBars,
  type BarsDrawing,
  type BarsFrame,
} from "./bars"
import { frameAt as captionFrameAt, type CaptionFrame } from "./captions/frame"
import type { CaptionGeometry } from "./captions/layout"
import {
  isThemeId,
  sizedFor,
  THEME_IDS,
  THEMES,
  type CaptionTheme,
  type ThemeId,
} from "./captions/theme"
import { captionsFor, runtimeOf, type Caption } from "./captions/timing"
import {
  CHEAT_SHEET_DESIGNS,
  cheatSheetAt,
  cheatSheetBoxes,
  CheatSheetParamsSchema,
  drawCheatSheet,
  type CheatSheetDrawing,
  type CheatSheetFrame,
} from "./cheat-sheet"
import {
  DISCLOSURE_DESIGNS,
  DisclosureParamsSchema,
  drawDisclosure,
  type DisclosureFrame,
} from "./disclosure"
import {
  drawFlow,
  FLOW_DESIGNS,
  flowAt,
  flowBoxes,
  FlowParamsSchema,
  type FlowDrawing,
  type FlowFrame,
} from "./flow"
import {
  drawGameCard,
  GAME_CARD_DESIGNS,
  gameCardBoxes,
  GameCardParamsSchema,
  type GameCardFrame,
} from "./game-card"
import {
  geometryOf,
  layoutProblem,
  LAYOUTS,
  type Box,
  type FrameSize,
  type Geometry,
  type Layout,
  type EmberGeometry,
  type RegionOf,
  type SidelineGeometry,
} from "./geometry"
import {
  drawHost,
  HOST_DESIGNS,
  hostAt,
  hostBox,
  HostParamsSchema,
  type HostDrawing,
  type HostFrame,
  type HostGeometry,
} from "./host"
import {
  CARD_DESIGNS,
  cardFrame,
  CardParamsSchema,
  headlineFrame,
  HeadlineParamsSchema,
  JOURNAL_DESIGNS,
  textBoxes,
  type CardDesign,
  type TextFrame,
} from "./journal"
import {
  drawLegend,
  LEGEND_DESIGNS,
  legendAt,
  legendBoxes,
  LegendParamsSchema,
  type LegendDrawing,
  type LegendFrame,
} from "./legend"
import { isOneOf, type Parsed } from "./parsed"
import {
  drawPreviewMark,
  PREVIEW_MARK_DESIGNS,
  PreviewMarkParamsSchema,
} from "./preview-mark"
import {
  drawQuiz,
  QUIZ_DESIGNS,
  quizAt,
  quizBoxes,
  QuizParamsSchema,
  type QuizDrawing,
  type QuizFrame,
} from "./quiz"
import {
  drawReaction,
  DESIGN_STAGE,
  REACTION_DESIGNS,
  reactionAt,
  ReactionParamsSchema,
  type ReactionDrawing,
  type ReactionFrame,
} from "./reaction"
import {
  drawRule,
  RULE_DESIGNS,
  ruleAt,
  ruleBoxes,
  RuleParamsSchema,
  type RuleDrawing,
  type RuleFrame,
} from "./rule"
import {
  drawScatter,
  SCATTER_DESIGNS,
  scatterAt,
  scatterBoxes,
  ScatterParamsSchema,
  type ScatterDrawing,
  type ScatterFrame,
} from "./scatter"
import {
  drawStatPair,
  STAT_PAIR_DESIGNS,
  statPairAt,
  statPairBoxes,
  StatPairParamsSchema,
  type StatPairDrawing,
  type StatPairFrame,
} from "./stat-pair"
import {
  drawTerminal,
  TERMINAL_DESIGNS,
  terminalAt,
  terminalBoxes,
  TerminalParamsSchema,
  type TerminalDrawing,
  type TerminalFrame,
} from "./terminal"
import {
  drawTitleBar,
  TITLE_BAR_DESIGNS,
  titleBarAt,
  TitleBarParamsSchema,
  type TitleBarDrawing,
  type TitleBarFrame,
} from "./title-bar"
import { WHOSE } from "./whose"

export const KINDS = [
  "captions",
  "headline",
  "card",
  "authorship",
  "game-card",
  "preview-mark",
  "status-badge",
  "terminal",
  "cheat-sheet",
  "legend",
  "rule",
  "flow",
  "bars",
  "stat-pair",
  "scatter",
  "quiz",
  "host",
  "title-bar",
  "disclosure",
  "reaction",
] as const
export type Kind = (typeof KINDS)[number]

export const isKind = (value: unknown): value is Kind => isOneOf(KINDS, value)

/** Each kind's designs, the first its default. */
export const DESIGNS = {
  captions: THEME_IDS,
  headline: JOURNAL_DESIGNS,
  card: CARD_DESIGNS,
  authorship: AUTHORSHIP_DESIGNS,
  "game-card": GAME_CARD_DESIGNS,
  "preview-mark": PREVIEW_MARK_DESIGNS,
  "status-badge": STATUS_BADGE_DESIGNS,
  terminal: TERMINAL_DESIGNS,
  "cheat-sheet": CHEAT_SHEET_DESIGNS,
  legend: LEGEND_DESIGNS,
  rule: RULE_DESIGNS,
  flow: FLOW_DESIGNS,
  bars: BARS_DESIGNS,
  "stat-pair": STAT_PAIR_DESIGNS,
  reaction: REACTION_DESIGNS,
  scatter: SCATTER_DESIGNS,
  quiz: QUIZ_DESIGNS,
  host: HOST_DESIGNS,
  "title-bar": TITLE_BAR_DESIGNS,
  disclosure: DISCLOSURE_DESIGNS,
} as const satisfies Record<Kind, ReadonlyArray<string>>

/** The regions a kind may name in each layout it draws in. */
type RegionsByLayout = { readonly [L in Layout]?: ReadonlyArray<RegionOf<L>> }

/** A full card's regions: the same boxes with a character under it who points at it (C2967). */
const FULL_CARD = {
  cards: ["header", "body"],
  "cast-cards": ["header", "body"],
} as const satisfies RegionsByLayout

/** Where each kind draws, layout by layout; a layout it doesn't name, it isn't drawn in. */
const REGIONS_OF = {
  // In a sideline scene's own band, under the disclosure; a moment has none.
  captions: {
    cards: ["lower-third"],
    "sideline-talk": ["captions"],
    "sideline-card": ["captions"],
    beside: ["beside-captions"],
    "cast-cards": ["cast-captions"],
  },
  headline: { cards: ["header"] },
  card: FULL_CARD,
  // The intro and end card hold a bare card's header and body; between
  // them the mark keeps to the gutter.
  authorship: { cards: ["gutter", "header", "body"] },
  // A panel at the body's top, under a scene's headline, over its picture.
  "game-card": { cards: ["body"] },
  // Under the safe area, where only what is never uploaded sits.
  "preview-mark": { cards: ["foot"] },
  // At the body's top left, over the scene's picture or a bare card.
  "status-badge": { cards: ["body"] },
  // A card over a bare scene: its title in the header, its window in the body.
  terminal: FULL_CARD,
  "cheat-sheet": FULL_CARD,
  legend: FULL_CARD,
  rule: FULL_CARD,
  flow: FULL_CARD,
  bars: FULL_CARD,
  "stat-pair": FULL_CARD,
  scatter: FULL_CARD,
  quiz: FULL_CARD,
  // None in the cards layout: the host floats over the card, wherever it
  // sits (C1485, `./host`). On the sideline it stands on its character's
  // own sideline, and claims it; a card's panel covers the left one. Under
  // a card it points at, it stands by the captions (C2967).
  host: {
    cards: [],
    "sideline-talk": ["stage-left", "stage-right"],
    "sideline-card": ["stage-right"],
    "cast-cards": ["cast-left", "cast-right"],
  },
  // Over the whole video: one box in every sideline layout (`./geometry`).
  "title-bar": {
    "sideline-talk": ["title-bar"],
    "sideline-card": ["title-bar"],
    "sideline-moment": ["title-bar"],
  },
  // Above the captions, wherever a scene has them.
  disclosure: {
    "sideline-talk": ["disclosure"],
    "sideline-card": ["disclosure"],
  },
  // The talk layout's middle column, which the sidelines leave clear.
  reaction: { "sideline-talk": ["board", "stands"], ember: ["sidebar"] },
} as const satisfies { readonly [K in Kind]: RegionsByLayout }

/** The layouts `kind` is drawn in. */
export const layoutsOfKind = (kind: Kind): ReadonlyArray<Layout> => {
  const by: RegionsByLayout = REGIONS_OF[kind]
  return LAYOUTS.filter((l) => by[l] !== undefined)
}

/** The layouts `kind` draws in, in `design`: a reaction's sidebar designs only on the Ember stage. */
export const layoutsOfDesign = (
  kind: Kind,
  design: string
): ReadonlyArray<Layout> =>
  kind === "reaction" ? layoutsOfReaction(design) : layoutsOfKind(kind)

/** A reaction design's layouts, by its stage (`DESIGN_STAGE`); none for a design it doesn't have. */
function layoutsOfReaction(design: string): ReadonlyArray<Layout> {
  const d = REACTION_DESIGNS.find((x) => x === design)
  if (d === undefined) return []
  const sidebar = DESIGN_STAGE[d] === "sidebar"
  return layoutsOfKind("reaction").filter((l) => (l === "ember") === sidebar)
}

/**
 * Why a burn-in drawn in `own` layout over scenes in `spans` (a whole
 * video's: every scene's layout) can't be. It is recorded once, in its own
 * layout, so in each other layout it must be drawn, and drawn the same:
 * every reason it can't be prepared there, and every layout it would be
 * drawn differently in (a host stands on its sideline in one, floats in
 * another), each said once with the layouts it comes up in. It is prepared
 * in each, not read from `REGIONS_OF`, since whether a kind draws there
 * turns on its params (a Mochi host has no sideline in `sideline-card`).
 * One that can't be drawn in its own layout is left to the recorder's
 * `load`, which says why and marks a refusal for fit (`./parsed`).
 */
export function spanProblems(
  b: BurnInData,
  own: Layout,
  spans: ReadonlyArray<Layout>,
  frame: FrameSize
): ReadonlyArray<string> {
  const mine = prepare(b, frame, own)
  if (!mine.ok) return []
  const drawn = sameness(mine.value)
  // Each problem once, with every layout it comes up in.
  const layoutsOf = new Map<string, Array<Layout>>()
  const add = (problem: string, layout: Layout): void => {
    layoutsOf.set(problem, [...(layoutsOf.get(problem) ?? []), layout])
  }
  for (const layout of new Set(spans)) {
    if (layout === own) continue
    const p = prepare(b, frame, layout)
    if (!p.ok) for (const problem of p.problems) add(problem, layout)
    else if (sameness(p.value) !== drawn)
      add(
        `${burnInName(b)}: it is drawn differently there than in the ${own} layout it is recorded in`,
        layout
      )
  }
  return [...layoutsOf].map(
    ([problem, layouts]) =>
      `${problem} (in the ${layouts.join(" and ")} layout of a scene under it)`
  )
}

/**
 * What a prepared burn-in draws, as a key. Its geometry is kept: captions
 * carry one and draw from its band, so leaving it out could call two
 * bands the same; a kind drawn from its own region alone carries none, so
 * it compares equal wherever that region keeps its box.
 */
const sameness = (p: Prepared): string => JSON.stringify(p)

/** The regions `kind` draws in, in `layout`; empty when it isn't drawn there. */
export const regionsOfKind = (
  kind: Kind,
  layout: Layout
): ReadonlyArray<string> => {
  const by: RegionsByLayout = REGIONS_OF[kind]
  return by[layout] ?? []
}

const TimedWordSchema = z
  .object({
    text: z.string().min(1),
    startMs: z.number().nonnegative(),
    endMs: z.number().nonnegative(),
    /**
     * What the speaker feels saying it, in the host's emotions (HOST7):
     * Mochi's, which hold every shared one and the owner's own beats.
     */
    notes: z
      .array(
        z.strictObject({
          emotion: z.enum(EMOTIONS.mochi),
          weight: z.number().min(0).max(1),
        })
      )
      .optional(),
  })
  .refine((w) => w.endMs >= w.startMs, {
    error: "a word ends after it starts",
  })

const CaptionParamsSchema = z.object({
  /** The speaker's lines, each word with when it is said, and who says it. */
  lines: z.array(
    z.object({
      words: z.array(TimedWordSchema).min(1),
      speaker: z
        .strictObject({
          name: z.string().trim().min(1).max(16),
          whose: z.enum(WHOSE),
        })
        .optional(),
    })
  ),
})

/** A burn-in as the cut list carries it. */
export type BurnInData = {
  readonly kind: string
  readonly design: string
  readonly params: unknown
}

/** A burn-in whose params are checked, ready to draw at any time. */
export type Prepared =
  | {
      readonly kind: "captions"
      readonly design: ThemeId
      /** The design's look, sized for the frame. */
      readonly theme: CaptionTheme
      readonly geometry: CaptionGeometry
      readonly captions: ReadonlyArray<Caption>
    }
  | {
      readonly kind: "headline" | "card"
      readonly design: CardDesign
      readonly frame: TextFrame
    }
  | {
      readonly kind: "authorship"
      readonly design: (typeof AUTHORSHIP_DESIGNS)[number]
      readonly drawing: AuthorshipDrawing
    }
  | {
      readonly kind: "game-card"
      readonly design: (typeof GAME_CARD_DESIGNS)[number]
      readonly frame: GameCardFrame
    }
  | {
      readonly kind: "preview-mark"
      readonly design: (typeof PREVIEW_MARK_DESIGNS)[number]
      readonly frame: TextFrame
    }
  | {
      readonly kind: "status-badge"
      readonly design: (typeof STATUS_BADGE_DESIGNS)[number]
      readonly drawing: StatusBadgeDrawing
    }
  | {
      readonly kind: "terminal"
      readonly design: (typeof TERMINAL_DESIGNS)[number]
      readonly drawing: TerminalDrawing
    }
  | {
      readonly kind: "cheat-sheet"
      readonly design: (typeof CHEAT_SHEET_DESIGNS)[number]
      readonly drawing: CheatSheetDrawing
    }
  | {
      readonly kind: "legend"
      readonly design: (typeof LEGEND_DESIGNS)[number]
      readonly drawing: LegendDrawing
    }
  | {
      readonly kind: "rule"
      readonly design: (typeof RULE_DESIGNS)[number]
      readonly drawing: RuleDrawing
    }
  | {
      readonly kind: "flow"
      readonly design: (typeof FLOW_DESIGNS)[number]
      readonly drawing: FlowDrawing
    }
  | {
      readonly kind: "bars"
      readonly design: (typeof BARS_DESIGNS)[number]
      readonly drawing: BarsDrawing
    }
  | {
      readonly kind: "stat-pair"
      readonly design: (typeof STAT_PAIR_DESIGNS)[number]
      readonly drawing: StatPairDrawing
    }
  | {
      readonly kind: "scatter"
      readonly design: (typeof SCATTER_DESIGNS)[number]
      readonly drawing: ScatterDrawing
    }
  | {
      readonly kind: "quiz"
      readonly design: (typeof QUIZ_DESIGNS)[number]
      readonly drawing: QuizDrawing
    }
  | {
      readonly kind: "host"
      readonly design: (typeof HOST_DESIGNS)[number]
      readonly drawing: HostDrawing
    }
  | {
      readonly kind: "title-bar"
      readonly design: (typeof TITLE_BAR_DESIGNS)[number]
      readonly drawing: TitleBarDrawing
    }
  | {
      readonly kind: "disclosure"
      readonly design: (typeof DISCLOSURE_DESIGNS)[number]
      readonly frame: DisclosureFrame
    }
  | {
      readonly kind: "reaction"
      readonly design: (typeof REACTION_DESIGNS)[number]
      readonly drawing: ReactionDrawing
    }

/** What is on screen at a moment. */
export type BurnInFrame =
  | {
      readonly kind: "captions"
      readonly design: ThemeId
      /** The design's look, sized for the frame. */
      readonly theme: CaptionTheme
      readonly frame: CaptionFrame
    }
  | {
      readonly kind: "headline" | "card"
      readonly design: CardDesign
      readonly frame: TextFrame
    }
  | {
      readonly kind: "authorship"
      readonly design: (typeof AUTHORSHIP_DESIGNS)[number]
      readonly frame: AuthorshipFrame
    }
  | {
      readonly kind: "game-card"
      readonly design: (typeof GAME_CARD_DESIGNS)[number]
      readonly frame: GameCardFrame
    }
  | {
      readonly kind: "preview-mark"
      readonly design: (typeof PREVIEW_MARK_DESIGNS)[number]
      readonly frame: TextFrame
    }
  | {
      readonly kind: "status-badge"
      readonly design: (typeof STATUS_BADGE_DESIGNS)[number]
      readonly frame: StatusBadgeFrame
    }
  | {
      readonly kind: "terminal"
      readonly design: (typeof TERMINAL_DESIGNS)[number]
      readonly frame: TerminalFrame
    }
  | {
      readonly kind: "cheat-sheet"
      readonly design: (typeof CHEAT_SHEET_DESIGNS)[number]
      readonly frame: CheatSheetFrame
    }
  | {
      readonly kind: "legend"
      readonly design: (typeof LEGEND_DESIGNS)[number]
      readonly frame: LegendFrame
    }
  | {
      readonly kind: "rule"
      readonly design: (typeof RULE_DESIGNS)[number]
      readonly frame: RuleFrame
    }
  | {
      readonly kind: "flow"
      readonly design: (typeof FLOW_DESIGNS)[number]
      readonly frame: FlowFrame
    }
  | {
      readonly kind: "bars"
      readonly design: (typeof BARS_DESIGNS)[number]
      readonly frame: BarsFrame
    }
  | {
      readonly kind: "stat-pair"
      readonly design: (typeof STAT_PAIR_DESIGNS)[number]
      readonly frame: StatPairFrame
    }
  | {
      readonly kind: "scatter"
      readonly design: (typeof SCATTER_DESIGNS)[number]
      readonly frame: ScatterFrame
    }
  | {
      readonly kind: "quiz"
      readonly design: (typeof QUIZ_DESIGNS)[number]
      readonly frame: QuizFrame
    }
  | {
      readonly kind: "host"
      readonly design: (typeof HOST_DESIGNS)[number]
      readonly frame: HostFrame
      /** On a sideline (PDIP2) or by the captions (C2967): it claims the box it is drawn in; absent, it floats (C1485). */
      readonly staged?: true
    }
  | {
      readonly kind: "title-bar"
      readonly design: (typeof TITLE_BAR_DESIGNS)[number]
      readonly frame: TitleBarFrame
    }
  | {
      readonly kind: "disclosure"
      readonly design: (typeof DISCLOSURE_DESIGNS)[number]
      readonly frame: DisclosureFrame
    }
  | {
      readonly kind: "reaction"
      readonly design: (typeof REACTION_DESIGNS)[number]
      readonly frame: ReactionFrame
    }

const issues = (name: string, error: z.ZodError): ReadonlyArray<string> =>
  error.issues.map(
    (i) =>
      `${name}: ${i.path.length ? `${i.path.join(".")}: ` : ""}${i.message}`
  )

/** A kind's design and params checked, and drawn by `draw`. */
function checked<D extends string, P, V, G>(
  name: string,
  designs: ReadonlyArray<D>,
  b: BurnInData,
  schema: z.ZodType<P>,
  draw: (params: P, g: G, design: D) => Parsed<V>,
  g: G
): Parsed<{ readonly design: D; readonly value: V }> {
  if (!isOneOf(designs, b.design))
    return { ok: false, problems: [`${name}: no such design`] }
  const params = schema.safeParse(b.params)
  if (!params.success)
    return { ok: false, problems: issues(name, params.error) }
  const drawn = draw(params.data, g, b.design)
  if (!drawn.ok)
    return { ok: false, problems: drawn.problems.map((p) => `${name}: ${p}`) }
  return { ok: true, value: { design: b.design, value: drawn.value } }
}

/** A Build Journal kind's params checked and set. */
function journal<P>(
  name: string,
  kind: "headline" | "card",
  b: BurnInData,
  schema: z.ZodType<P>,
  draw: (params: P, g: Geometry, design: CardDesign) => Parsed<TextFrame>,
  g: Geometry
): Parsed<Prepared> {
  const c = checked(name, DESIGNS[kind], b, schema, draw, g)
  return c.ok
    ? {
        ok: true,
        value: { kind, design: c.value.design, frame: c.value.value },
      }
    : c
}

/** A burn-in as a problem names it: `the captions burn-in (bold)`. */
export const burnInName = (b: Pick<BurnInData, "kind" | "design">): string =>
  `the ${b.kind} burn-in (${b.design})`

/**
 * The burn-in checked and ready to draw into `frame` in `layout` (the cards
 * layout unless it says), or every reason it can't be drawn there.
 */
export function prepare(
  b: BurnInData,
  frame: FrameSize,
  layout: Layout = "cards"
): Parsed<Prepared> {
  const name = burnInName(b)
  const unsupported = layoutProblem(frame, layout)
  if (unsupported !== null)
    return { ok: false, problems: [`${name}: ${unsupported}`] }
  if (!isKind(b.kind)) return { ok: false, problems: [`${name}: no such kind`] }
  const kind = b.kind
  if (!layoutsOfKind(kind).includes(layout)) return notIn(name, kind, layout)
  const g = geometryOf(frame, layout)
  if (g.layout === "cards") return prepareCards(name, kind, b, g)
  if (g.layout === "ember") return prepareEmber(name, kind, b, g)
  // Beside a guide's phone only the captions are drawn: its picture draws
  // the rest (C2742).
  if (g.layout === "beside")
    return kind === "captions"
      ? prepareCaptions(name, b, g)
      : notIn(name, kind, g.layout)
  if (g.layout === "cast-cards") {
    if (kind === "captions") return prepareCaptions(name, b, g)
    if (kind === "host") return prepareHost(name, b, g)
    // A card is the cards layout's own, whose header and body it keeps whole.
    return prepareCards(name, kind, b, geometryOf(frame))
  }
  return prepareSideline(name, kind, b, g)
}

/**
 * Why `kind` can't be drawn in `layout`, from `REGIONS_OF`. `prepare` asks
 * it first; the switches' own branches for a kind out of their family only
 * keep them total, and say the same.
 */
const notIn = (name: string, kind: Kind, layout: Layout): Parsed<Prepared> => ({
  ok: false,
  problems: [
    `${name}: it is drawn in the ${layoutsOfKind(kind).join(" or ")} layout, not ${layout}`,
  ],
})

/** Captions in a layout that has a band for them (`./captions/layout`). */
function prepareCaptions(
  name: string,
  b: BurnInData,
  g: CaptionGeometry
): Parsed<Prepared> {
  if (!isThemeId(b.design))
    return { ok: false, problems: [`${name}: no such design`] }
  const params = CaptionParamsSchema.safeParse(b.params)
  if (!params.success)
    return { ok: false, problems: issues(name, params.error) }
  const theme = sizedFor(THEMES[b.design], g)
  return {
    ok: true,
    value: {
      kind: "captions",
      design: b.design,
      theme,
      geometry: g,
      captions: captionsFor(params.data.lines, theme, g),
    },
  }
}

/** The host, in a layout that has a place for it (`./host`). */
function prepareHost(
  name: string,
  b: BurnInData,
  g: HostGeometry
): Parsed<Prepared> {
  const c = checked(name, HOST_DESIGNS, b, HostParamsSchema, drawHost, g)
  return c.ok
    ? {
        ok: true,
        value: {
          kind: "host",
          design: c.value.design,
          drawing: c.value.value,
        },
      }
    : c
}

/** A kind drawn on the Ember stage: only the reaction's sidebar today. */
function prepareEmber(
  name: string,
  kind: Kind,
  b: BurnInData,
  g: EmberGeometry
): Parsed<Prepared> {
  if (kind !== "reaction") return notIn(name, kind, g.layout)
  const c = checked(
    name,
    REACTION_DESIGNS,
    b,
    ReactionParamsSchema,
    drawReaction,
    g
  )
  return c.ok
    ? {
        ok: true,
        value: { kind, design: c.value.design, drawing: c.value.value },
      }
    : c
}

/** A kind drawn in a sideline layout: the conversation essay's (PDIP2). */
function prepareSideline(
  name: string,
  kind: Kind,
  b: BurnInData,
  g: SidelineGeometry
): Parsed<Prepared> {
  switch (kind) {
    case "title-bar": {
      const c = checked(
        name,
        TITLE_BAR_DESIGNS,
        b,
        TitleBarParamsSchema,
        drawTitleBar,
        g
      )
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "disclosure": {
      if (g.layout === "sideline-moment") return notIn(name, kind, g.layout)
      const c = checked(
        name,
        DISCLOSURE_DESIGNS,
        b,
        DisclosureParamsSchema,
        drawDisclosure,
        g
      )
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, frame: c.value.value },
          }
        : c
    }
    case "reaction": {
      if (g.layout !== "sideline-talk") return notIn(name, kind, g.layout)
      const c = checked(
        name,
        REACTION_DESIGNS,
        b,
        ReactionParamsSchema,
        drawReaction,
        g
      )
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "captions": {
      if (g.layout === "sideline-moment") return notIn(name, kind, g.layout)
      return prepareCaptions(name, b, g)
    }
    case "host": {
      if (g.layout === "sideline-moment") return notIn(name, kind, g.layout)
      return prepareHost(name, b, g)
    }
    case "headline":
    case "card":
    case "authorship":
    case "game-card":
    case "preview-mark":
    case "status-badge":
    case "terminal":
    case "cheat-sheet":
    case "legend":
    case "rule":
    case "flow":
    case "bars":
    case "stat-pair":
    case "scatter":
    case "quiz": {
      return notIn(name, kind, g.layout)
    }
    default: {
      return assertNever(kind)
    }
  }
}

/** A kind drawn in the cards layout: every kind before PDIP2. */
function prepareCards(
  name: string,
  kind: Kind,
  b: BurnInData,
  g: Geometry
): Parsed<Prepared> {
  switch (kind) {
    case "captions": {
      return prepareCaptions(name, b, g)
    }
    case "headline": {
      return journal(name, kind, b, HeadlineParamsSchema, headlineFrame, g)
    }
    case "card": {
      return journal(name, kind, b, CardParamsSchema, cardFrame, g)
    }
    case "authorship": {
      const c = checked(
        name,
        AUTHORSHIP_DESIGNS,
        b,
        AuthorshipParamsSchema,
        drawAuthorship,
        g
      )
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "game-card": {
      const c = checked(
        name,
        GAME_CARD_DESIGNS,
        b,
        GameCardParamsSchema,
        drawGameCard,
        g
      )
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, frame: c.value.value },
          }
        : c
    }
    case "preview-mark": {
      const c = checked(
        name,
        PREVIEW_MARK_DESIGNS,
        b,
        PreviewMarkParamsSchema,
        drawPreviewMark,
        g
      )
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, frame: c.value.value },
          }
        : c
    }
    case "status-badge": {
      const c = checked(
        name,
        STATUS_BADGE_DESIGNS,
        b,
        StatusBadgeParamsSchema,
        drawStatusBadge,
        g
      )
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "terminal": {
      const c = checked(
        name,
        TERMINAL_DESIGNS,
        b,
        TerminalParamsSchema,
        drawTerminal,
        g
      )
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "cheat-sheet": {
      const c = checked(
        name,
        CHEAT_SHEET_DESIGNS,
        b,
        CheatSheetParamsSchema,
        drawCheatSheet,
        g
      )
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "legend": {
      const c = checked(
        name,
        LEGEND_DESIGNS,
        b,
        LegendParamsSchema,
        drawLegend,
        g
      )
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "rule": {
      const c = checked(name, RULE_DESIGNS, b, RuleParamsSchema, drawRule, g)
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "flow": {
      const c = checked(name, FLOW_DESIGNS, b, FlowParamsSchema, drawFlow, g)
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "bars": {
      const c = checked(name, BARS_DESIGNS, b, BarsParamsSchema, drawBars, g)
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "stat-pair": {
      const c = checked(
        name,
        STAT_PAIR_DESIGNS,
        b,
        StatPairParamsSchema,
        drawStatPair,
        g
      )
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "scatter": {
      const c = checked(
        name,
        SCATTER_DESIGNS,
        b,
        ScatterParamsSchema,
        drawScatter,
        g
      )
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "quiz": {
      const c = checked(name, QUIZ_DESIGNS, b, QuizParamsSchema, drawQuiz, g)
      return c.ok
        ? {
            ok: true,
            value: { kind, design: c.value.design, drawing: c.value.value },
          }
        : c
    }
    case "host": {
      return prepareHost(name, b, g)
    }
    case "title-bar":
    case "disclosure":
    case "reaction": {
      return notIn(name, kind, g.layout)
    }
    default: {
      return assertNever(kind)
    }
  }
}

/** What the burn-in shows `t` ms after it starts. */
export function frameAt(p: Prepared, t: number): BurnInFrame {
  switch (p.kind) {
    case "captions": {
      return {
        kind: p.kind,
        design: p.design,
        theme: p.theme,
        frame: captionFrameAt(p.captions, p.theme, p.geometry, t),
      }
    }
    case "headline":
    case "card":
    case "game-card":
    case "preview-mark":
    case "disclosure": {
      return p
    }
    case "authorship": {
      return {
        kind: p.kind,
        design: p.design,
        frame: authorshipAt(p.drawing, t),
      }
    }
    case "reaction": {
      return { kind: p.kind, design: p.design, frame: reactionAt(p.drawing, t) }
    }
    case "status-badge": {
      return {
        kind: p.kind,
        design: p.design,
        frame: statusBadgeAt(p.drawing, t),
      }
    }
    case "terminal": {
      return {
        kind: p.kind,
        design: p.design,
        frame: terminalAt(p.drawing, t),
      }
    }
    case "cheat-sheet": {
      return {
        kind: p.kind,
        design: p.design,
        frame: cheatSheetAt(p.drawing, t),
      }
    }
    case "legend": {
      return { kind: p.kind, design: p.design, frame: legendAt(p.drawing, t) }
    }
    case "rule": {
      return { kind: p.kind, design: p.design, frame: ruleAt(p.drawing, t) }
    }
    case "flow": {
      return { kind: p.kind, design: p.design, frame: flowAt(p.drawing, t) }
    }
    case "bars": {
      return { kind: p.kind, design: p.design, frame: barsAt(p.drawing, t) }
    }
    case "stat-pair": {
      return {
        kind: p.kind,
        design: p.design,
        frame: statPairAt(p.drawing, t),
      }
    }
    case "scatter": {
      return { kind: p.kind, design: p.design, frame: scatterAt(p.drawing, t) }
    }
    case "quiz": {
      return { kind: p.kind, design: p.design, frame: quizAt(p.drawing, t) }
    }
    case "host": {
      return {
        kind: p.kind,
        design: p.design,
        frame: hostAt(p.drawing, t),
        ...(p.drawing.stage === null ? {} : { staged: true as const }),
      }
    }
    case "title-bar": {
      return {
        kind: p.kind,
        design: p.design,
        frame: titleBarAt(p.drawing, t),
      }
    }
    default: {
      return assertNever(p)
    }
  }
}

/** How long the burn-in has something to show, in ms; null for as long as it lasts. */
export function runtimeMs(p: Prepared): number | null {
  return p.kind === "captions" ? runtimeOf(p.captions) : null
}

/** The boxes a frame covers, for placement checks. */
export function boxesOf(f: BurnInFrame): ReadonlyArray<Box> {
  switch (f.kind) {
    case "captions": {
      if (f.frame.caption === null) return []
      const { box, chip } = f.frame.layout
      return chip === undefined ? [box] : [box, chip.box]
    }
    case "headline":
    case "card":
    case "preview-mark":
    case "title-bar":
    case "disclosure":
    case "reaction": {
      return textBoxes(f.frame)
    }
    case "authorship": {
      return authorshipBoxes(f.frame)
    }
    case "game-card": {
      return gameCardBoxes(f.frame)
    }
    case "status-badge": {
      return f.frame.marks.flatMap(badgeBoxes)
    }
    case "terminal": {
      return terminalBoxes(f.frame)
    }
    case "cheat-sheet": {
      return cheatSheetBoxes(f.frame)
    }
    case "legend": {
      return legendBoxes(f.frame)
    }
    case "rule": {
      return ruleBoxes(f.frame)
    }
    case "flow": {
      return flowBoxes(f.frame)
    }
    case "bars": {
      return barsBoxes(f.frame)
    }
    case "stat-pair": {
      return statPairBoxes(f.frame)
    }
    case "scatter": {
      return scatterBoxes(f.frame)
    }
    case "quiz": {
      return quizBoxes(f.frame)
    }
    case "host": {
      // None in the cards layout: the host claims no region and covers what
      // it covers (C1485). On a sideline or by the captions it claims where
      // it stands.
      return f.staged === true ? hostBox(f.frame) : []
    }
    default: {
      return assertNever(f)
    }
  }
}
