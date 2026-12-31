/**
 * What the Quickfire routine is owed (QF5, paulgsc/some-ui#4474), chosen by
 * code from the mailbox alone, so two runs over the same mailbox choose the
 * same: each subject's next set of this week, and the essay of each week that
 * closed with something picked or said in it (`./essay`).
 *
 * **When a set is owed** (#4696, C3146). A subject's first once its week has
 * opened; then another round once the newest one put has a pick on every
 * card, as home lists it, up to `ROUNDS_MOST` a week. So a run writes at most
 * one set a subject (C3148), an unanswered one is never replaced and never
 * piles up, and a pick changed later still counts: every run reads the last.
 *
 * **What a set asks** (C3033). First, at most `AGAIN_MOST` facts to ask
 * again, from the decay record Rust Rounds has
 * (`@some-ui/video-render/decay`): a fact picked wrong, then one left with
 * no pick, then one known long enough ago to have faded, each once past its
 * recheck. Asked again means another card on the same concept, never the
 * same one. The rest are new facts, at `NEW_LEVELS`' levels, which the model
 * chooses among those no set has asked. The record goes by weeks, so a fact
 * asked in one round is due in no other of its week.
 *
 * The record is derived on every run from what the mailbox holds: each closed
 * set, its key and home's record of it. A set home doesn't list says nothing
 * of what was known, so its facts are neither due nor new. Sets and keys leave
 * the mailbox about 90 days after they are put (`apps/mailbox`, "Archiving"),
 * and that is as far back as this remembers: a fact not asked since may be
 * offered again as new.
 *
 * It reads the keys, so nothing the package exports may import it
 * (`__tests__/apart.test.ts`).
 */
import type { MailboxFile } from "@interview-week/lib/monday/bundle"
import { essayWeekOf } from "@interview-week/lib/quickfire/essay"
import { readKey } from "@interview-week/lib/quickfire/key"
import { essayOwed, indexSets } from "@interview-week/lib/quickfire/owed"
import type {
  EssayOwed,
  SetHeld,
  SetRecord,
} from "@interview-week/lib/quickfire/owed"
import {
  readSet,
  ROUNDS_MOST,
  setIdOf,
  SUBJECTS,
} from "@interview-week/lib/quickfire/set"
import type {
  Level,
  QuickfireCard,
  QuickfireSet,
  Subject,
} from "@interview-week/lib/quickfire/set"
import { weekAround } from "@some-ui/core-utils"
import { SOLO_KNOWN } from "@some-ui/video-render"
import type { DueConcept, Judged } from "@some-ui/video-render/decay"
import { dueAt, recordOf } from "@some-ui/video-render/decay"

const BUNDLE_SCHEMA = "some-ui.quickfire-bundle/1"

/**
 * Facts a set asks, seconds each. A run writes one set a subject at most, so
 * this bounds a day's cards, the most a model proves in one run: 20. Policy
 * (C771).
 */
export const CARDS_A_SET = 5

/** The most of them asked again, so every set has new ones too. */
const AGAIN_MOST = 3

/** The level of each new fact, in order: mostly what is met most, and now and then what is the first to go. */
const NEW_LEVELS: ReadonlyArray<Level> = [
  "everyday",
  "sometimes",
  "everyday",
  "sometimes",
  "seldom",
]

/** The order facts come back in: what was missed first. */
const AGAIN: ReadonlyArray<DueConcept["why"]> = [
  "decayed",
  "not-yet-known",
  "not-answered",
  "faded",
]

/** A set's file in the mailbox's `brief`, and its key's in `quickfire-key`. */
export const SET_FILE = /^quickfire-set-(.+)\.json$/
export const KEY_FILE = /^quickfire-key-(.+)\.json$/
export const setFileName = (id: string): string => `quickfire-set-${id}.json`
export const keyFileName = (id: string): string => `quickfire-key-${id}.json`

