/**
 * The splice (PDG2 d1, #3599): a green-lit conversation (`./conversation`)
 * as one cut list per cut, the step between the owner's green light and the
 * render. It is the cards-essay family's way from a conversation to a
 * video, for every conversation essay, never one show's (C1741).
 *
 * A cut is one of the frames burn-ins draws (`PORTRAIT`, `LANDSCAPE` in
 * `@some-ui/burn-ins`' `geometry.ts`), by the same names: `portrait`, the
 * 9:16 short, every scene in the `cards` layout; `landscape`, the 16:9
 * video, every talking scene on the sideline (`sideline-talk`). A scene that
 * shows a data card is drawn in `cards` in both, since no sideline region
 * takes one yet (C1740).
 *
 * Each turn of the green-lit version is one scene, in order, playing what
 * home heard of it (`HeardTurnTake`: the turn's audio and its words, timed)
 * over the series' ground. The splice fills what nothing filled before it:
 *
 * - `saidBy`, the speaker's cast name on the caption's chip
 *   (`CHARACTER_NAMES`), and `speaker`, Kokoro for a line the agent wrote,
 *   absent for the owner's take, which the chip's tone and the authorship
 *   mark read;
 * - each word's feelings (`TimedWord.notes`), from the agent's notes on the
 *   green-lit version (`WordNote`), placed on the word home heard by its
 *   text in order (`placeNotes`), since home's word list and the record's
 *   need not split a line alike;
 * - the layout, by the cut and the scene.
 *
 * It is pure: home's recorder hands it the heard turns and writes what it
 * returns (d2).
 */

import { CHARACTER_NAMES } from "@some-ui/styles/brand/cast"

import { greenLitVersion, lineNotes, turnWords } from "./conversation"
import type {
  ConversationState,
  PodcastVersion,
  WordNote,
} from "./conversation"
import { CUT_LIST_SCHEMA, parseCutList } from "./cut-list"
import type { BurnIn, CutList, Parsed, Shot, TimedWord } from "./cut-list"
import type { Series } from "./series"
import { CARD_KINDS } from "./stamp"

/**
 * The cuts a conversation is rendered in, each by the name of the frame it
 * is drawn in (burn-ins' `PORTRAIT` and `LANDSCAPE`). A closed union: home's
 * feed names each file of an episode by one (d2).
 */
export const CUTS = ["portrait", "landscape"] as const
export type Cut = (typeof CUTS)[number]

/** Each cut's frame, in pixels: burn-ins' `PORTRAIT` and `LANDSCAPE`. */
export const CUT_FRAMES = {
  portrait: { width: 1080, height: 1920 },
  landscape: { width: 1920, height: 1080 },
} as const satisfies Readonly<
  Record<Cut, { readonly width: number; readonly height: number }>
>

/**
 * The layout a scene is drawn in, by its cut and whether it shows a data
 * card: the sideline only for a landscape scene that talks (C1740).
 */
export const CUT_LAYOUTS = {
  portrait: { talk: "cards", card: "cards" },
  landscape: { talk: "sideline-talk", card: "cards" },
} as const satisfies Readonly<
  Record<Cut, Readonly<Record<"talk" | "card", string>>>
>

/**
 * How a turn's scene is timed: its take starts `voiceInMs` after the scene
 * does, and the scene holds `tailMs` after it ends before the next turn.
 * Policy, moved with the story (C771).
 */
export const CONVERSATION_CUT_POLICY = {
  voiceInMs: 200,
  tailMs: 300,
} as const

/**
 * What home heard of one turn of the green-lit version: the audio its scene
 * plays (a file in the video's folder, trimmed to `inMs`..`outMs`), and its
 * words, timed in ms into that file (the speaker's `/timed` for a line, the
 * take's transcript as played for the owner's).
 */
export type HeardTurnTake = {
  readonly turn: string
  readonly file: string
  readonly inMs: number
  readonly outMs: number
  readonly words: ReadonlyArray<TimedWord>
}

/** A data card a turn's scene shows (C1740), one of `CARD_KINDS`. */
export type TurnCard = { readonly turn: string; readonly card: BurnIn }

export type ConversationCutInput = {
  /** The record's state; only a green-lit one is spliced. */
  readonly state: ConversationState
  readonly title: string
  /** The series version each cut pins: its frame must be the cut's. */
  readonly series: Readonly<Record<Cut, Series>>
  /** One per turn of the green-lit version. */
  readonly heard: ReadonlyArray<HeardTurnTake>
  readonly cards?: ReadonlyArray<TurnCard>
  readonly stamp?: CutList["stamp"]
}

