/**
 * The rest of Korean's part of the one drain (`./drain`, LA15; KO-HOME KH3,
 * #2103): each word set, word pace and sentence tally row read aloud, and
 * the practice record, the set left unfinished and the last answers, PUT to
 * home's Korean record under its kind (paulgsc/server `routes::korean`,
 * docs/identity.md invariant 25) and counted as home's only when home's
 * answer carries the very body sent. The grammar lens's entries go the same
 * way as their own part (`./lens-record`). Home keeps each change as a new
 * revision, so `sent.korean` holds each entry's digest as home read it back,
 * under `<kind>/<key>`, and a changed entry goes again.
 *
 * The paces and the tally rows come back too (HOME-STATE HS3, #4050): each
 * time the app comes to the front, unless read moments ago, and always before
 * the first send, home's are joined
 * with the phone's own (`joinKorean`, topik's `joinFromHome`, KPT1), so a
 * sentence read on one phone is marked seen on the other. They are read and
 * joined beside the queue (`readPaces`, `./practice-beside`, HERD9), and the
 * lane's run goes on from that answer; it asks home itself where there is none. A clear of the
 * tally on the other phone takes this phone's rows from before it (C2844),
 * once home has each (`keepCut`); nothing else here lets anything go. What home holds, as it is, may leave the phone to make room: a word set at its
 * cap (topik's `KoreanAtHome`, which
 * `components/player/device-routine-files` hands
 * `koreanEntriesAtHome`; C2415).
 */
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"
import {
  createListeners,
  fingerprintOf,
  localStorageOrNull,
  readAs,
  unexpectedAnswer,
} from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { KoreanEntry } from "@some-ui/topik"
import type { HomeHolds } from "@some-ui/voice-capture"
import { z } from "zod"

import { justRead } from "@/lib/pull-refresh/policy"

import { LINK_CLOCK, pairing } from "./index"
import type { EachSent, LogReport } from "./leetype-log"
import { emptyLogReport, entryCarries, sendEach } from "./leetype-log"
import type { Pairing } from "./model"
import type { Sent } from "./sent"
import { homeHolds, readSent, rememberSent, sentUnder } from "./sent"
import { answerOrEnd } from "./shelf"

/** An entry's key in `sent.korean`: its kind and its key on home. */
export const koreanKey = ({ kind, key }: KoreanEntry): string =>
  `${kind}/${key}`

export const koreanDigest = ({ body }: KoreanEntry): string =>
  fingerprintOf(body)

/** Whether `sent` says home holds the entry as it is now. */
const holdsKorean = (sent: Sent, entry: KoreanEntry): boolean =>
  sent.korean[koreanKey(entry)] === koreanDigest(entry)

/** The entries home does not hold as they are now. */
export function koreanToSend(
  entries: ReadonlyArray<KoreanEntry>,
  sent: Sent
): Array<KoreanEntry> {
  return entries.filter((entry) => !holdsKorean(sent, entry))
}

const KOREAN_SENT: EachSent<KoreanEntry> = {
  path: ({ kind, key }) => `/korean/${kind}/${key}`,
  body: ({ body }) => body,
  heldAs: (entry, text, body) =>
    Promise.resolve(
      entryCarries(body, text) ? [koreanKey(entry), koreanDigest(entry)] : null
    ),
}

/** Sends `going` (`sendEach`); `held` hears each key `sent.korean` should remember. */
export async function sendKorean(
  going: ReadonlyArray<KoreanEntry>,
  send: HomeCall,
  report: LogReport,
  held: (key: string, digest: string) => void
): Promise<void> {
  await sendEach(going, KOREAN_SENT, send, report, held)
}

/** `GET /korean/:kind`: each standing entry's body, as it was sent. */
const ENTRIES = z.object({ entries: z.array(z.object({ body: z.unknown() })) })

/** What the runs since the app came to the front have read of home's. */
type Joining = {
  /** The pairing home was read under; null until a run reads it. */
  pairing: string | null
  /** Whether home has answered with every kind. */
  isRead: boolean
  /** Each kind home answered with: null once the phone kept it joined, or home's bodies where it had no room. */
  readonly answers: Map<string, ReadonlyArray<unknown> | null>
}

const fresh = (pairing: string | null): Joining => ({
  pairing,
  isRead: false,
  answers: new Map(),
})

let joining = fresh(null)

/** Home's bodies of each kind read beside the queue since the app came to the front, until a run joins them. */
type Brought = {
  readonly pairing: string
  readonly bodies: Map<
    string,
    { readonly bodies: ReadonlyArray<unknown>; readonly at: number }
  >
}

let brought: Brought | null = null

const lefts = createListeners()
let left = 0
const leaveToLane = (): void => {
  left += 1
  lefts.notify()
}
/**
 * Moves with each read beside the queue that left something only Practice's
 * lane can do, with nothing written here to say so: a clear whose rows go home
 * first, or an entry this phone thought home held and home doesn't. Part of
 * the lane's `revision`, so a run is asked for.
 */
