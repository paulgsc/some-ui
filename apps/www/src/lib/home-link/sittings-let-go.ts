/**
 * How the sittings of Rust Rounds' cards leave this phone (HS8, #4277; the
 * owner, C2922: "if something is home, then it's not kept on the phone";
 * C2926): the whole backlog from the app's start on, a few in each run of the
 * lane, after what home lacks has gone.
 *
 * **LG2 (promise): a sitting leaves this phone only once home holds it as it
 * is, and nothing more of it is still to come.**
 * - _Claim:_ a sitting leaves the phone's log only when home, asked in the run
 *   it leaves in, has given back this very version of it, or a later one that
 *   goes on from it (this phone was itself put back), under the pairing the
 *   phone holds now (LOA1, `./leave-on-answer`); nothing was added to it since
 *   the app started, nor waits to be; every recording it names has left for
 *   home; and home's answer of what was played, as kept here, says all this
 *   sitting does. It is in the phone's copy of home's
 *   (`./round-log-copy`) by then, while that has room for it.
 * - _Family:_ what home holds of it (this version, an earlier one, a later
 *   one, none, one it refused, another pairing's home, this version once and
 *   no longer, being put back from an older copy) × how home answers as it is
 *   asked again (the same, otherwise, not at all, found lost while the run
 *   goes on) × what is still to come (an addition the log refused, a card
 *   played in this launch, a recording, one the phone hasn't read yet whether
 *   it has or couldn't, or one it has and can't list) × what the
 *   kept answer says (all of it, less, nothing heard) × room (some, none) ×
 *   the app closed at any write on the way × how many wait to leave (up to a
 *   run's, more).
 * - _Proof:_ `__tests__/sittings-let-go.test.ts`, `__tests__/sittings-watch.test.ts`
 *   for the lane's runs, and `lib/play`'s
 *   `__tests__/let-go.test.ts` in rust-rounds for the store; with
 *   `__tests__/sittings-random.test.ts` for both together with what goes home
 *   again, over two phones and a home put back from older backups.
 * - _Tolerance:_ a home put back, after one has left, from a backup older than
 *   it lacks it, and is sent it again when its list says so, as Rust Rounds
 *   opens (`./sittings-offer`): only what this phone sent and its log or copy
 *   still holds. What the copy had no room for can't come back, nor what it
 *   held once the phone is paired anew, nor what another phone sent unless
 *   that phone still holds it: gone, its sittings stay readable here while the
 *   copy has them, and home lacks them. A phone so full that taking one back
 *   first lets the copy go loses it if closed between the two. The same
 *   version is told by its digest (`./sent`). Of one home had more of, what
 *   the phone lacked isn't read here until the copy goes. While home refuses something
 *   else of the lane's, the backlog goes on a run's worth each time the lane
 *   next has cause to run, not at once. Past the copy's room a sitting is at home alone,
 *   and a tutor's page says so. A phone unpaired, or paired with another home
 *   since, says some of what was played is at the home it had;
 *   paired with that home again, until its list is read as Rust Rounds opens,
 *   where nothing remembered here tells.
 */
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"
import { fingerprintOf } from "@some-ui/core-utils"
import { reportFailure, toIntentError } from "@some-ui/intent-kit"
import type { Played, RoundsStore, Session } from "@some-ui/rust-rounds"
import { playedCovers, sittingItem } from "@some-ui/rust-rounds"

import { movesSignal } from "@/lib/moves"
import { phoneRounds, rustRoundsDesk } from "@/lib/rust-rounds"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { homeLink, pairing } from "./index"
import { leaveOnAnswer } from "./leave-on-answer"
import { emptyLogReport, sentOutcome } from "./leetype-log"
import { adoptSittings } from "./round-log-copy"
import { refreshRoundsPlayed, roundsPlayedAtHome } from "./round-played-copy"
import { askSitting, heldSitting } from "./rust-kept"
import { forgetSittings, readSent, rememberSent } from "./sent"
import { heldIds, onVoiceHeld } from "./voice-held"

export type SittingPorts = {
  readonly store: Pick<RoundsStore, "settled" | "letGo">
  /** Whether home is known to hold this very version, under the pairing held now. */
  readonly homeHolds: (session: Session) => boolean
  /** Whether recording `id` is still on this phone, or on its way home. */
  readonly soundWaits: (id: string) => boolean
  /** What home says was played, as kept here. */
  readonly played: () => Played
  /** Puts them in the phone's copy of home's, under the pairing held now. */
  readonly adopt: (sessions: ReadonlyArray<Session>) => void
  /** Notes that some left for this home. */
  readonly noteLeft: () => void
}

