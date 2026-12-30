/**
 * The status page (#2165): every process this phone runs, how it last went,
 * and which need their person, in one place. Each row carries its own
 * surface's mark and words (`laneView`, `morningOf`, `kindJourney`,
 * topik's `useRoutineStatus`, `lastLook`), never a
 * copy. This module orders them: a row that needs its person is lifted
 * into one group at the top, by a fixed rule on its mark (`needOf`), and
 * the rest stay in their context's group. Pure; its words are `./words`.
 */
import { assertNever } from "@some-ui/core-utils"
import type { RoutineShape, RoutineView, VoiceShape } from "@some-ui/topik"

import type { LastRead } from "@/lib/home-link/routine-model"
import type { ShareKind } from "@/lib/jobs/model"
import type { Morning } from "@/lib/jobs/morning"
import {
  morningSaid,
  morningSign,
  morningStop,
  morningTheme,
} from "@/lib/jobs/morning"
import { FILE_NAMES } from "@/lib/jobs/words"
import type { Journey, JourneyTheme, Sign, Stop } from "@/lib/journey"
import { journeySaid, signOf, stopOf, themeOf } from "@/lib/journey"
import type { Board as RenderBoard } from "@/lib/renders/model"
import type { RenderShape } from "@/lib/renders/words"
import {
  liveLine,
  RENDERS_WORDS,
  renderShape,
  SHAPE_WORDS,
} from "@/lib/renders/words"
import type { How, Where } from "@/lib/sharing-marks"

import { BOARD_WORDS } from "./words"

/** What a row asks of its person, most first. */
export type Need = "you" | "watch" | "moving" | "fine" | "off"

const NEED_ORDER: ReadonlyArray<Need> = [
  "you",
  "watch",
  "moving",
  "fine",
  "off",
]

const GROUP_ORDER = ["home", "studio", "jobs", "korean"] as const

export type GroupId = (typeof GROUP_ORDER)[number]

/** Korean's look at the routine's files on home: its last look, or none yet. */
export type Look = "not-yet" | LastRead["kind"]

/** A row's mark, in its own surface's language. */
export type RowMark =
  | { readonly kind: "lane"; readonly where: Where; readonly how: How | null }
  | {
      readonly kind: "journey"
      readonly at: Stop
      readonly sign: Sign
      readonly theme: JourneyTheme
    }
  | { readonly kind: "look"; readonly look: Look }
  | {
      readonly kind: "routine"
      readonly shape: RoutineShape
      readonly voice: ReadonlyArray<VoiceShape>
    }
  | { readonly kind: "render"; readonly shape: RenderShape }

/** The page that owns a row's process, where its row leads. */
export type BoardPage =
  | "practice"
  | "aph"
  | "jobs"
  | "home-settings"
  | "renders"

export type BoardRow = {
  /** Unique on the board. */
  readonly id: string
  readonly group: GroupId
  readonly name: string
  /** Beside the mark: its surface's word. */
  readonly word: string
  /** Its surface's sentence for how it stands. */
  readonly line: string
  /** More of its surface's sentences, each its own line. */
  readonly more: ReadonlyArray<string>
  readonly mark: RowMark
  readonly page: BoardPage
}

const LANE_NEEDS: Readonly<Record<How, Need>> = {
  current: "fine",
  updating: "moving",
  "not-yet": "watch",
  "too-old": "you",
  waiting: "moving",
  "its-turn": "moving",
  sending: "moving",
  "no-answer": "watch",
  // A name or certificate the phone can't get past (NA1): the person's to
  // look at, since waiting doesn't mend it.
  blocked: "you",
  busy: "watch",
  forgotten: "you",
  unpaired: "you",
  full: "you",
  refused: "you",
  fault: "you",
  failed: "you",
}

const THEME_NEEDS: Readonly<Record<JourneyTheme, Need>> = {
  stopped: "you",
  waiting: "you",
  moving: "moving",
  read: "fine",
}

const LOOK_NEEDS: Readonly<Record<Look, Need>> = {
  read: "fine",
  busy: "watch",
  unreachable: "watch",
  forgotten: "you",
  failed: "you",
  "not-yet": "moving",
}

const ROUTINE_NEEDS: Readonly<Record<RoutineShape, Need>> = {
  fresh: "you",
  partly: "watch",
  stopped: "watch",
  quiet: "watch",
  away: "moving",
  unheard: "moving",
  opened: "fine",
  rested: "fine",
}

const VOICE_NEEDS: Readonly<Record<VoiceShape, Need>> = {
  waiting: "moving",
  missed: "watch",
  unread: "watch",
  garbled: "watch",
}

const RENDER_NEEDS: Readonly<Record<RenderShape, Need>> = {
  making: "moving",
  paused: "moving",
  waiting: "moving",
  failed: "watch",
  quiet: "fine",
}

