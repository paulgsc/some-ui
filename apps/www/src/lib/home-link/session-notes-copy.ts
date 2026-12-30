/**
 * What every phone noted around its study sessions, read back from home
 * (HOME-STATE HS5, #4050; #4281; `./kinds`' `sessionNotes`, over
 * `./home-copy`): each stop and each session's one-tap answers, so a session
 * cut short on one phone says so on the other, and both show the answers home
 * last had. Its counts are asked for only as the export is made (`countsAtHome`),
 * and kept nowhere: no screen shows them. The words around them
 * are `lib/session-stop`'s and `lib/session-reflection`'s, which are handed
 * the copy (`wireStopsHome`, `./reflections-copy`) and lay it beside this
 * phone's own; what goes home and what leaves is this phone's own alone.
 *
 * Home gives a kind's notes in the order they were written, from where the
 * last read left off, a note changed since coming again at its newest. So a
 * read asks only for what is new, and once more for the last note it had:
 * home that doesn't give that back, itself or changed since, was put back
 * from an older copy, and what it was sent again since may lie before that
 * place, so the read starts over.
 *
 * NRB1 (promise, #4281):
 * - Claim: a stop that has settled, or answers given, changed or all taken
 *   back, on one phone and sent home shows on the other's screens that show
 *   one, the next time such a screen opens, the app comes back to the front,
 *   or home tells of it while one is open. A session's answers show as home
 *   last had them, from either phone, with what this phone hasn't sent yet
 *   laid over them, so both come to show the same. Nothing read is sent home,
 *   or written among this phone's own, but by its person answering over it,
 *   and then with every answer that showed; and no set home said it had goes
 *   again over another phone's: a run reads what stands there before it sends
 *   any (`./session-notes`).
 * - Family: which phone noted it (this one, and has it still or has let it
 *   leave once home held it (SS3); another) × what it is (a stop with
 *   or without its reason; answers given, changed, taken back, let go here) ×
 *   the order of each phone's send, change and read × how many there are to
 *   read (one page, more) × whether the copy holds it still × home answering,
 *   away, one from before this read,
 *   or put back from an older copy between two reads × the pairing (one home,
 *   another).
 * - Tolerance: moments after a whole read, a screen shown again reads as
 *   that one stops answering, up to 30 s late with home answering (`./freshness`, #4572). Of answers given on both phones the last to reach home stands,
 *   which can be the ones given first, on the phone that was away; home keeps
 *   each. A set can still go again over the other phone's where this phone never
 *   heard home take it, forgot that home had (paired anew, or a build between
 *   couldn't read the set, which comes back by UR1), joined it from two an
 *   earlier build left, had it from a build before this one and named its
 *   session since, was refused its session's name, knows the session by two ids
 *   and hasn't read what the other phone gave under the second, or in the
 *   moments between a run's read and its write. What a home put back from an
 *   older copy lost shows on the phone that gave it alone, until it leaves there
 *   or either phone answers again (SS3), or for good where this phone's copy has
 *   let it go too. This phone's own that another's took the place of stay here,
 *   unseen, about 300 bytes a set, and show again where the copy has let the
 *   other's go; one the copy has no room for the other's of is asked after at
 *   each run. A session is matched by its id, or home's id for it that the note
 *   names: one home keeps under an id the note doesn't name shows no note. A
 *   taking back on a full phone can go without the other id, so the other phone,
 *   knowing the session by that one, shows the answers still. Where the copy has
 *   let go of the note that names a session's two ids, its answers show by each
 *   id apart; and of two sets an earlier build left under the two, the older
 *   shows again once the later is let go. A stop's reason is picked on the phone
 *   that was stopped (C3014). The stop shown is one the session ended at: this
 *   phone's own before another's, and where the session doesn't say where it
 *   ended, the last of all by the phones' clocks. Past the copy's bytes
 *   (`COPIES.sessionNotes`) the notes written first aren't shown. Answers let go
 *   here by a build before this one show again, and so do those let go on a
 *   phone too full to remember it. A home put back that has the last note read
 *   at a higher version again reads as one that wasn't.
 * - Proof: `__tests__/session-notes-copy.test.ts`, and for the answers
 *   `__tests__/two-phones-answers.test.ts`, which generates their orders.
 */