type Concept = { readonly id: string; readonly name: string }
/** A card's words as they were asked, so no later one is the same. */
type Asked = { readonly question: string; readonly code: string | null }

/** One card the model writes: a new fact, or one to ask again in another way. */
export type CardSlot = {
  readonly level: Level
  /** Null for a new fact. */
  readonly again:
    | (Concept & {
        readonly why: DueConcept["why"]
        /** The week it was last asked in. */
        readonly last: string
        /** How it was asked before. */
        readonly asked: ReadonlyArray<Asked>
      })
    | null
}

export type SetSlot = {
  readonly id: string
  readonly topic: Subject
  readonly cards: ReadonlyArray<CardSlot>
  /** Every fact this subject's sets have asked, and the public cards': a new one is none of them. */
  readonly met: ReadonlyArray<Concept>
}

export type Bundle = {
  readonly schema: typeof BUNDLE_SCHEMA
  readonly now: string
  /** The sets this run owes, one a subject at most. */
  readonly sets: ReadonlyArray<SetSlot>
  /** Each closed week's essay owed, oldest first. */
  readonly essays: ReadonlyArray<EssayOwed>
  /** Weeks owed an essay that can't be written yet, and the takes with no words. */
  readonly waiting: ReadonlyArray<{
    readonly week: string
    readonly why: string
    readonly takes: ReadonlyArray<string>
  }>
  /**
   * Sets whose week is over and which home hasn't listed closed yet: what was
   * missed in them can't come back until a week written after it does.
   */
  readonly unheard: ReadonlyArray<string>
  /** Files that can't be read, and keys whose set was never put. */
  readonly unread: ReadonlyArray<{
    readonly name: string
    readonly why: string
  }>
}

/** A public card: what it is about, and how it asks. */
export type Published = {
  readonly subject: string
  readonly concept: Concept
  readonly question: string
  readonly code?: { readonly text: string } | undefined
}

/** The week a set's id starts with. */
const WEEK_OF = /^\d{4}-w\d{2}(?=-)/

/** The week of the set `id`: `2027-w02` of `2027-w02-rust-2`. */
const weekOf = ({ id }: Pick<QuickfireSet, "id">): string =>
  WEEK_OF.exec(id)?.[0] ?? ""

/** A pick on the record's scale: it shows a fact known, or met and not yet known, and nothing finer. */
const levelOf = (pick: string | null, right: string): number | null =>
  pick === null ? null : pick === right ? SOLO_KNOWN : 1

/** What a closed set showed, as the decay record reads a week. */
const judgedOf = ({ set, key }: SetHeld, record: SetRecord): Judged => ({
  week: weekOf(set),
  tickets: key.answers.map((answer) => ({
    concepts: [answer.concept],
    level: levelOf(
      record.cards.find(({ card }) => card === answer.card)?.pick?.choice ??
        null,
      answer.right
    ),
  })),
})

/** Every card of `held` with the concept its key names. */
const cardsOf = (
  held: ReadonlyArray<SetHeld>
): Array<{ card: QuickfireCard; concept: Concept }> =>
  held.flatMap(({ set, key }) =>
    set.cards.flatMap((card, i) => {
      const concept = key.answers[i]?.concept
      return concept === undefined ? [] : [{ card, concept }]
    })
  )

const askedAs = ({ question, code }: QuickfireCard): Asked => ({
  question,
  code: code?.text ?? null,
})

/** Whether home has a pick on every card of the set. */
const isAnswered = ({ set, record }: SetHeld): boolean =>
  set.cards.every(
    ({ id }) =>
      record?.cards.some(({ card, pick }) => card === id && pick !== null) ===
      true
  )

