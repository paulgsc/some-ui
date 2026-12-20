/**
 * A Rust Rounds essay's scenes (`essay.ts`): the `EssayScene` union and
 * `essayScenes`, which lays them out in the order said, with everything made
 * from them: the locked intro (`essayIntro`), the chart's cells as drawn
 * (`cellsOf`), the cut list the renderer draws (`essayCutList`), the card
 * regions a question scene zooms to, the chapter marks, the storyboard, and
 * the take each scene plays and the files home hands the recorder.
 */

import { sayDay } from "./call"
import type { LockedIntro } from "./call"
import type { ChapterMark } from "./chapters"
import { chapterSlides } from "./chapters"
import type { CutList, Parsed } from "./cut-list"
import {
  ESSAY_DECAY_VERSION,
  ESSAY_SHAPE,
  essayFormat,
  sampleEssay,
  SOLO_SOURCE,
} from "./essay"
import type {
  Essay,
  EssayCell,
  EssayPointAnswer,
  EssayTicket,
  Repeated,
  Section,
} from "./essay"
import { answeredOf, byPointsOnly } from "./essay-reads"
import { essayVoices, lanedVoicesRow, lanedVoicesSaid } from "./essay-voices"
import type { Speaker, Voicing } from "./essay-voices"
import { markThemeOf, repeatedId } from "./format"
import { CONVERSATION_MOST } from "./opening"
import type { RegionRef, Screens } from "./screen"
import { regionRef } from "./screen"
import { hasCaptions, stillFile, stillsCutList } from "./stills"
import type { StillTake } from "./stills"
import { boardSceneOf, storyboardOf } from "./storyboard"
import type { Storyboard } from "./storyboard"
import { takeFilesOf } from "./take-files"
import type { TakeFiles } from "./take-files"
import { isUnheard, silenceSaid } from "./verdict"
import { zoomPicture } from "./zoom"

/**
 * The take that answers the opening's question `n` (from 1), by its id in
 * the folder home hands the recorder: `opening.<n>.<ext>`, the newest kept
 * take of that answer (C736), whatever week it was said in. A ticket's key
 * is capitals, so it never names a ticket's take.
 */
export const openingTakeId = (n: number): string => `opening.${n}`

/**
 * A point's take's id in the folder home hands the recorder, less its
 * extension: `QM-311.2` for point 2 (from 1), as home names it
 * (paulgsc/server `essay::point_key`, RR24).
 */
export const pointTakeId = (ticket: string, point: number): string =>
  `${ticket}.${point}`

/** The scenes a shape adds: the locked intro, the brand intro and outro, and a chapter slide. */
type Framing = "intro" | "brand-in" | "chapter" | "brand-out"

/** One scene of an essay: its section, its id in the video, who says it and what. */
export type EssayScene =
  | {
      readonly section: Exclude<Section | Framing, "chapter">
      /** Its section's id, or `<section>-<n>` for a repeated one's nth. */
      readonly id: string
      /** The ticket it belongs to, by its key. */
      readonly ticket?: string
      /** The deep dive it is, by its place in the ticket's, from 0. */
      readonly dive?: number
      /**
       * For an answer scene of a point answered by a take of its own (RR24),
       * or a fork scene (RR29), the point, by its place in the ticket's,
       * from 0.
       */
      readonly point?: number
      /** For an opening's question or answer, the question's place in the opening, from 1. */
      readonly exchange?: number
      readonly speaker: Speaker
      /** What is said over it; empty for a brand slide. */
      readonly said: string
    }
  | {
      readonly section: "chapter"
      readonly id: string
      /** The scene the chapter slide opens. */
      readonly of: Section
      /** The ticket it opens, by its key, for a chapter before a question. */
      readonly ticket?: string
      /** The chapter's title, shown and said. */
      readonly title: string
      readonly speaker: Speaker
      readonly said: string
    }