export type ConversationCuts = {
  readonly cuts: Readonly<Record<Cut, CutList>>
  /** Each note that found no word home heard, by turn and word: drawn untinted. */
  readonly unplaced: ReadonlyArray<string>
}

/** A word as compared across the record and home: its letters and digits. */
const bare = (word: string): string =>
  word.toLocaleLowerCase("en").replace(/[^\p{L}\p{N}]/gu, "")

/**
 * Which heard word each word of the record is, by the longest run of words
 * the two share in order (their letters and digits alike), so a word home
 * heard differently costs only its own place, never the rest of the line.
 */
function aligned(
  said: ReadonlyArray<string>,
  heard: ReadonlyArray<TimedWord>
): ReadonlyMap<number, number> {
  const a = said.map(bare)
  const b = heard.map((w) => bare(w.text))
  // run[i][k]: the most words a[i..] and b[k..] share in order.
  const run = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0)
  )
  const at = (i: number, k: number): number => run[i]?.[k] ?? 0
  for (let i = a.length - 1; i >= 0; i--)
    for (let k = b.length - 1; k >= 0; k--) {
      const row = run[i]
      if (row === undefined) continue
      row[k] =
        a[i] !== "" && a[i] === b[k]
          ? at(i + 1, k + 1) + 1
          : Math.max(at(i + 1, k), at(i, k + 1))
    }
  const placed = new Map<number, number>()
  let i = 0
  let k = 0
  while (i < a.length && k < b.length) {
    if (a[i] !== "" && a[i] === b[k]) {
      placed.set(i, k)
      i++
      k++
    } else if (at(i + 1, k) >= at(i, k + 1)) i++
    else k++
  }
  return placed
}

/**
 * The heard words with the notes' feelings on them, each noted word of the
 * record on the heard word it aligns with (`aligned`). A note with feelings
 * whose word aligns with none is returned in `unplaced`, by its index. A
 * note's stress alone is not carried: a caption is tinted by feeling only.
 */
export function placeNotes(
  said: ReadonlyArray<string>,
  heard: ReadonlyArray<TimedWord>,
  notes: ReadonlyMap<number, WordNote>
): {
  readonly words: ReadonlyArray<TimedWord>
  readonly unplaced: ReadonlyArray<number>
} {
  const placed = aligned(said, heard)
  const tints = new Map<number, WordNote>()
  const unplaced: Array<number> = []
  for (const [i, note] of notes) {
    if (note.notes === undefined) continue
    const at = placed.get(i)
    if (at === undefined) unplaced.push(i)
    else tints.set(at, note)
  }
  const words = heard.map((w, k) => {
    const feelings = tints.get(k)?.notes
    return feelings === undefined ? w : { ...w, notes: feelings }
  })
  return { words, unplaced: unplaced.sort((a, b) => a - b) }
}

/** Why the input can't be spliced as given, before any scene is laid. */
function inputProblems(
  input: ConversationCutInput,
  version: PodcastVersion
): Array<string> {
  const turns = new Set(version.turns.map((t) => t.id))
  const heard = input.heard.map((h) => h.turn)
  const cards = (input.cards ?? []).map((c) => c.turn)
  const twice = (ids: ReadonlyArray<string>): ReadonlyArray<string> => [
    ...new Set(ids.filter((id, i) => ids.indexOf(id) !== i)),
  ]
  return [
    ...CUTS.flatMap((cut) => {
      const { frame } = input.series[cut]
      const want = CUT_FRAMES[cut]
      return frame.width === want.width && frame.height === want.height
        ? []
        : [
            `${cut}: its series ${input.series[cut].id} v${String(input.series[cut].version)} draws ${String(frame.width)}x${String(frame.height)}, and a ${cut} cut is ${String(want.width)}x${String(want.height)}`,
          ]
    }),
    ...version.turns
      .filter((t) => !heard.includes(t.id))
      .map((t) => `${t.id}: home heard nothing of this turn`),
    ...heard
      .filter((id) => !turns.has(id))
      .map((id) => `${id}: the green-lit version has no such turn`),
    ...twice(heard).map((id) => `${id}: it was heard twice`),
    ...input.heard
      .filter((h) => h.outMs <= h.inMs)
      .map((h) => `${h.turn}: its audio ends before it starts`),
    ...cards
      .filter((id) => !turns.has(id))
      .map((id) => `${id}: a card is shown on a turn the version doesn't have`),
    ...twice(cards).map((id) => `${id}: a turn shows one card`),
    ...(input.cards ?? [])
      .filter((c) => !CARD_KINDS.has(c.card.kind))
      .map((c) => `${c.turn}: ${c.card.kind} isn't a data card`),
  ]
}

