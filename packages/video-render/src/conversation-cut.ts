/**
 * The splice (PDG2 d1, #3599): a green-lit conversation (`./conversation`)
 * as one cut list per cut, the step between the owner's green light and the
 * render. It is the cards-essay family's way from a conversation to a
 * video, for every conversation essay, never one show's (C1741).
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
 *   green-lit version (`WordNote`), placed on the word home heard
 *   (`placeNotes`), since home's word list and the record's need not split
 *   a line alike;
 * - the layout, by the cut and the scene (`CUT_LAYOUTS`);
 * - the picture a scene shows instead of a card, held over the turns after
 *   it (`./turn-pictures`, #3827).
 *
 * It is pure: home's recorder hands it the heard turns and writes what it
 * returns (d2).
 */

import { lcsAlignment } from "@some-ui/core-utils"
import { CHARACTER_NAMES } from "@some-ui/styles/brand/cast"

import type { SeriesId } from "./bookends"
import { greenLitVersion, lineNotes, turnWords } from "./conversation"
import type {
  ConversationState,
  PodcastVersion,
  WordNote,
} from "./conversation"
import type { Rests } from "./conversation-podcast"
import { CUT_LIST_SCHEMA, once, parseCutList } from "./cut-list"
import type { BurnIn, CutList, Parsed, Shot, TimedWord } from "./cut-list"
import { CUTS, type Cut } from "./cuts"
import { tokenized } from "./heard"
import type { Series } from "./series"
import { CARD_KINDS } from "./stamp"
import { scenePictures, type TurnPicture, type WalkRoom } from "./turn-pictures"

/** A feeling a word carries (`EmotionNoteSchema`). */
type EmotionName = NonNullable<TimedWord["notes"]>[number]["emotion"]

/**
 * The series version each cut pins (`sample/series/`): a version is never
 * edited once a video pins it, so a newer look is a newer version here.
 */
export const CONVERSATION_SERIES = {
  portrait: { id: "conversation-short", version: 1 },
  landscape: { id: "conversation-wide", version: 2 },
} as const satisfies Readonly<
  Record<Cut, { readonly id: SeriesId; readonly version: number }>
>

/** Each cut's frame, in pixels: burn-ins' `PORTRAIT` and `LANDSCAPE`. */
export const CUT_FRAMES = {
  portrait: { width: 1080, height: 1920 },
  landscape: { width: 1920, height: 1080 },
} as const satisfies Readonly<
  Record<Cut, { readonly width: number; readonly height: number }>
>

/**
 * The layout a scene is drawn in, by its cut and whether it shows a data
 * card or walks the app: the sideline only for a landscape scene that talks
 * (C1740), the phone beside its words only where the frame is wide (C2742).
 */
export const CUT_LAYOUTS = {
  portrait: { talk: "cards", card: "cards", walk: "cards" },
  landscape: {
    talk: "sideline-talk",
    card: "cards",
    walk: "beside",
  },
} as const satisfies Readonly<
  Record<Cut, Readonly<Record<"talk" | "card" | "walk", string>>>
>

/** The layout of a 16:9 card a character points at: the card whole, and a place for them by the captions under it (C2967). */
export const POINTED_LAYOUT = "cast-cards"

/** Where each cut draws a walk (`./turn-pictures`): the 9:16 keeps its foot, the lower third down, for captions. */
const WALK_ROOM = {
  portrait: { foot: 0.35 },
  landscape: "beside",
} as const satisfies Readonly<Record<Cut, WalkRoom["place"]>>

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

/** A card a turn's scene shows: a data card (C1740), one of `CARD_KINDS`, or the Build Journal's `card`, for a key phrase (C2966). */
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
  /** The pictures scenes start to show, each held until the next card or picture. */
  readonly pictures?: ReadonlyArray<TurnPicture>
  /** The longer silence a turn asks for before it, as its podcast keeps (C2744). */
  readonly rests?: Rests
  readonly stamp?: CutList["stamp"]
  /**
   * How a script's turns are staged (`./cast-reason`). Without it, every
   * turn is captioned and a data card is up for its own turn alone.
   */
  readonly staging?: {
    /** The turns the cast has the screen for: each ends the card or picture held before it. */
    readonly cleared: ReadonlySet<string>
    /** The turns whose words aren't drawn. */
    readonly uncaptioned: ReadonlySet<string>
  }
}

export type ConversationCuts = {
  readonly cuts: Readonly<Record<Cut, CutList>>
  /** Each note that found no word home heard, by turn and word: drawn untinted. */
  readonly unplaced: ReadonlyArray<string>
}