/** Each section's title on a chapter slide that isn't a ticket's. */
export const ESSAY_CHAPTERS: Readonly<Record<"weeks" | "next", string>> = {
  weeks: "Over the weeks",
  next: "Next week",
}

/**
 * The locked intro (SFEED2), as the call's is: who wrote the essay, what
 * drew it, whose voices are in it and what judges it, each a row on the
 * frame and all of it said. Filled by code from the essay alone, never by
 * the routine that writes it.
 */
export function essayIntro(
  essay: Essay,
  voicing: Voicing = "owner"
): LockedIntro {
  const answered = answeredOf(essay)
  const of = `${answered} of ${essay.tickets.length} tickets`
  const sample = voicing === "sample"
  // A version in the voice lanes says the tutor's voice changes (C840); one
  // before them says what it always said, so its intro's take is unchanged.
  const lanes = essayFormat(essay.template.version).shape?.voices !== undefined
  return {
    rows: [
      {
        label: "Written by",
        says: sample
          ? "Claude, as the template's sample: the week and its answers are made up"
          : "Claude, from the week's exercise and the owner's takes",
      },
      {
        label: "Drawn by",
        says: `Code: the Rust Rounds essay's template, version ${essay.template.version}, in paulgsc/some-ui`,
      },
      {
        label: "Voices",
        says: lanes
          ? lanedVoicesRow(sample, essay.opening !== undefined)
          : essayVoices(sample, essay.opening !== undefined),
      },
      { label: "Judged by", says: SOLO_SOURCE },
      { label: "Checked against", says: essay.references.join(" · ") },
      { label: "Answered", says: of },
    ],
    said: [
      `This is the Rust Rounds essay for ${essay.week.id}, ${sayDay(essay.week.from)} to ${sayDay(essay.week.to)}.`,
      "Claude wrote the tutor's words, and code drew every frame.",
      lanes
        ? lanedVoicesSaid(sample, essay.opening !== undefined)
        : sample
          ? essay.opening === undefined
            ? "This is a sample: both voices are synthetic, and the second reads made-up answers."
            : "This is a sample: every voice is synthetic, the one asking the opening's questions too, and one reads made-up answers."
          : essay.opening === undefined
            ? "The tutor's voice is synthetic; the other voice is the owner's own."
            : "The tutor's voice and the one asking the opening's questions are synthetic; the answers are the owner's own.",
      sample ? `Its answers cover ${of}.` : `The owner answered ${of}.`,
    ].join(" "),
  }
}

/** An answer scene's words and voice: a take's transcript in the owner's, a silence's in the tutor's. */
const answerSaid = (
  answer: EssayTicket["answer"] | EssayPointAnswer
): { readonly speaker: Speaker; readonly said: string } =>
  answer.kind === "take"
    ? { speaker: "you", said: answer.transcript }
    : { speaker: "tutor", said: silenceSaid(answer) }

/**
 * The essay's scenes in the order said. In each ticket: its chapter slide,
 * the question, the answer (the whole ticket's, unless it was answered only
 * point by point, then each point's answered by a take of its own, in
 * order), a best fit, the two beside each other (none for a ticket left
 * unanswered, from version 8), then its deep dives. Answer
 * scenes are numbered across the essay, as deep dives are. The locked intro and the brand intro open it, a chapter slide
 * opens each ticket and the close's sections, and the brand outro ends it.
 */