/** The facts of one subject to ask again in `week`, what was missed first. */
function againIn(held: ReadonlyArray<SetHeld>, week: string): Array<CardSlot> {
  const judged = held.flatMap((one) =>
    one.record?.closed === true ? [judgedOf(one, one.record)] : []
  )
  const newest = judged.reduce((most, j) => (j.week > most ? j.week : most), "")
  // Asked since home's newest record, so its pick is still to be read.
  const pending = new Set(
    cardsOf(
      held.filter(
        ({ set, record }) => weekOf(set) >= newest && record?.closed !== true
      )
    ).map(({ concept }) => concept.id)
  )
  const due = dueAt(recordOf(judged), week, pending)
  const cards = cardsOf(held)
  return AGAIN.flatMap((why) => due.filter((d) => d.why === why))
    .slice(0, AGAIN_MOST)
    .map((d) => {
      const before = cards.filter(({ concept }) => concept.id === d.id)
      const last = before.at(-1)?.card
      return {
        level: last?.kind === "knowledge" ? last.level : "everyday",
        again: { ...d, asked: before.map(({ card }) => askedAs(card)) },
      }
    })
}

function setSlot(
  topic: Subject,
  held: ReadonlyArray<SetHeld>,
  published: ReadonlyArray<Published>,
  week: string,
  round: number
): SetSlot {
  const own = held.filter(({ set }) => set.topic === topic)
  const again = againIn(own, week)
  const met = new Map(
    [
      ...published.filter(({ subject }) => subject === topic),
      ...cardsOf(own),
    ].map(({ concept }) => [concept.id, concept])
  )
  return {
    id: setIdOf(week, topic, round),
    topic,
    cards: [
      ...again,
      ...NEW_LEVELS.slice(0, CARDS_A_SET - again.length).map((level) => ({
        level,
        again: null,
      })),
    ],
    met: [...met.values()],
  }
}

/** How long past its due a week's essay is still looked for: takes home hears late have come by then. */
const ESSAY_WEEKS_MS = 28 * 86_400_000

/** The most essays one run writes, oldest first. */
const ESSAYS_MOST = 1

/**
 * The essays owed. A week waits while it was offered a set (by its file, or
 * home's record) that isn't in `held`: the essay is made of the sets it is
 * given, so it would leave that language out and say nothing of it. One in
 * which nothing was picked or said owes none, and isn't listed (C3072).
 */
function essaysOf(
  held: ReadonlyArray<SetHeld>,
  records: ReadonlyArray<SetRecord>,
  brief: ReadonlyArray<MailboxFile>,
  transcripts: ReadonlyArray<MailboxFile>,
  now: Date
): Pick<Bundle, "essays" | "waiting"> {
  const written = new Set(brief.map(({ name }) => essayWeekOf(name)))
  const offered = new Set([
    ...brief.flatMap(({ name }) => SET_FILE.exec(name)?.[1] ?? []),
    ...records.map((record) => record.set),
  ])
  const over = [
    ...held.map(({ set }) => ({ id: set.id, due: set.due })),
    ...records.map(({ set, due }) => ({ id: set, due })),
  ].flatMap(({ id, due }) => {
    const past = now.getTime() - Date.parse(due)
    const week = WEEK_OF.exec(id)?.[0]
    return past > 0 &&
      past < ESSAY_WEEKS_MS &&
      week !== undefined &&
      !written.has(week)
      ? [week]
      : []
  })
  const essays: Array<EssayOwed> = []
  const waiting: Array<Bundle["waiting"][number]> = []
  for (const week of [...new Set(over)].sort()) {
    const sets = held.filter(({ set }) => weekOf(set) === week)
    const missing = [...offered].filter(
      (id) =>
        id.startsWith(`${week}-`) && !sets.some(({ set }) => set.id === id)
    )
    if (missing.length > 0) {
      waiting.push({
        week,
        why: `${missing.sort().join(", ")} was offered, and its set or its key can't be read`,
        takes: [],
      })
      continue
    }
    const owed = essayOwed({ week, sets, transcripts })
    if (owed.ok) essays.push(...(owed.essay === null ? [] : [owed.essay]))
    else waiting.push({ week, why: owed.why, takes: owed.takes })
  }
  return { essays: essays.slice(0, ESSAYS_MOST), waiting }
}