import { readAs } from "@some-ui/core-utils"
import { z } from "zod"

import { stopsFromHome } from "@/lib/session-stop"

import { COPIES } from "./copy-keys"
import type { CopySpec, Held, HomeCopy } from "./home-copy"
import { homeCopy } from "./home-copy"
import { askHome } from "./home-read"
import { askSessionNotes } from "./logs-read"
import { whileWatched } from "./moved"
import { phoneCopy } from "./phone-copy"
import {
  answersHeldAtHome,
  NOTES_PAGE,
  overNotesCopy,
  sessionNoteKey,
} from "./session-notes"
import type { Asked } from "./while-busy"

const KINDS = ["stop", "answers"] as const
export type ReadKind = (typeof KINDS)[number]

/** One home gave, and the place its page ended at, which is the last one's own. */
type Entry = z.infer<typeof NOTES_PAGE>["entries"][number] & {
  readonly page: number
}

/** The last note a read of a kind had, and its place on home. */
const MARK = z.object({
  at: z.number(),
  key: z.string(),
  revision: z.number(),
  writtenAt: z.string(),
})
type Mark = z.infer<typeof MARK>

const MARKS = z.object({ stop: MARK.optional(), answers: MARK.optional() })
type Marks = z.infer<typeof MARKS>

/** One read of a kind, from the mark the last one left. */
type Page = { readonly kind: ReadKind; readonly from: Mark | undefined }

/** Several of home's pages, as the one answer the copy reads. */
const NOTES = z.object({
  notes: z.array(z.object({ id: z.string() }).loose()),
})

const NO_OWN: ReadonlySet<string> = new Set()

const writtenAt = ({ writtenAt: at }: Held): number =>
  Date.parse(String(at)) || 0

const revisionOf = ({ revision }: Held): number =>
  typeof revision === "number" ? revision : 0

/** Every page from `after` on by `ask`, or the answer that wasn't one. */
async function readOn(
  ask: (after: number) => Promise<Asked>,
  inFront: () => boolean,
  after: number
): Promise<{ readonly entries: Array<Entry> } | Asked> {
  const entries: Array<Entry> = []
  for (let at = after; ;) {
    const from = at
    const asked = await askHome(() => ask(from), inFront)
    // Asked again already while the link was busy.
    if (asked.kind === "busy" || asked.kind === "away")
      return { kind: "unreachable" }
    if (asked.kind !== "answered") return asked
    const page = readAs(NOTES_PAGE, asked.answer.body)
    if (asked.answer.status !== 200 || page === null) return asked
    const { next, more } = page
    entries.push(...page.entries.map((entry) => ({ ...entry, page: next })))
    if (!more || next <= at) return { entries }
    at = next
  }
}