/**
 * Which heard word each word of the record is, by one longest alignment of
 * the two as words are compared (`tokenized`: `9%` and `nine percent`
 * alike), so a word home heard differently costs only its own place.
 */
export function alignedIndices(
  said: ReadonlyArray<string>,
  heard: ReadonlyArray<Pick<TimedWord, "text">>
): ReadonlyMap<number, number> {
  const placed = new Map<number, number>()
  const steps = lcsAlignment(
    tokenized(said),
    tokenized(heard.map((w) => w.text)),
    (a, b) => a.word === b.word
  )
  for (const step of steps)
    if (step.kind === "both")
      for (let i = step.a.first; i <= step.a.last; i++)
        if (!placed.has(i)) placed.set(i, step.b.first)
  return placed
}

/**
 * The heard words with the notes' feelings on them, each noted word of the
 * record on the heard word it aligns with (`alignedIndices`). A note with feelings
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
  const placed = alignedIndices(said, heard)
  // Several words of the record may be one heard word ("well known" heard
  // as "well-known"): it carries each feeling once, at its strongest.
  const tints = new Map<number, Map<EmotionName, number>>()
  const unplaced: Array<number> = []
  for (const [i, note] of notes) {
    if (note.notes === undefined) continue
    const at = placed.get(i)
    if (at === undefined) {
      unplaced.push(i)
      continue
    }
    const feelings = tints.get(at) ?? new Map<EmotionName, number>()
    for (const { emotion, weight } of note.notes)
      feelings.set(emotion, Math.max(weight, feelings.get(emotion) ?? 0))
    tints.set(at, feelings)
  }
  const words = heard.map((w, k) => {
    const feelings = tints.get(k)
    return feelings === undefined
      ? w
      : {
          ...w,
          notes: [...feelings].map(([emotion, weight]) => ({
            emotion,
            weight,
          })),
        }
  })
  return { words, unplaced: unplaced.sort((a, b) => a - b) }
}

/** The burn-in kind that says a key phrase; it carries no stamp, since it states no fact of a commit. */
const KEY_CARD = "card"

/** Why the input can't be spliced as given, before any scene is laid. */
function inputProblems(
  input: ConversationCutInput,
  version: PodcastVersion
): Array<string> {
  const turns = new Set(version.turns.map((t) => t.id))
  const heard = input.heard.map((h) => h.turn)
  const cards = (input.cards ?? []).map((c) => c.turn)
  const pictured = (input.pictures ?? []).map((p) => p.turn)
  const twice = (ids: ReadonlyArray<string>): ReadonlyArray<string> =>
    once(ids.filter((id, i) => ids.indexOf(id) !== i))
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
      .filter((c) => !CARD_KINDS.has(c.card.kind) && c.card.kind !== KEY_CARD)
      .map((c) => `${c.turn}: ${c.card.kind} isn't a data card`),
    ...pictured
      .filter((id) => !turns.has(id))
      .map(
        (id) => `${id}: a picture is shown on a turn the version doesn't have`
      ),
    ...twice(pictured).map((id) => `${id}: a turn starts one picture`),
    ...once(pictured.filter((id) => cards.includes(id))).map(
      (id) => `${id}: a turn shows a card or a picture, not both`
    ),
    ...(input.pictures ?? [])
      .filter((p) => p.picture.kind === "promo" && !(p.picture.ms > 0))
      .map((p) => `${p.turn}: its promo has no length`),
  ]
}

/** A turn of the green-lit version with what home heard of it, its words tinted. */
type LaidTurn = {
  readonly turn: PodcastVersion["turns"][number]
  readonly heard: HeardTurnTake
  readonly words: ReadonlyArray<TimedWord>
}

