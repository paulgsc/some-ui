/**
 * What Rust Rounds keeps that goes home for good (RR14, #2689;
 * paulgsc/server#763): each week sent, each paste kept, each sitting of
 * the card-era log and each ask of the routine (C2563; `@some-ui/rust-rounds`'
 * `keptGoing`), one PUT each
 * through `sendEach`, after the rounds and the weeks in the Rust Rounds lane
 * (`./rust-rounds`). A week, a paste or an ask counts as home's once home's answer
 * carries it exactly as sent, a sitting once it reads back the same; each is
 * remembered under the pairing (`./sent`), so another home is sent all of it
 * again. A week's send is joined with home's draft of the week before it goes,
 * and counts as home's too once that draft holds all it says (`./week-sends`,
 * #4049). A refusal counts in the run and goes again with the next, as the
 * drain's log parts do. Then, whatever home took or refused, the audio of each
 * week's take home says it keeps leaves this phone (`./week-audio`, IA1).
 */
import type { HomeCall, HomeExchanged, KeyedStorage } from "@some-ui/core-utils"
import { canonicalJson, isRecord, jsonOf } from "@some-ui/core-utils"
import type { HomeDraft, KeptItem, WeekSent } from "@some-ui/rust-rounds"
import {
  currentWeek,
  exchangeRustRounds,
  homeDraft,
  joinHomeDraft,
  keptGoing,
  readSentWeek,
  weekSendKey,
  weeksSent,
} from "@some-ui/rust-rounds"
import type { HomeHolds } from "@some-ui/voice-capture"
import { addStanding } from "@some-ui/voice-capture"

import { phoneRounds, phoneWeeks } from "@/lib/rust-rounds"
import { browserLocalStorage } from "@/lib/tenant/storage"

import { homeLink, pairing } from "./index"
import type { EachSent } from "./leetype-log"
import { emptyLogReport, sendEach, sentOutcome } from "./leetype-log"
import { letGoRustWeek } from "./phone-week-audio"
import { sendRustSpans } from "./rust-spans"
import type { Sent } from "./sent"
import {
  fingerprintOf,
  homeHolds,
  readSent,
  rememberSent,
  sentUnder,
} from "./sent"
import { servesNow } from "./serves-now"
import { answerOrEnd } from "./shelf"
import { sendWeeks } from "./week-sends"

/** Whether `sent` says home holds `item` as it is now. */
const heldNow = (sent: Sent, item: KeptItem): boolean =>
  sent[item.kind][item.id] === fingerprintOf(item.wire)

/** Of each kind, how many home holds as they are now, and how many wait. */
export function keptCounts(
  going: ReadonlyArray<KeptItem>,
  sent: Sent | null
): Record<KeptItem["kind"], number> & { waiting: number } {
  const counts = {
    rustWeeks: 0,
    rustPastes: 0,
    roundLog: 0,
    prompts: 0,
    waiting: 0,
  }
  for (const item of going) {
    if (sent !== null && heldNow(sent, item)) counts[item.kind] += 1
    else counts.waiting += 1
  }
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

/**
 * Sends each item of `going` home does not hold as it is now (the module's
 * rules): the weeks first, each joined with home's draft of it
 * (`./week-sends`), then the rest. Throws `HomeUnansweredError` when home
 * does not answer.
 */
export async function sendRustKept(
  send: HomeCall,
  going: ReadonlyArray<KeptItem>,
  storage: KeyedStorage | null,
  pairing: string
): Promise<HomeExchanged> {
  const sent = readSent(storage, pairing)
  const waiting = going.filter(
    (item) => item.kind !== "rustWeeks" && !heldNow(sent, item)
  )
  const report = emptyLogReport()
  const keyOf = (item: KeptItem): string => `${item.kind}/${item.id}`
  const byKey = new Map(waiting.map((item) => [keyOf(item), item]))
  const held: Partial<Record<KeptItem["kind"], Record<string, string>>> = {}
  const each: EachSent<KeptItem> = {
    path: (item) => item.path,
    body: (item) => item.wire,
    heldAs: async (item, text, body) => {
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
  }
  const weeks: Record<string, string> = {}
  const holds = (week: WeekSent): boolean =>
    weeks[weekSendKey(week)] === fingerprintOf(week) ||
    sent.rustWeeks[weekSendKey(week)] === fingerprintOf(week)
  try {
    await sendWeeks<WeekSent, HomeDraft>(
      going.flatMap((item) => (item.kind === "rustWeeks" ? [item.wire] : [])),
      {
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
        hear: (week) => {
          weeks[weekSendKey(week)] = fingerprintOf(week)
        },
        add: (stands, mine) => addStanding(weeksSent(storage), stands, mine),
      },
      send,
      report
    )
    if (report.forgotten || report.unreachable) return sentOutcome(report)
    await sendEach(waiting, each, send, report, (key, digest) => {
      const item = byKey.get(key)
      if (item !== undefined) (held[item.kind] ??= {})[item.id] = digest
    })
  } finally {
    rememberSent(storage, sent, { ...held, rustWeeks: weeks })
  }
  return sentOutcome(report)
}

/**
 * The rounds and the weeks (`exchangeRustRounds`), then, once they are
 * synced, what goes home for good, under `pairing`.
 */
async function exchangeRecords(
  send: HomeCall,
  pairing: string
): Promise<HomeExchanged> {
  const done = await exchangeRustRounds(phoneRounds(), phoneWeeks(), send)
  if (done.kind !== "synced") return done
  return sendRustKept(
    send,
    keptGoing(browserLocalStorage, Date.now(), servesNow() === "fits"),
    browserLocalStorage,
    pairing
  )
}

/**
 * The Rust Rounds lane's run (`./rust-rounds`): its records
 * (`exchangeRecords`); then, unless home no longer knows this phone or
 * stopped answering, the audio of each week's take home says it keeps leaves this phone
 * (`./week-audio`, IA1), so one record home refuses at every run holds back
 * no recording; then, once the records are synced, the work tracker's spans
 * (`./rust-spans`, RR26), once home serves this build: a home before them has
 * no route for them.
 */
export async function exchangeRustRoundsLane(
  send: HomeCall,
  pairing: string
): Promise<HomeExchanged> {
  const done = await exchangeRecords(send, pairing)
  if (done.kind !== "forgotten") await letGoRustWeek(send, pairing)
  if (done.kind !== "synced" || servesNow() !== "fits") return done
  const week = currentWeek(phoneWeeks().held().weeks, Date.now())
  return sendRustSpans(
    send,
    browserLocalStorage,
    pairing,
    week?.week.id ?? null
  )
}