export const koreanLeft = {
  subscribe: lefts.add,
  getSnapshot: (): number => left,
}

/** What was said of home's record since the app came to the front, each once. */
let said = new Set<string>()

const sayUnread = (kind: string, answer: string): void => {
  if (said.has(kind)) return
  said.add(kind)
  reportFailure({
    port: "korean: home's record read back",
    error: {
      ...toIntentError(new Error(`${kind}: ${answer}`)),
      summary:
        "Home's record of what was read aloud couldn't be read, so what the other phone read isn't here yet.",
    },
  })
}

/** Home answered the row under `key`, which a clear is to take, with another one. */
const sayAnother = (key: string): void => {
  if (said.has(key)) return
  said.add(key)
  reportFailure({
    port: "korean: a row a clear takes",
    error: {
      ...toIntentError(new Error(`${key}: home answered with another row`)),
      summary:
        "Home answered with another row than the one this phone sent, so the clear made on the other phone waits here, and so does what this phone counted since.",
    },
  })
}

/** Whether a run under `pairing` reads home's paces and tally first. */
export const koreanJoinDue = (pairing: string): boolean =>
  joining.pairing !== pairing || !joining.isRead

/** The app went to the background: the other phone may be read on meanwhile. */
export const koreanJoinAgain = (): void => {
  joining = fresh(null)
  brought = null
  said = new Set()
}

/**
 * What read aloud keeps, as a run under `pairing` may send it. A pace or
 * tally entry goes only once home's of its kind are read, and as joined with
 * them: until then, or where the phone had no room to keep them joined, its
 * own may say less than home's, and would stand over it.
 */
export async function koreanEntries(
  pairing: string,
  storage: KeyedStorage | null
): Promise<Array<KoreanEntry>> {
  const { JOINED_KINDS, joinFromHome, readAloudForHome } =
    await import("@some-ui/topik")
  const { answers } = joining.pairing === pairing ? joining : fresh(null)
  const kinds: ReadonlyArray<string> = JOINED_KINDS
  return [
    ...readAloudForHome(storage).filter(
      ({ kind }) => !kinds.includes(kind) || answers.get(kind) === null
    ),
    ...JOINED_KINDS.flatMap((kind) => {
      const bodies = answers.get(kind) ?? null
      return bodies === null ? [] : joinFromHome(kind, bodies, storage).lacking
    }),
  ]
}

/**
 * Keeps on home each of this phone's tally rows that a clear among `bodies`,
 * made on the other phone, is about to take and home doesn't list (KPT1):
 * what a clear takes is always on home first. Whether the clear may be
 * applied: not while home hasn't answered that it holds one (`report` says
 * when that ends the run), so it waits for the next run, and one home answers
 * with another row says so. One home refuses for good holds nothing back: it
 * is reported, and goes with the clear.
 */
async function keepCut(
  bodies: ReadonlyArray<unknown>,
  send: HomeCall,
  report: LogReport,
  storage: KeyedStorage | null
): Promise<boolean> {
  const { cutByClear } = await import("@some-ui/topik")
  const answered = new Set<string>()
  const left = (): Array<KoreanEntry> =>
    cutByClear(bodies, storage).filter(
      (keeps) => !answered.has(koreanDigest(keeps))
    )
  // Asked again once all have gone: one shown again meanwhile is another row
  // to keep. What a run cut short has kept, home's next answer lists.
  for (let going = left(); going.length > 0; going = left())
    for (const entry of going) {
      const one = emptyLogReport()
      await sendEach([entry], KOREAN_SENT, send, one, () => undefined)
      if (one.forgotten || one.unreachable || one.other + one.differs > 0) {
        report.forgotten = one.forgotten
        report.unreachable = one.unreachable
        if (one.differs > 0) {
          report.refused += 1
          sayAnother(koreanKey(entry))
        }
        return false
      }
      if (one.held === 0)
        reportFailure({
          port: "korean: a row a clear takes",
          error: {
            ...toIntentError(
              new Error(`${koreanKey(entry)}: not kept by home`)
            ),
            summary:
              "Home wouldn't keep what this phone knew of a sentence, and it was cleared on the other phone.",
          },
        })
      answered.add(koreanDigest(entry))
    }
  return true
}

/**
 * Reads home's paces and tally rows beside the queue (HERD9), each kind no run
 * has joined since the app came to the front, and joins it with the phone's
 * own at once: what shows here waits on no lane. It sends nothing, so rows a
 * clear takes that home may lack wait, clear and all, for the lane's run,
 * which keeps them on home first (KPT1), as does an entry home holds less of
 * than this phone last heard; either asks the lane for a run (`koreanLeft`).
 * A kind a run joined meanwhile is left as that run has it: what it sends
 * goes by its own answer.
 */