/** The scenes of one cut: a turn each, in the version's order. */
function scenesOf(
  cut: Cut,
  version: PodcastVersion,
  input: ConversationCutInput,
  words: ReadonlyMap<string, ReadonlyArray<TimedWord>>
): Array<Shot> {
  const heardOf = new Map(input.heard.map((h) => [h.turn, h]))
  const cardOf = new Map((input.cards ?? []).map((c) => [c.turn, c.card]))
  const characterOf = new Map(version.speakers.map((s) => [s.id, s.character]))
  const { voiceInMs, tailMs } = CONVERSATION_CUT_POLICY
  return version.turns.flatMap((turn) => {
    const heard = heardOf.get(turn.id)
    // A version's every turn names one of its speakers (`speaker-unknown`).
    const character = characterOf.get(turn.speaker)
    if (heard === undefined || character === undefined) return []
    const card = cardOf.get(turn.id)
    const shot: Shot = {
      id: turn.id,
      picture: { kind: "card" },
      durationMs: voiceInMs + heard.outMs - heard.inMs + tailMs,
      take: {
        file: heard.file,
        inMs: heard.inMs,
        outMs: heard.outMs,
        words: [...(words.get(turn.id) ?? heard.words)],
      },
      ...(turn.voice === "kokoro" ? { speaker: "kokoro" } : {}),
      saidBy: CHARACTER_NAMES[character],
      voice: turn.voice === "kokoro" ? "read" : "ad-lib",
      voiceInMs,
      overrides: {},
      burnIns: card === undefined ? [] : [card],
      layout: CUT_LAYOUTS[cut][card === undefined ? "talk" : "card"],
      idea:
        turn.voice === "owner"
          ? { origin: "you", from: { kind: "take", id: turn.take } }
          : { origin: "agent" },
    }
    return [shot]
  })
}

/**
 * A green-lit conversation as one cut list per cut (`CUTS`), or every
 * reason it can't be: a conversation not green-lit, a series whose frame
 * isn't its cut's, a turn home heard nothing of, a card that isn't one or
 * names no turn, and what any cut list is refused for (`parseCutList`).
 */
export function conversationCutLists(
  input: ConversationCutInput
): Parsed<ConversationCuts> {
  const version = greenLitVersion(input.state)
  if (version === null)
    return {
      ok: false,
      problems: [
        "the conversation isn't green-lit: only a green-lit one is cut",
      ],
    }
  const problems = inputProblems(input, version)
  if (problems.length > 0) return { ok: false, problems }
  const unplaced: Array<string> = []
  const words = new Map<string, ReadonlyArray<TimedWord>>()
  for (const turn of version.turns) {
    const heard = input.heard.find((h) => h.turn === turn.id)
    if (heard === undefined) continue
    // The green-lit version is the newest: a green light names no other.
    const placed = placeNotes(
      turnWords(turn) ?? [],
      heard.words,
      lineNotes(input.state, turn.id)
    )
    words.set(turn.id, placed.words)
    unplaced.push(
      ...placed.unplaced.map(
        (at) =>
          `${turn.id}: word ${String(at)}'s feelings found no word home heard`
      )
    )
  }
  const laid = (cut: Cut): Parsed<CutList> => {
    const series = input.series[cut]
    const parsed = parseCutList({
      schema: CUT_LIST_SCHEMA,
      title: input.title,
      series: { id: series.id, version: series.version },
      look: series.defaultLook,
      voice: "mixed",
      shots: scenesOf(cut, version, input, words),
      burnIns: [{ kind: "captions", params: {} }],
      ...(input.stamp === undefined ? {} : { stamp: input.stamp }),
    })
    return parsed.ok
      ? parsed
      : { ok: false, problems: parsed.problems.map((p) => `${cut}: ${p}`) }
  }
  const portrait = laid("portrait")
  const landscape = laid("landscape")
  if (!portrait.ok || !landscape.ok)
    return {
      ok: false,
      problems: [portrait, landscape].flatMap((c) => (c.ok ? [] : c.problems)),
    }
  return {
    ok: true,
    value: {
      cuts: { portrait: portrait.value, landscape: landscape.value },
      unplaced,
    },
  }
}