export function essayScenes(
  essay: Essay,
  voicing: Voicing = "owner"
): ReadonlyArray<EssayScene> {
  const shape = essayFormat(essay.template.version).shape ?? ESSAY_SHAPE
  const scenes: Array<EssayScene> = [
    {
      section: "intro",
      id: "intro",
      speaker: "tutor",
      said: essayIntro(essay, voicing).said,
    },
  ]
  if (shape.brand.intro)
    scenes.push({
      section: "brand-in",
      id: "brand-in",
      speaker: "tutor",
      said: "",
    })
  for (const { n, ask, transcript } of essay.opening?.exchanges ?? [])
    scenes.push(
      {
        section: "ask",
        id: repeatedId("ask", n),
        exchange: n,
        speaker: "asker",
        said: ask,
      },
      {
        section: "opening",
        id: repeatedId("opening", n),
        exchange: n,
        speaker: "you",
        said: transcript,
      }
    )
  scenes.push({
    section: "open",
    id: "open",
    speaker: "tutor",
    said: essay.open.said,
  })
  let dives = 0
  let answers = 0
  let forks = 0
  for (const [i, ticket] of essay.tickets.entries()) {
    const n = i + 1
    const id = (section: Repeated): string => repeatedId(section, n)
    const title = `${ticket.id}: ${ticket.title}`
    if (shape.chapters.includes("question"))
      scenes.push({
        section: "chapter",
        id: repeatedId("chapter-question", n),
        of: "question",
        ticket: ticket.id,
        title,
        speaker: "tutor",
        said: `${title}.`,
      })
    const of = { ticket: ticket.id }
    scenes.push({
      section: "question",
      id: id("question"),
      ...of,
      speaker: "tutor",
      said: ticket.question.said,
    })
    if (!byPointsOnly(ticket)) {
      answers += 1
      scenes.push({
        section: "answer",
        id: repeatedId("answer", answers),
        ...of,
        ...answerSaid(ticket.answer),
      })
    }
    for (const [point, { answer }] of ticket.points.entries()) {
      if (answer === undefined) continue
      answers += 1
      scenes.push({
        section: "answer",
        id: repeatedId("answer", answers),
        ...of,
        point,
        ...answerSaid(answer),
      })
    }
    scenes.push({
      section: "best",
      id: id("best"),
      ...of,
      speaker: "tutor",
      said: ticket.best.said,
    })
    // From version 8 a ticket left unanswered has no comparison.
    if (ticket.beside !== undefined)
      scenes.push({
        section: "beside",
        id: id("beside"),
        ...of,
        speaker: "tutor",
        said: ticket.beside.said,
      })
    for (const [point, { fork }] of ticket.points.entries()) {
      if (fork === undefined) continue
      forks += 1
      scenes.push({
        section: "fork",
        id: repeatedId("fork", forks),
        ...of,
        point,
        speaker: "tutor",
        said: fork.said,
      })
    }
    for (const [k, dive] of ticket.dives.entries()) {
      dives += 1
      scenes.push({
        section: "dive",
        id: repeatedId("dive", dives),
        ...of,
        dive: k,
        speaker: "tutor",
        said: dive.said,
      })
    }
  }
  for (const section of ["weeks", "next"] as const) {
    if (shape.chapters.includes(section))
      scenes.push({
        section: "chapter",
        id: `chapter-${section}`,
        of: section,
        title: ESSAY_CHAPTERS[section],
        speaker: "tutor",
        said: `${ESSAY_CHAPTERS[section]}.`,
      })
    scenes.push({
      section,
      id: section,
      speaker: "tutor",
      said: essay[section].said,
    })
  }
  if (shape.brand.outro)
    scenes.push({
      section: "brand-out",
      id: "brand-out",
      speaker: "tutor",
      said: "",
    })
  return scenes
}

/** SOLO's relational level: an answer here or above shows the concept known. */
export const SOLO_KNOWN = 4

/**
 * What the chart marks in a cell. A level is shown; below relational it is
 * met, not yet known (`known` false). `decayed` names the earlier week the
 * answer came back lower than, or is null. `unmet` before the concept's first
 * level is "not met yet", and after it "not checked that week" (`since`).
 */
export type CellView =
  | {
      readonly kind: "level"
      readonly level: number
      readonly known: boolean
      readonly decayed: string | null
    }
  | { readonly kind: "unmet"; readonly since: boolean }
  | { readonly kind: "silent" }
  | { readonly kind: "faded" }

