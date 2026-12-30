/**
 * What Rust Rounds keeps that goes home for good (RR14, #2689;
 * paulgsc/server#763): each week sent, each paste kept, each sitting of
 * the card-era log and each ask of the routine (C2563; `@some-ui/rust-rounds`'
 * `keptGoing`), one PUT each
 * through `sendEach`, after the rounds in the Rust Rounds lane
 * (`./rust-rounds`). A week, a paste or an ask counts as home's once home's answer
 * carries it exactly as sent, a sitting once it reads back the same, or going on
 * from it on a phone put back from an older backup; each is
 * remembered under the pairing (`./sent`), so another home is sent all of it
 * again. A week's send is joined with home's draft of the week before it goes,
 * and counts as home's too once that draft holds all it says (`./week-sends`,
 * #4049). A refusal counts in the run and goes again with the next, as the
 * drain's log parts do. The phone lets go of nothing here: a sitting home
 * holds leaves by `./sittings-let-go`.
 */
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"
import {
  canonicalJson,
  fingerprintOf,
  inSteps,
  isRecord,
  jsonOf,
} from "@some-ui/core-utils"
import type {
  HomeDraft,
  KeptItem,
  Session,
  WeekSent,
} from "@some-ui/rust-rounds"
import {
  currentWeek,
  homeDraft,
  isEarlier,
  joinHomeDraft,
  keptGoing,
  readSentWeek,
  sendRounds,
  sittingItem,
  weekSendKey,
  weeksSent,
} from "@some-ui/rust-rounds"
import type { HomeHolds } from "@some-ui/voice-capture"
import { addStanding } from "@some-ui/voice-capture"

import { phoneRounds, phoneWeeks } from "@/lib/rust-rounds"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { homeLink, pairing } from "./index"
import type { EachSent, LogReport } from "./leetype-log"
import { emptyLogReport, sendEach, sentOutcome } from "./leetype-log"
import { sendRustSpans } from "./rust-spans"
import type { Sent } from "./sent"
import { homeHolds, readSent, rememberSent, sentUnder } from "./sent"
import { servesNow } from "./serves-now"
import { answerOrEnd } from "./shelf"
import { isLate, lateWord, notRead, toSettle } from "./week-late"
import type { WeekSends } from "./week-sends"
import { sendWeeks, settleWeeks } from "./week-sends"

/** Whether `sent` says home holds `item` as it is now. */
export const heldNow = (sent: Sent, item: KeptItem): boolean =>
  sent[item.kind][item.id] === fingerprintOf(item.wire)

/** Whether `sent` says home holds this very version of a sitting. */
export const heldSitting = (sent: Sent, session: Session): boolean =>
  heldNow(sent, sittingItem(session))

/**
 * Of each kind, how many home holds as they are now, and how many wait. The
 * sittings that left this phone for home (`./sittings-let-go`) count too.
 */
export function keptCounts(
  going: ReadonlyArray<KeptItem>,
  sent: Sent | null
): Record<"held" | "waiting", Record<KeptItem["kind"], number>> {
  const none = { rustWeeks: 0, rustPastes: 0, roundLog: 0, prompts: 0 }
  const counts = { held: { ...none }, waiting: { ...none } }
  for (const item of going) {
    // Its week has closed: it is counted with what home didn't take.
    if (item.kind === "rustWeeks" && isLate(sent, item.kind, item.wire))
      continue
    const isHeld = sent !== null && heldNow(sent, item)
    counts[isHeld ? "held" : "waiting"][item.kind] += 1
  }
  const here = new Set(
    going.flatMap(({ kind, id }) => (kind === "roundLog" ? [id] : []))
  )
  for (const id of Object.keys(sent?.roundLog ?? {}))
    if (!here.has(id)) counts.held.roundLog += 1
  return counts
}

/**
 * Whether home holds `sent`, one send of a week, as this phone last heard
 * under `pairing` (RR22): by its own key, or by the week alone, as a send
 * made before RR22 is remembered.
 */