export async function readPaces(
  send: HomeCall,
  storage: KeyedStorage | null = localStorageOrNull(),
  under: Pairing = pairing()
): Promise<HomeExchanged> {
  if (under.kind !== "paired") return { kind: "synced" }
  const { cutByClear, JOINED_KINDS, joinFromHome } =
    await import("@some-ui/topik")
  const isJoined = (kind: string): boolean =>
    joining.pairing === under.id && joining.answers.has(kind)
  // Its own object: what comes once the app has gone away is let go of.
  const mine: Brought = {
    pairing: under.id,
    bodies: new Map(),
  }
  brought = mine
  let failed: HomeExchanged | null = null
  for (const kind of JOINED_KINDS) {
    if (isJoined(kind)) continue
    const answer = await send("GET", `/korean/${kind}`)
    if (answer.status === 401) return { kind: "forgotten" }
    const read = answer.status === 200 ? readAs(ENTRIES, answer.body) : null
    if (read === null) {
      failed ??= unexpectedAnswer("what was read aloud", answer.status)
      continue
    }
    // Back in front by now, all of it is read anew; away, `send` ends that.
    if (brought !== mine) return readPaces(send, storage, under)
    if (isJoined(kind)) continue
    const bodies = read.entries.map(({ body }) => body)
    mine.bodies.set(kind, { bodies, at: LINK_CLOCK.now() })
    if (kind === "tally" && cutByClear(bodies, storage).length > 0) {
      leaveToLane()
      continue
    }
    const { lacking } = joinFromHome(kind, bodies, storage)
    const sent = readSent(storage, under.id)
    if (lacking.some((entry) => holdsKorean(sent, entry))) leaveToLane()
  }
  return failed ?? { kind: "synced" }
}

/**
 * Home's bodies of `kind` read beside the queue under `pairing` moments ago,
 * once: a run that comes later, or couldn't join them, asks home itself, since
 * the other phone may have sent since.
 */
function takeBrought(
  pairing: string,
  kind: string
): ReadonlyArray<unknown> | null {
  if (brought?.pairing !== pairing) return null
  const had = brought.bodies.get(kind)
  brought.bodies.delete(kind)
  return had !== undefined && justRead(had.at, LINK_CLOCK.now())
    ? had.bodies
    : null
}

/**
 * Reads home's paces and tally rows, into `report`, where they weren't read
 * beside the queue (`readPaces`), and joins them with the
 * phone's own: `sent` as it then stands, an entry home holds as it is held,
 * and one the phone knows more of to be sent. A home that doesn't answer with
 * a kind is asked again on the next run, and what the phone has of it to send
 * waits, which the run says as home not taking it. Nothing is joined once the
 * phone no longer `stands` under the pairing home answered by.
 */
export async function joinKorean(
  send: HomeCall,
  report: LogReport,
  storage: KeyedStorage | null,
  sent: Sent,
  stands: () => boolean
): Promise<Sent> {
  const { JOINED_KINDS, joinFromHome, readAloudForHome } =
    await import("@some-ui/topik")
  // Its own object: one the app going away has replaced is not marked read.
  const run = fresh(sent.pairing)
  joining = run
  let now = sent
  let isWhole = true
  for (const kind of JOINED_KINDS) {
    let bodies = takeBrought(sent.pairing, kind)
    if (bodies === null) {
      const answer = await answerOrEnd(send, report, "GET", `/korean/${kind}`)
      if (answer === null) return now
      brought?.bodies.delete(kind)
      const read = answer.status === 200 ? readAs(ENTRIES, answer.body) : null
      if (read === null)
        sayUnread(kind, `home answered ${String(answer.status)}`)
      bodies = read?.entries.map(({ body }) => body) ?? null
    }
    const isJoinable =
      bodies !== null &&
      (kind !== "tally" || (await keepCut(bodies, send, report, storage)))
    if (report.forgotten || report.unreachable) return now
    if (bodies === null || !isJoinable) {
      const waits = readAloudForHome(storage).some(
        (entry) => entry.kind === kind && !holdsKorean(now, entry)
      )
      if (waits) report.refused += 1
      isWhole = false
      continue
    }
    // A clear in them takes rows here on this home's word that it has them (LOA1).
    if (!stands()) return now
    const { isKept, held, lacking } = joinFromHome(kind, bodies, storage)
    run.answers.set(kind, isKept ? null : bodies)
    const lacks = new Set(lacking.map(koreanKey))
    now = rememberSent(
      storage,
      now,
      {
        korean: Object.fromEntries(
          held.map((entry) => [koreanKey(entry), koreanDigest(entry)])
        ),
      },
      { korean: (key) => !lacks.has(key) }
    )
  }
  run.isRead = isWhole
  return now
}

/**
 * Whether the paired home holds each Korean entry as it is now, as this
 * phone last heard: none while unpaired, and `unread` while the phone still
 * reads its pairing, which no screen says as home not having it (PO1) and on
 * which nothing leaves. One reading, made once per look.
 */
export function koreanEntriesAtHome(): (entry: KoreanEntry) => HomeHolds {
  const sent = sentUnder(localStorageOrNull(), pairing())
  return (entry) => homeHolds(sent, (memory) => holdsKorean(memory, entry))
}
