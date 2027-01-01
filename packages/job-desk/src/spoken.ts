/**
 * Which notes I said with Speak a scheduled run takes in, and which copies of
 * them it then says it has read (#4724): the mailbox's `spoken` folder, which
 * lets a note leave once every run it is for has (apps/mailbox's README, "A file
 * goes sooner once it has been read"). Pure; the model reads the words and
 * nothing of this.
 *
 * A note is filed again, under the next number, when I say what it is about
 * or home hears it better, so only its newest copy is taken in, and the run
 * signs that one and each older one still there.
 */
import { z } from "zod"

import type { Digest } from "./digest"
import { NoteIdSchema, type Parsed, parseWith } from "./shared"

/** The runs a note can be for, as each signs: `READERS` in apps/mailbox's `stays.ts`. */
export const SPOKEN_READERS = ["jobs", "reflections"] as const
export type SpokenReader = (typeof SPOKEN_READERS)[number]

const isOfJobs = (ref: string): boolean => ref.split(":")[0] === "jobs"

/**
 * Who a note is for, as the mailbox holds it (`spokenReaders`, apps/mailbox's
 * `stays.ts`, which can't import this package). One table of cases,
 * `sample.spoken.json`, holds the two to each other.
 */
export function spokenFor(
  ref: string,
  about: "this" | "app" | undefined
): ReadonlyArray<SpokenReader> {
  if (!isOfJobs(ref)) return ["reflections"]
  return about === undefined ? ["jobs"] : ["jobs", "reflections"]
}

const ListingSchema = z.array(
  z.object({
    seq: z.int().min(1),
    name: z.string(),
    sha256: z.string(),
    readBy: z.array(z.string()).readonly(),
  })
)
type Listed = z.infer<typeof ListingSchema>[number]

/** The folder's live items, every page of the listing in one array. */
export function parseSpokenListing(raw: string): Parsed<ReadonlyArray<Listed>> {
  return parseWith(ListingSchema, "the spoken folder's items", raw)
}

const NoteSchema = z.object({
  schema: z.literal("some-ui.voice-transcript/1"),
  of: z.literal("soundbite"),
  note: NoteIdSchema,
  /** The page it was said on, its wing first: `jobs:pick:<day>:<pick>`. */
  ref: z.string().min(1),
  at: z.iso.datetime({ offset: true }),
  text: z.string().trim(),
  language: z.string().nullable(),
  about: z.enum(["this", "app"]).optional(),
})

const NAME = /^spoken-([A-Za-z0-9_.:-]{1,64})-([1-9]\d{0,18})\.json$/

/** One file of the folder as fetched, with the SHA-256 of its bytes. */
export type Fetched = { readonly text: string; readonly sha256: string }

export type SpokenNote = {
  readonly note: string
  readonly ref: string
  readonly at: string
  /** What I said it is about; null while I haven't. */
  readonly about: "this" | "app" | null
  /**
   * Whether a wish in it may become a public issue: never once I said that it
   * is about what was on the screen and not the app.
   */
  readonly mayBeFiled: boolean
  /** What home heard; empty for one taken back. */
  readonly heard: string
  readonly language: string | null
  /** The copies to sign once what came of it is kept, oldest first. */
  readonly sign: ReadonlyArray<Signed>
}

/** One copy, as its receipt names it. */
type Signed = { readonly name: string; readonly seq: number }

export type Spoken = {
  /** The notes to take in, in the order I said them. */
  readonly take: ReadonlyArray<SpokenNote>
  /**
   * Those none of whose words are this run's: the newest copy says that it
   * is the other run's, or that I took it back. Whatever an earlier copy gave
   * this run is dropped.
   */
  readonly drop: ReadonlyArray<SpokenNote>
  /** Older copies of notes this run has read: sign them, and nothing else. */
  readonly left: ReadonlyArray<Signed>
  /**
   * Files that don't read. Nothing of a note with one is taken in or signed,
   * since the copy that can't be read may be the one that takes the rest back.
   */
  readonly skipped: ReadonlyArray<{
    readonly name: string
    readonly why: string
  }>
}