/** Every recording a sitting names as its own. */
const soundsOf = ({ cards, fromMyDesk }: Session): ReadonlyArray<string> =>
  [...cards, ...fromMyDesk].flatMap(({ note }) => (note === null ? [] : [note]))

/**
 * Which sittings may leave, as above, by what `homeHolds` says; and whether
 * one only waits for home's answer of what was played to say what it does.
 */
export function leavable(
  ports: Pick<SittingPorts, "store" | "homeHolds" | "soundWaits" | "played">
): { readonly leaving: ReadonlyArray<Session>; readonly waits: boolean } {
  const held = ports.store
    .settled()
    .filter(
      (session) =>
        ports.homeHolds(session) && !soundsOf(session).some(ports.soundWaits)
    )
  if (held.length === 0) return { leaving: [], waits: false }
  const played = ports.played()
  const leaving = held.filter((session) => playedCovers(played, session))
  return { leaving, waits: leaving.length < held.length }
}

/** Lets go of every sitting that may leave. */
export function letGoSittings(ports: SittingPorts): void {
  const { store, adopt } = ports
  const { leaving } = leavable(ports)
  if (leaving.length === 0) return
  adopt(leaving)
  if (!store.letGo(leaving)) return
  // On the room that made, before the copy takes it: again, where the
  // phone had none for it until they left.
  ports.noteLeft()
  adopt(leaving)
}

/**
 * How many of those that may leave one run asks home for, the first logged
 * first: each is a write and a read, and the lanes after this one wait.
 */
export const ASKED_A_RUN = 20

/**
 * Sends some of the sittings that may leave once more, under `pairing`, and
 * lets go of those home gives back as they are, or going on from that: a home put back from an older
 * copy since it said it held one has it again first. Throws what `send` throws.
 */
export async function askThenLetGo(
  send: HomeCall,
  storage: KeyedStorage | null,
  under: string,
  /** The ports now, `homeHolds` by what is remembered; null once the pairing is another. */
  ports: () => SittingPorts | null
): Promise<HomeExchanged> {
  const now = ports()
  const asking = now === null ? [] : leavable(now).leaving.slice(0, ASKED_A_RUN)
  const report = emptyLogReport()
  const answered: Record<string, string> = {}
  try {
    for (const asked of asking) {
      // Each by itself, so a run cut short leaves one to go again, not all.
      await leaveOnAnswer({
        forget: () => {
          forgetSittings(storage, under, [asked.id])
        },
        send: (heard) =>
          askSitting(asked, send, report, (said) => {
            heard(asked.id, said)
            rememberSent(storage, readSent(storage, under), {
              roundLog: { [asked.id]: said },
            })
          }),
        stands: () => ports() !== null,
        letGo: (answers) => {
          Object.assign(answered, answers)
        },
      })
      if (report.forgotten || report.unreachable) break
    }
  } finally {
    // Together, however the run ended: the log is written once. One found
    // lost since it was answered for is forgotten (`./sittings-offer`), and
    // stays to go again: left, it would never be offered.
    const then = Object.keys(answered).length === 0 ? null : ports()
    if (then !== null)
      letGoSittings({
        ...then,
        homeHolds: (session) =>
          answered[session.id] === fingerprintOf(sittingItem(session).wire) &&
          then.homeHolds(session),
      })
  }
  return sentOutcome(report)
}

/**
 * The recordings on this phone that its notes' desk can't list, for a row
 * this build can't read (KS1); null until the desk's start has been read, and
 * until then no note is known to have left.
 */
let unlisted: ReadonlySet<string> | null = null
let isReading = false

/**
 * Reads them once, then looks again, asking home what was played if that is
 * all it waits for. A phone that couldn't is asked again at the next look.
 */