/**
 * The round of `topic` that `week` is owed now, or null. `put` are the sets
 * put, by id, each with what was read of it, and `spent` the ids no set can
 * take: a key never changes, so the round of one whose set was never put is
 * passed over. One that can't be read holds back the rounds after it, since
 * what it asked isn't known and would be asked twice.
 */
function roundOwed(
  topic: Subject,
  week: string,
  put: ReadonlyMap<string, SetHeld | null>,
  spent: ReadonlySet<string>
): number | null {
  const rounds = Array.from({ length: ROUNDS_MOST }, (_, i) => i + 1)
  const idOf = (round: number): string => setIdOf(week, topic, round)
  const given = rounds.filter((n) => put.has(idOf(n)))
  if (given.some((n) => put.get(idOf(n)) === null)) return null
  const newest = put.get(idOf(given.at(-1) ?? 0))
  if (newest != null && !isAnswered(newest)) return null
  const passed = rounds.filter((n) => spent.has(idOf(n)))
  const next = Math.max(0, ...given, ...passed) + 1
  return next > ROUNDS_MOST ? null : next
}

/** What the routine is owed at `now`, from the mailbox's files. */
export function prepareQuickfire(input: {
  readonly now: Date
  /** `brief`'s sets and Quickfire essays. */
  readonly brief: ReadonlyArray<MailboxFile>
  readonly keys: ReadonlyArray<MailboxFile>
  /** Home's newest `quickfire` index, or null when there is none. */
  readonly index: unknown
  readonly transcripts: ReadonlyArray<MailboxFile>
  /** Cards that are public, key and all (`sample.json`): their facts are never new. */
  readonly published: ReadonlyArray<Published>
}): Bundle {
  const { now, brief, transcripts } = input
  const { id: week } = weekAround(now)
  const records = indexSets(input.index)
  const unread: Array<Bundle["unread"][number]> = []
  const held: Array<SetHeld> = []
  const put = new Map<string, SetHeld | null>()
  const spent = new Set<string>()
  for (const { name, body } of brief) {
    const id = SET_FILE.exec(name)?.[1]
    if (id === undefined) continue
    put.set(id, null)
    const read = readSet(body)
    if (!read.ok) {
      unread.push({ name, why: read.problems.join("; ") })
      continue
    }
    const { set } = read
    const file = input.keys.find((k) => k.name === keyFileName(id))
    if (file === undefined) {
      unread.push({ name, why: "the mailbox holds no key for it" })
      continue
    }
    const key = readKey(file.body, set)
    if (!key.ok) {
      unread.push({ name: file.name, why: key.problems.join("; ") })
      continue
    }
    const one = {
      set,
      key: key.key,
      record: records.find((record) => record.set === id) ?? null,
    }
    put.set(id, one)
    held.push(one)
  }
  for (const { name } of input.keys) {
    const id = KEY_FILE.exec(name)?.[1]
    if (id === undefined || put.has(id)) continue
    spent.add(id)
    unread.push({ name, why: "its set was never put" })
  }
  held.sort((a, b) => (a.set.id < b.set.id ? -1 : 1))
  return {
    schema: BUNDLE_SCHEMA,
    now: now.toISOString(),
    sets: SUBJECTS.flatMap((topic) => {
      const round = roundOwed(topic, week, put, spent)
      return round === null
        ? []
        : [setSlot(topic, held, input.published, week, round)]
    }),
    ...essaysOf(held, records, brief, transcripts, now),
    unheard: held.flatMap(({ set, record }) => {
      const past = now.getTime() - Date.parse(set.due)
      return past > 0 && past < ESSAY_WEEKS_MS && record?.closed !== true
        ? [set.id]
        : []
    }),
    unread,
  }
}