/**
 * A concept's row as the chart draws it, over `weeks`, its weeks, in an
 * essay of template `version`. From version 2 decay is the record's, named in
 * the cell; a version 1 essay has none, so a plain level below one shown in
 * an earlier column is drawn as decay.
 */
export function cellsOf(
  cells: ReadonlyArray<EssayCell>,
  weeks: ReadonlyArray<string>,
  version: number
): Array<CellView> {
  const inWindow = version < ESSAY_DECAY_VERSION
  let best: { level: number; week: string } | null = null
  let met = false
  return cells.map((cell, i): CellView => {
    if (cell === "unmet") return { kind: "unmet", since: met }
    met = true
    if (cell === "silent" || cell === "faded") return { kind: cell }
    const week = weeks[i] ?? ""
    const level = typeof cell === "number" ? cell : cell.level
    const decayed =
      typeof cell === "object"
        ? cell.below
        : inWindow && best !== null && level < best.level
          ? best.week
          : null
    if (best === null || decayed !== null || level > best.level)
      best = { level, week }
    return { kind: "level", level, known: level >= SOLO_KNOWN, decayed }
  })
}

/**
 * The essay as a cut list the renderer draws (`stillsCutList`, which holds
 * CV1): one still per scene (`<file>.png`, the stage recorded), and its take
 * (`<file>.wav`) where one was said, `takes[i]`: the speaker's for the
 * tutor, the owner's own for an answer (`owner`), played whole. Captions are
 * drawn as the essay's shape says, and the music bed plays under the voice
 * once the series names one (`bed`).
 */
export function essayCutList(
  essay: Essay,
  takes: ReadonlyArray<StillTake | null>,
  {
    bed = false,
    voicing = "owner",
    screens,
    foot = 0,
  }: {
    readonly bed?: boolean
    readonly voicing?: Voicing
    /**
     * The phone's own cards of the week (RR31), in the video's `screens/`:
     * with them, each question scene shows its ticket's card, zoomed to
     * what is said (`essayZoomRefs`).
     */
    readonly screens?: Screens
    /** The share of the frame's height the stage keeps for captions, which a zoomed card stays above. */
    readonly foot?: number
  } = {}
): CutList {
  const format = essayFormat(essay.template.version)
  const theme = markThemeOf(format.shape)
  return stillsCutList(
    {
      title: `The Rust Rounds essay, ${essay.week.id}`,
      series: format.series,
      look: "calm",
      captions: hasCaptions(format),
      bed,
      ...(format.shape ? { shape: format.shape } : {}),
    },
    essayScenes(essay, voicing).map((scene, i) => {
      const refs = essayZoomRefs(essay, scene)
      const picture =
        screens === undefined || refs.length === 0
          ? null
          : zoomPicture(screens, refs, {
              foot,
              ...(theme === undefined ? {} : { theme }),
            })
      return {
        id: scene.id,
        file: stillFile(i, scene.id),
        said: scene.said,
        ...(picture === null ? {} : { picture }),
      }
    }),
    takes
  )
}

/** The most of rustc's diagnostics a question scene zooms to, in rustc's order. */
const ZOOM_DIAGNOSTICS = 2

/**
 * The regions of the phone's card a scene zooms to, in order (C797): for a
 * question scene, its ticket's question, each speak-to point, the program
 * and rustc's first diagnostics; for any other, none: a deep dive's own
 * code is a snippet the phone never draws (#3288).
 */
export function essayZoomRefs(
  essay: Essay,
  scene: EssayScene
): Array<RegionRef> {
  if (scene.section !== "question" || scene.ticket === undefined) return []
  const ticket = essay.tickets.find((each) => each.id === scene.ticket)
  if (ticket === undefined) return []
  const numbered = (
    kind: "point" | "diagnostic",
    most: number
  ): Array<RegionRef> =>
    Array.from({ length: most }, (_, j) => regionRef(ticket.id, kind, j + 1))
  return [
    regionRef(ticket.id, "question"),
    ...numbered("point", ticket.points.length),
    regionRef(ticket.id, "program"),
    ...numbered("diagnostic", ZOOM_DIAGNOSTICS),
  ]
}