/** The copy over `ports`: what the app uses, and what a test hands in. */
export function sessionNotesCopy(
  ports: Pick<
    CopySpec<Page, Marks>,
    "key" | "storage" | "inFront" | "pairing" | "watchPairing"
  > & {
    /** Asks home for the notes of `kind` written after `after`. */
    readonly ask: (kind: ReadKind, after: number) => Promise<Asked>
  }
): HomeCopy {
  const { ask, ...spec } = ports
  // One read runs at a time, so this is the page being read's.
  let reached: Mark | undefined
  const readKind = async ({ kind, from }: Page): Promise<Asked> => {
    let read = await readOn(
      (after) => ask(kind, after),
      spec.inFront,
      from === undefined ? 0 : from.at - 1
    )
    // Home lost the last it had: from the start.
    if (
      from !== undefined &&
      "entries" in read &&
      !read.entries.some(
        ({ key, revision, writtenAt: at }) =>
          key === from.key &&
          (revision > from.revision ||
            (revision === from.revision && at === from.writtenAt))
      )
    )
      read = await readOn((after) => ask(kind, after), spec.inFront, 0)
    if (!("entries" in read)) return read
    const last = read.entries.at(-1)
    reached =
      last === undefined
        ? undefined
        : {
            at: last.page,
            key: last.key,
            revision: last.revision,
            writtenAt: last.writtenAt,
          }
    const notes = read.entries.map(
      ({ key, revision, writtenAt: written, body }): Held => ({
        id: sessionNoteKey({ kind, key }),
        revision,
        writtenAt: written,
        note: body,
      })
    )
    return {
      kind: "answered",
      answer: { status: 200, body: JSON.stringify({ notes }) },
    }
  }
  return homeCopy<Page, Marks>({
    ...spec,
    pages: (through) => KINDS.map((kind) => ({ kind, from: through?.[kind] })),
    ask: readKind,
    through: ({ kind }, was) => {
      const { [kind]: _was, ...others } = was ?? {}
      return reached === undefined ? others : { ...others, [kind]: reached }
    },
    readThrough: (value) => MARKS.safeParse(value).data ?? null,
    answer: NOTES.transform(({ notes }): ReadonlyArray<Held> => notes),
    // This phone's own too: a read asks only for what is new, so one that
    // leaves the phone later (SS3) is here already.
    own: () => NO_OWN,
    takes: () => true,
    // A note's last version is its state, whatever home's clock did between
    // the two; a home put back from an older copy counts them from lower.
    grows: (held, got) =>
      revisionOf(got) > revisionOf(held) || writtenAt(got) > writtenAt(held),
    order: writtenAt,
    maxBytes: COPIES.sessionNotes.bytes,
  })
}

const copy = sessionNotesCopy({
  ...phoneCopy("sessionNotes"),
  ask: askSessionNotes,
})

/** What `make` makes of a copy's notes of `kind`, the same array until one of them moves. */
function madeOf<T>(
  held: () => ReadonlyArray<Held>,
  kind: ReadKind,
  make: (held: Held) => T
): () => ReadonlyArray<T> {
  let from: ReadonlyArray<Held> | null = null
  let own: ReadonlyArray<Held> = []
  let made: ReadonlyArray<T> = []
  return () => {
    const now = held()
    if (now === from) return made
    from = now
    const next = now.filter(({ id }) => id.startsWith(`${kind}/`))
    const isSame =
      next.length === own.length && next.every((each, i) => each === own[i])
    if (isSame) return made
    own = next
    made = own.map(make)
    return made
  }
}

/** The stops in a copy. */
export const stopsIn = (
  held: () => ReadonlyArray<Held>
): (() => ReadonlyArray<unknown>) => madeOf(held, "stop", ({ note }) => note)

/** The sets of answers in a copy, each with when home wrote it. */
export const answersIn = (
  held: () => ReadonlyArray<Held>
): (() => ReadonlyArray<{
  readonly note: unknown
  readonly writtenAt: number
}>) =>
  madeOf(held, "answers", (each) => ({
    note: each.note,
    writtenAt: writtenAt(each),
  }))

/** Asks home for them while a screen that shows one is open, until the returned stop. */
const watch = (): (() => void) => whileWatched("sessionNotes", copy)

/** What `lib/session-reflection` is handed of them: the answers. */
export const answersAtHome = {
  answers: answersIn(copy.held),
  heldAnswers: () => answersHeldAtHome(),
  subscribe: copy.subscribe,
  watch,
} as const

/** Hands the stops to the screens that show one, and the copy what home says as this phone's go. */
export const wireStopsHome = (): void => {
  overNotesCopy(copy)
  stopsFromHome.hand({
    held: stopsIn(copy.held),
    subscribe: copy.subscribe,
    watch,
  })
}

/** Reads the stops and answers now; whether home gave all it has. */
export const readNotesNow = (): Promise<boolean> => copy.readNow()

/**
 * Each session's counts as home holds them, asked for as the export is made
 * and kept nowhere: no screen shows them. Null where home didn't give them.
 */
export async function countsAtHome(): Promise<ReadonlyArray<unknown> | null> {
  const read = await readOn(
    (after) => askSessionNotes("paths", after),
    phoneCopy("sessionNotes").inFront,
    0
  )
  return "entries" in read ? read.entries.map(({ body }) => body) : null
}