function readNotes(): void {
  if (unlisted !== null || isReading) return
  isReading = true
  const read = async (isRead: boolean): Promise<void> => {
    try {
      if (!isRead) return
      const stored = await rustRoundsDesk.stored()
      const listed = new Set(rustRoundsDesk.kept().map(({ id }) => id))
      unlisted = new Set(stored.filter((id) => !listed.has(id)))
    } catch (error) {
      reportFailure({
        port: "Rust Rounds: the notes on this phone",
        error: toIntentError(error),
      })
    } finally {
      isReading = false
    }
    if (unlisted === null) return
    // One asked already says it as it lands.
    if (hearing > 0) look()
    else lookAndHear()
  }
  rustRoundsDesk.whenRead((isRead) => void read(isRead))
}

/** The sittings' ports on this phone; null while no home is known. */
function phonePorts(): SittingPorts | null {
  const now = pairing()
  if (now.kind !== "paired") return null
  const sent = readSent(browserLocalStorage, now.id)
  const sounds = heldIds()
  readNotes()
  const onPhone = new Set(
    rustRoundsDesk.kept().flatMap(({ id, onHome }) => (onHome ? [] : [id]))
  )
  return {
    store: phoneRounds(),
    homeHolds: (session) => heldSitting(sent, session),
    soundWaits: (id) =>
      !sounds.has(id) && (unlisted?.has(id) !== false || onPhone.has(id)),
    played: roundsPlayedAtHome.heard,
    adopt: adoptSittings,
    noteLeft,
  }
}

/**
 * Notes that some left for the home paired with now, by what `./sent` tells:
 * as they leave, and at each start, should the app have been closed between.
 */
function noteLeft(): void {
  const now = pairing()
  if (now.kind !== "paired") return
  const { roundLog } = readSent(browserLocalStorage, now.id)
  phoneRounds().noteLeft(now.id, new Set(Object.keys(roundLog)))
}

/** Whether home has said, here, what was played: until then none may leave. */
const hasHeard = (played: Played): boolean =>
  played.missing.cards === null || played.missing.cards === "no-room"

const leavingMoves = movesSignal()
let mayLeave = ""

/** Which sittings may leave, for the lane: each move of it asks for a run. */
export const sittingsLeaving = {
  subscribe: leavingMoves.moves.subscribe,
  now: (): string => mayLeave,
}

/**
 * Looks again at which may leave; true when one waits only for home's answer
 * of what was played.
 */
function look(): boolean {
  const ports = phonePorts()
  const { leaving, waits } =
    ports === null ? { leaving: [], waits: false } : leavable(ports)
  const now = leaving.map(({ id }) => id).join()
  if (now !== mayLeave) {
    mayLeave = now
    leavingMoves.moved()
  }
  return waits
}

/** How many asks of what was played are out. */
let hearing = 0

/** Looks, and asks home once for what was played where one waits for that. */
function lookAndHear(): void {
  if (!look()) return
  hearing += 1
  void refreshRoundsPlayed().finally(() => {
    hearing -= 1
  })
}

/**
 * The lane's last step: some of the backlog asked for and let go, and what
 * is left of it, or came to be held in the run, asks for the next.
 */
export async function leaveSittings(
  send: HomeCall,
  under: string
): Promise<HomeExchanged> {
  const here = (): SittingPorts | null => {
    const now = pairing()
    return now.kind === "paired" && now.id === under ? phonePorts() : null
  }
  try {
    return await askThenLetGo(send, browserLocalStorage, under, here)
  } finally {
    lookAndHear()
  }
}

/**
 * Watched for as long as the app is open: at its start, as the pairing is
 * read or changes, and as home's word on a recording or on what was played
 * moves, which may leave is looked at again. Returns the stop.
 */
export function watchSittings(): () => void {
  let under: string | null = null
  const paired = (): void => {
    const now = pairing()
    const id = now.kind === "paired" ? now.id : null
    if (id === under) return
    under = id
    if (id !== null) noteLeft()
    lookAndHear()
  }
  paired()
  let heard = roundsPlayedAtHome.heard()
  // The link moves far more often than what home said, and each look reads
  // the whole log: only when it could let one go.
  const landed = (): void => {
    const now = roundsPlayedAtHome.heard()
    if (now === heard) return
    heard = now
    if (hasHeard(now)) look()
  }
  const stops = [
    homeLink().subscribe(paired),
    onVoiceHeld(() => {
      if (hasHeard(roundsPlayedAtHome.heard())) look()
    }),
    roundsPlayedAtHome.subscribe(landed),
  ]
  return (): void => {
    for (const stop of stops) stop()
  }
}