/**
 * Where the essay's chapters start (SFEED4): each chapter slide, a ticket's
 * titled by its key and title, so a rewatch can go straight to a ticket.
 */
export const essayChapterMarks = (essay: Essay): Array<ChapterMark> =>
  chapterSlides(
    essayScenes(essay).filter((scene) => scene.section === "chapter")
  )

/**
 * The essay's storyboard (SFEED3): every frame of the template's sample
 * essay, as `essayScenes` lays it out, with the fill's words left for the
 * fill.
 */
export function essayStoryboard(): Storyboard {
  const essay = sampleEssay()
  if (!essay.ok) throw new Error(essay.problems.join("; "))
  return storyboardOf(
    essayFormat(essay.value.template.version),
    `the sample essay, ${essay.value.week.id}`,
    essayScenes(essay.value, "sample").map(boardSceneOf)
  )
}

/**
 * The take an essay's scene plays, by its id in the folder home hands the
 * recorder: an opening answer's (`opening.2`, `openingTakeId`), a ticket's
 * (`QM-311`) or, for a point answered by a take of its own, the point's
 * (`QM-311.2`, `pointTakeId`); null for a scene the owner doesn't say.
 */
export const essayTakeOf = (scene: EssayScene): string | null =>
  scene.section === "opening" && scene.exchange !== undefined
    ? openingTakeId(scene.exchange)
    : scene.section === "answer" &&
        scene.speaker === "you" &&
        scene.ticket !== undefined
      ? scene.point === undefined
        ? scene.ticket
        : pointTakeId(scene.ticket, scene.point + 1)
      : null

/**
 * Each answer of the essay by its take's id (`essayTakeOf`): every
 * ticket's, then every point's answered by a take of its own.
 */
const answersById = (
  essay: Essay
): Array<{
  readonly id: string
  readonly answer: EssayTicket["answer"] | EssayPointAnswer
}> =>
  essay.tickets.flatMap((ticket) => [
    { id: ticket.id, answer: ticket.answer },
    ...ticket.points.flatMap((point, j) =>
      point.answer === undefined
        ? []
        : [{ id: pointTakeId(ticket.id, j + 1), answer: point.answer }]
    ),
  ])

/**
 * Which of `names`, the files in the folder home hands the recorder, is each
 * answered take (RR16): exactly one audio file `<TICKET>.<ext>` for each
 * ticket the owner answered whole, and `<TICKET>.<n>.<ext>` for each point
 * n (from 1) answered by a take of its own (RR24), each with its word times
 * `<id>.words.json` where home kept them (`takeFilesOf`, which says what it
 * refuses).
 */
export function essayTakeFiles(
  essay: Essay,
  names: ReadonlyArray<string>
): Parsed<Readonly<Record<string, TakeFiles>>> {
  const answers = answersById(essay)
  const ids = (
    keep: (answer: (typeof answers)[number]["answer"]) => boolean
  ): Array<string> =>
    answers.filter(({ answer }) => keep(answer)).map(({ id }) => id)
  // An opening answer's take plays when the essay holds it; one home hands
  // over that the essay leaves out (heard as nothing, or unheard) is set
  // aside.
  const plays = new Set(essay.opening?.exchanges.map((e) => e.n) ?? [])
  const opening = Array.from({ length: CONVERSATION_MOST }, (_, i) => i + 1)
  return takeFilesOf(
    {
      answered: [
        ...opening.filter((n) => plays.has(n)).map(openingTakeId),
        ...ids((answer) => answer.kind === "take"),
      ],
      silent: ids((answer) => answer.kind === "silence"),
      unheard: [
        ...opening.filter((n) => !plays.has(n)).map(openingTakeId),
        ...ids(isUnheard),
      ],
      noun: "ticket or point",
    },
    names
  )
}