/** The scenes of one cut: a turn each, in the version's order. */
function scenesOf(
  cut: Cut,
  version: PodcastVersion,
  laid: ReadonlyArray<LaidTurn>,
  cards: ReadonlyArray<TurnCard>,
  pictures: ReadonlyArray<TurnPicture>,
  ground: string,
  rests: Rests,
  staging: ConversationCutInput["staging"]
): Array<Shot> {
  const cardOf = new Map(cards.map((c) => [c.turn, c.card]))
  const characterOf = new Map(version.speakers.map((s) => [s.id, s.character]))
  const { tailMs } = CONVERSATION_CUT_POLICY
  // The scene is up through its turn's rest, which the tail before it opens.
  const voiceInOf = new Map(
    laid.map(({ turn }, i) => [
      turn.id,
      Math.max(
        CONVERSATION_CUT_POLICY.voiceInMs,
        i === 0 ? 0 : (rests.get(turn.id) ?? 0) - tailMs
      ),
    ])
  )
  const voiceIn = (turn: string): number =>
    voiceInOf.get(turn) ?? CONVERSATION_CUT_POLICY.voiceInMs
  const runs = (heard: HeardTurnTake): number =>
    voiceIn(heard.turn) + heard.outMs - heard.inMs + tailMs
  const pictureOf = scenePictures(
    laid.map(({ turn, heard, words }) => ({
      turn: turn.id,
      durationMs: runs(heard),
      card: cardOf.has(turn.id) || staging?.cleared.has(turn.id) === true,
      words: words.map((w) => ({
        text: w.text,
        startMs: voiceIn(turn.id) + w.startMs - heard.inMs,
        endMs: voiceIn(turn.id) + w.endMs - heard.inMs,
      })),
    })),
    pictures,
    { place: WALK_ROOM[cut], ground }
  )
  let held: BurnIn | null = null
  return laid.flatMap(({ turn, heard, words }) => {
    // A version's every turn names one of its speakers (`speaker-unknown`).
    const character = characterOf.get(turn.speaker)
    if (character === undefined) return []
    const picture = pictureOf.get(turn.id)
    // A script's card stays up through the turns after it, as a picture does,
    // each picking up its time where the one before left it.
    const card: BurnIn | undefined =
      cardOf.get(turn.id) ??
      (picture !== undefined || staging?.cleared.has(turn.id) === true
        ? undefined
        : (held ?? undefined))
    held =
      staging === undefined || card === undefined
        ? null
        : { ...card, fromMs: (card.fromMs ?? 0) + runs(heard) }
    const shot: Shot = {
      id: turn.id,
      picture: picture ?? { kind: "card" },
      durationMs: runs(heard),
      take: {
        file: heard.file,
        inMs: heard.inMs,
        outMs: heard.outMs,
        words: [...words],
      },
      ...(turn.voice === "kokoro" ? { speaker: "kokoro" } : {}),
      saidBy: CHARACTER_NAMES[character],
      voice: turn.voice === "kokoro" ? "read" : "ad-lib",
      ...(staging?.uncaptioned.has(turn.id) === true
        ? { captioned: false }
        : {}),
      voiceInMs: voiceIn(turn.id),
      overrides: {},
      burnIns: card === undefined ? [] : [card],
      // A picture is drawn where a card is.
      layout:
        CUT_LAYOUTS[cut][
          card === undefined && picture === undefined
            ? "talk"
            : picture?.kind === "composition"
              ? "walk"
              : "card"
        ],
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
 * names no turn, a picture that names no turn or shares one with a card,
 * and what any cut list is refused for (`parseCutList`).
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
  const heardOf = new Map(input.heard.map((h) => [h.turn, h]))
  const unplaced: Array<string> = []
  const turns: Array<LaidTurn> = version.turns.flatMap((turn) => {
    const heard = heardOf.get(turn.id)
    if (heard === undefined) return []
    // The green-lit version is the newest: a green light names no other.
    const placed = placeNotes(
      turnWords(turn) ?? [],
      heard.words,
      lineNotes(input.state, turn.id)
    )
    unplaced.push(
      ...placed.unplaced.map(
        (at) =>
          `${turn.id}: word ${String(at)}'s feelings found no word home heard`
      )
    )
    return [{ turn, heard, words: placed.words }]
  })
  const cutOf = (cut: Cut): Parsed<CutList> => {
    const series = input.series[cut]
    const parsed = parseCutList({
      schema: CUT_LIST_SCHEMA,
      title: input.title,
      series: { id: series.id, version: series.version },
      look: series.defaultLook,
      voice: "mixed",
      shots: scenesOf(
        cut,
        version,
        turns,
        input.cards ?? [],
        input.pictures ?? [],
        series.ground,
        input.rests ?? new Map(),
        input.staging
      ),
      burnIns: [{ kind: "captions", params: {} }],
      ...(input.stamp === undefined ? {} : { stamp: input.stamp }),
    })
    return parsed.ok
      ? parsed
      : { ok: false, problems: parsed.problems.map((p) => `${cut}: ${p}`) }
  }
  const portrait = cutOf("portrait")
  const landscape = cutOf("landscape")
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