/** The more pressing of two needs. */
const most = (a: Need, b: Need): Need =>
  NEED_ORDER.indexOf(a) <= NEED_ORDER.indexOf(b) ? a : b

/** What `mark` asks of its person: the one rule the board orders by. */
export function needOf(mark: RowMark): Need {
  switch (mark.kind) {
    case "lane": {
      if (mark.how !== null) return LANE_NEEDS[mark.how]
      // Kept, with its last send shown elsewhere: it says once seen.
      return mark.where === "checking" || mark.where === "kept"
        ? "moving"
        : "off"
    }
    case "journey": {
      return THEME_NEEDS[mark.theme]
    }
    case "look": {
      return LOOK_NEEDS[mark.look]
    }
    case "render": {
      return RENDER_NEEDS[mark.shape]
    }
    case "routine": {
      return mark.voice.reduce<Need>(
        (need, voice) => most(need, VOICE_NEEDS[voice]),
        ROUTINE_NEEDS[mark.shape]
      )
    }
    default: {
      return assertNever(mark)
    }
  }
}

/** The look a `LastRead` says: not yet, or how home answered. */
export function lookOf(last: LastRead | null): Look {
  return last === null ? "not-yet" : last.kind
}

/** This morning's jobs run (RUN1), as Today's card says it. */
export function morningRow(m: Morning, now: Date): BoardRow {
  const said = morningSaid(m, now)
  return {
    id: "morning",
    group: "jobs",
    name: BOARD_WORDS.morning,
    word: said.title,
    line: said.line,
    more: [],
    mark: {
      kind: "journey",
      at: morningStop(m.id),
      sign: morningSign(m.id),
      theme: morningTheme(m.id),
    },
    page: "jobs",
  }
}

/** Where a kind of Jobs file is now (J0), as its card in Jobs wears it. */
export function journeyRow(kind: ShareKind, j: Journey, now: Date): BoardRow {
  const said = journeySaid(j, "them", now)
  return {
    id: kind,
    group: "jobs",
    name: FILE_NAMES[kind],
    word: said.title,
    line: said.line,
    more: [],
    mark: {
      kind: "journey",
      at: stopOf(j.id),
      sign: signOf(j.id),
      theme: themeOf(j.id),
    },
    page: "jobs",
  }
}

/** The reflections routine, as Korean's start screen says it. */
export function routineRow(view: RoutineView): BoardRow {
  return {
    id: "routine",
    group: "korean",
    name: BOARD_WORDS.routine,
    word: view.word,
    line: view.line,
    more: view.voice.map((voice) => voice.line),
    mark: {
      kind: "routine",
      shape: view.shape,
      voice: view.voice.map((voice) => voice.shape),
    },
    page: "practice",
  }
}

/**
 * What home is making for the feeds (SFEED13, #2761), as Studio's line says
 * it; it opens Studio › Renders. `stale` when the latest read failed, so
 * the board is what home said last, and the row says so as the page does:
 * `busy` when this phone stayed busy with home (#3155), else `away`.
 */
export function renderRow(
  board: RenderBoard,
  stale: "away" | "busy" | null = null
): BoardRow {
  const shape = renderShape(board)
  return {
    id: "renders",
    group: "studio",
    name: SHAPE_WORDS.name,
    word: SHAPE_WORDS.words[shape],
    line: liveLine(board),
    more:
      stale === null
        ? []
        : [stale === "busy" ? RENDERS_WORDS.busyStale : RENDERS_WORDS.stale],
    mark: { kind: "render", shape },
    page: "renders",
  }
}

export type Board = {
  /** Rows that need their person, most pressing first. */
  readonly needsYou: ReadonlyArray<BoardRow>
  /** The rest, by context, in `GROUP_ORDER`; a group with none is left out. */
  readonly groups: ReadonlyArray<{
    readonly id: GroupId
    readonly rows: ReadonlyArray<BoardRow>
  }>
}

/** `rows` on the board: the ones that need you lifted, the rest by context. */
export function boardOf(rows: ReadonlyArray<BoardRow>): Board {
  const needsYou = rows.filter((row) => needOf(row.mark) === "you")
  const rest = rows.filter((row) => needOf(row.mark) !== "you")
  return {
    needsYou,
    groups: GROUP_ORDER.flatMap((id) => {
      const inGroup = rest
        .filter((row) => row.group === id)
        .sort(
          (a, b) =>
            NEED_ORDER.indexOf(needOf(a.mark)) -
            NEED_ORDER.indexOf(needOf(b.mark))
        )
      return inGroup.length === 0 ? [] : [{ id, rows: inGroup }]
    }),
  }
}

/** Every row of `board`, in the order the page shows them: its glance. */
export function glanceOf(board: Board): ReadonlyArray<BoardRow> {
  return [...board.needsYou, ...board.groups.flatMap((group) => group.rows)]
}