export function holdsWeekSend(memory: Sent | null, sent: WeekSent): boolean {
  if (memory === null) return false
  const print = fingerprintOf(sent)
  return (
    memory.rustWeeks[weekSendKey(sent)] === print ||
    memory.rustWeeks[sent.week] === print
  )
}

/** `holdsWeekSend` under the pairing this phone holds now: the week's port. */
export const homeHoldsWeekSend = (sent: WeekSent): HomeHolds =>
  homeHolds(sentUnder(browserLocalStorage, pairing()), (memory) =>
    holdsWeekSend(memory, sent)
  )

/**
 * Calls `listener` each time the link changes, when what home holds of a
 * week's send may have: the week screens' `onHomeHolds`.
 */
export const onHomeHeard = (listener: () => void): (() => void) =>
  homeLink().subscribe(listener)

/** The key home's answer to a PUT holds the item under, where it echoes one. */
const ECHO = {
  rustPastes: "paste",
  prompts: "prompt",
} as const

const keyOf = (item: KeptItem): string => `${item.kind}/${item.id}`

/** How each but a week's send goes, and when home's answer says it holds it. */
const sentAs = (send: HomeCall, report: LogReport): EachSent<KeptItem> => ({
  path: (item) => item.path,
  body: (item) => item.wire,
  heldAs: async (
    item,
    text,
    body
  ): Promise<readonly [string, string] | null> => {
    if (item.kind === "roundLog") {
      const back = await answerOrEnd(send, report, "GET", item.path)
      if (back?.status !== 200) return null
      if (canonicalJson(jsonOf(back.body)) !== text) return null
    } else {
      const answer = jsonOf(body)
      if (!isRecord(answer) || item.kind === "rustWeeks") return null
      if (canonicalJson(answer[ECHO[item.kind]]) !== text) return null
    }
    return [keyOf(item), fingerprintOf(item.wire)]
  },
  // Home's log never goes back, so an earlier version is refused: a phone
  // itself put back has one, and home holds all there is in it.
  heldAlready: async (
    item,
    _text,
    call,
    into
  ): Promise<readonly [string, string] | null> => {
    if (item.kind !== "roundLog") return null
    const back = await answerOrEnd(call, into, "GET", item.path)
    return back?.status === 200 && isEarlier(item.wire, jsonOf(back.body))
      ? [keyOf(item), fingerprintOf(item.wire)]
      : null
  },
})

/**
 * Sends `sitting` again, held or not, by `sendEach`; `held` hears what
 * `./sent` knows it by once home gives it back as this phone has it, or going
 * on from that (LG2).
 */
export const askSitting = (
  sitting: Session,
  send: HomeCall,
  report: LogReport,
  held: (said: string) => void
): Promise<void> =>
  sendEach(
    [sittingItem(sitting)],
    sentAs(send, report),
    send,
    report,
    (_key, said) => {
      held(said)
    }
  )

/** What this kind of week says of its sends, `weeks` gathering what the run hears of them. */
function weekSends(
  storage: KeyedStorage | null,
  pairing: string,
  sent: Sent,
  weeks: Record<string, string>,
  serves: boolean
): WeekSends<WeekSent, HomeDraft> {
  const holds = (week: WeekSent): boolean =>
    weeks[weekSendKey(week)] === fingerprintOf(week) ||
    sent.rustWeeks[weekSendKey(week)] === fingerprintOf(week)
  return {
    path: (week) => `/rust-weeks/${encodeURIComponent(week)}`,
    draft: homeDraft,
    join: (draft, theirs, mine, held) =>
      joinHomeDraft(storage, draft, theirs, mine, held),
    read: readSentWeek,
    moments: ({ answers, opening, handOffs }) => [
      ...[...answers, ...(opening ?? [])].map((take) => take.recordedAt),
      ...(handOffs ?? []).flatMap(({ at, cameBack }) => [
        at,
        ...(cameBack === undefined ? [] : [cameBack.at]),
      ]),
    ],
    held: holds,
    hear: (week): void => {
      weeks[weekSendKey(week)] = fingerprintOf(week)
    },
    add: (stands, mine) => addStanding(weeksSent(storage), stands, mine),
    told: ({ opening: _opening, ...rest }) => rest,
    late: (week): void => {
      weeks[weekSendKey(week)] = lateWord(week)
    },
    unread: (week) => notRead(pairing, "rustWeeks", week),
    takesOver: serves,
  }
}