/** Whether the newest copy's words are `by`'s to use. */
const isToTake = (
  by: SpokenReader,
  { ref, about, text }: z.infer<typeof NoteSchema>
): boolean => {
  if (text === "") return false
  if (!isOfJobs(ref)) return true
  return by === "jobs" ? about !== "app" : about === "app"
}

/** A note's copies by their number, which outgrows what a number holds exactly. */
const byNumber = (a: { n: bigint }, b: { n: bigint }): number =>
  a.n < b.n ? -1 : a.n > b.n ? 1 : 0

type Copy = Listed & {
  readonly n: bigint
  readonly body: z.infer<typeof NoteSchema>
}

/** What `by` has to read of the folder: `listing`, and each item's file by name. */
export function spokenOf(
  by: SpokenReader,
  listing: ReadonlyArray<Listed>,
  files: ReadonlyMap<string, Fetched>
): Spoken {
  const skipped: Array<{ name: string; why: string }> = []
  const notes = new Map<string, Array<Copy>>()
  const held = new Set<string>()
  for (const item of listing) {
    const read = copyOf(item, files.get(item.name))
    if (typeof read === "string") {
      skipped.push({ name: item.name, why: read })
      const note = NAME.exec(item.name)?.[1]
      if (note !== undefined) held.add(note)
      continue
    }
    const { note } = read.body
    notes.set(note, [...(notes.get(note) ?? []), read])
  }
  const take: Array<SpokenNote> = []
  const drop: Array<SpokenNote> = []
  const left: Array<Signed> = []
  for (const [id, copies] of notes) {
    if (held.has(id)) continue
    copies.sort(byNumber)
    const newest = copies.at(-1)
    if (newest === undefined) continue
    const isMine = ({ body, readBy }: Copy): boolean =>
      spokenFor(body.ref, body.about).includes(by) && !readBy.includes(by)
    const sign = copies.filter(isMine).map(({ name, seq }) => ({ name, seq }))
    if (!isMine(newest)) {
      left.push(...sign)
      continue
    }
    const { note, ref, at, about, text, language } = newest.body
    const entry: SpokenNote = {
      note,
      ref,
      at,
      about: about ?? null,
      mayBeFiled: about !== "this" && text !== "",
      heard: text,
      language,
      sign,
    }
    if (isToTake(by, newest.body)) take.push(entry)
    else drop.push({ ...entry, heard: "" })
  }
  const inTurn = (a: SpokenNote, b: SpokenNote): number =>
    Date.parse(a.at) - Date.parse(b.at)
  return { take: take.sort(inTurn), drop: drop.sort(inTurn), left, skipped }
}

/** A listed item's copy, or why it doesn't read as one. */
function copyOf(item: Listed, file: Fetched | undefined): Copy | string {
  const [, id, n] = NAME.exec(item.name) ?? []
  if (id === undefined || n === undefined) return "it isn't named as a note"
  if (file === undefined) return "it wasn't fetched"
  if (file.sha256 !== item.sha256) return "its bytes aren't the ones listed"
  const body = parseWith(NoteSchema, "a note said with Speak", file.text)
  if (!body.ok) return body.problem
  if (body.value.note !== id) return "it names another note than it holds"
  return { ...item, n: BigInt(n), body: body.value }
}

type Standing = NonNullable<Digest["spoken"]>["standing"]

/**
 * What I asked to go on from now on, as the newest earlier digest keeps it,
 * less what was said in a note now dropped.
 */
export function standingAfter(
  digest: Digest | null,
  { drop }: Spoken
): Standing {
  const dropped = new Set(drop.map(({ note }) => note))
  return (digest?.spoken?.standing ?? []).filter(
    ({ note }) => !dropped.has(note)
  )
}