/**
 * Sends each item of `going` home does not hold as it is now (the module's
 * rules): the weeks first, each joined with home's draft of it
 * (`./week-sends`; `serves`, home serves this build), then the rest. Throws `HomeUnansweredError` when home
 * does not answer.
 */
export async function sendRustKept(
  send: HomeCall,
  going: ReadonlyArray<KeptItem>,
  storage: KeyedStorage | null,
  pairing: string,
  serves = servesNow() === "fits"
): Promise<HomeExchanged> {
  const sent = readSent(storage, pairing)
  const waiting = going.filter(
    (item) => item.kind !== "rustWeeks" && !heldNow(sent, item)
  )
  const report = emptyLogReport()
  const byKey = new Map(waiting.map((item) => [keyOf(item), item]))
  const held: Partial<Record<KeptItem["kind"], Record<string, string>>> = {}
  const weeks: Record<string, string> = {}
  const open = going.flatMap((item) =>
    item.kind === "rustWeeks" && !isLate(sent, "rustWeeks", item.wire)
      ? [item.wire]
      : []
  )
  const as = weekSends(storage, pairing, sent, weeks, serves)
  try {
    await sendWeeks(open, as, send, report)
    if (report.forgotten || report.unreachable) return sentOutcome(report)
    await sendEach(
      waiting,
      sentAs(send, report),
      send,
      report,
      (key, digest) => {
        const item = byKey.get(key)
        if (item !== undefined) (held[item.kind] ??= {})[item.id] = digest
      }
    )
  } finally {
    rememberSent(storage, sent, { ...held, rustWeeks: weeks })
  }
  return sentOutcome(report)
}

/**
 * Asks home of the weeks that closed with a send it isn't known to have
 * (`./week-late`): the lane's last step, so nothing it sends waits for them.
 */
export async function settleRustWeeks(
  send: HomeCall,
  storage: KeyedStorage | null,
  pairing: string,
  at = Date.now()
): Promise<HomeExchanged> {
  const sent = readSent(storage, pairing)
  const report = emptyLogReport()
  const weeks: Record<string, string> = {}
  try {
    await settleWeeks(
      toSettle(
        "rustWeeks",
        weeksSent(storage).list() ?? [],
        // One that waits for a home that serves this build is open all the same.
        keptGoing(storage, at, true).flatMap((item) =>
          item.kind === "rustWeeks" ? [item.wire] : []
        ),
        sent,
        (week) => holdsWeekSend(sent, week)
      ),
      weekSends(storage, pairing, sent, weeks, true),
      send,
      report
    )
  } finally {
    rememberSent(storage, sent, { rustWeeks: weeks })
  }
  return sentOutcome(report)
}

/**
 * The Rust Rounds lane's run (`./rust-rounds`): the rounds pasted here
 * (`sendRounds`), then what goes home for good, under `pairing`,
 * then the work tracker's spans (`./rust-spans`, RR26), once home serves
 * this build: a home before them has no route for them. None needs one
 * before it to have synced (STEP1, core-utils' `steps`): what home won't
 * take without another goes again with the next run.
 */
export async function exchangeRustRoundsLane(
  send: HomeCall,
  pairing: string
): Promise<HomeExchanged> {
  // Read once the rounds have had their turn, for both after.
  let serves = false
  return inSteps([
    (): Promise<HomeExchanged> => sendRounds(phoneRounds(), send),
    (): Promise<HomeExchanged> => {
      serves = servesNow() === "fits"
      return sendRustKept(
        send,
        keptGoing(browserLocalStorage, Date.now(), serves),
        browserLocalStorage,
        pairing
      )
    },
    async (): Promise<HomeExchanged> => {
      if (!serves) return { kind: "synced" }
      const week = currentWeek(phoneWeeks().held().weeks, Date.now())
      return sendRustSpans(
        send,
        browserLocalStorage,
        pairing,
        week?.week.id ?? null
      )
    },
  ])
}
