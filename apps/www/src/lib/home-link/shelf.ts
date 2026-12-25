/**
 * The shelf part of the one drain (`./drain`, LA15): what this phone kept,
 * copied to the paired home's shelf (paulgsc/server `handlers/shelf.rs`),
 * one PUT per item (LA8). Once home lists an item, the phone keeps it only in
 * its cache of home's (`lib/shelf-home/settle`). What the owner removed by hand goes before
 * it (`./shelf-removals`), and what home holds is read back by the shelf
 * itself (`lib/shelf-home`).
 *
 * Home's answers are counted, never retried: a full shelf (`409`) and a
 * refused item (`422`) are counted and the send goes on; a `401` (home no
 * longer knows this phone), home being busy (`429`) or no answer ends it
 * there. Stop, or the app
 * going to the background, ends it before the next item.
 */
import type { HomeAnswer, HomeCall, HomeExchanged } from "@some-ui/core-utils"
import { readAs } from "@some-ui/core-utils"
import { z } from "zod"

import { stringFieldOf } from "@/lib/device-backend/common"
import type { Kept } from "@/lib/device-backend/handlers/shelf"

import { unanswered } from "./settle"

/**
 * A shelf send found no answer from home, or home busy (`unreachable`).
 * Not `home-sync`'s `HomeUnreachableError`, which is the lessons sync's.
 */
export class HomeUnansweredError extends Error {
  constructor() {
    super("home did not answer the shelf send")
    this.name = "HomeUnansweredError"
  }
}

/** How a send ended early, as the shelf's and LeetType's reports say it. */
export type EndedReport = {
  /** Home answered `401`: it no longer knows this phone. */
  forgotten: boolean
  /** A request got no answer, or home was busy; nothing after it was sent. */
  unreachable: boolean
}

/** How a send ended the run, when home did not answer it as asked: said or thrown. */
export function endedPart(report: EndedReport): HomeExchanged | null {
  if (report.forgotten) return { kind: "forgotten" }
  if (report.unreachable) throw new HomeUnansweredError()
  return null
}

/**
 * `ask`'s answer, or null once the send is over: no answer, home busy
 * (`429`) or a `401`, each said in `report`. A fault on this phone is
 * thrown as it came.
 */
export async function answered(
  report: EndedReport,
  ask: () => Promise<HomeAnswer>
): Promise<HomeAnswer | null> {
  let answer: HomeAnswer
  try {
    answer = await ask()
  } catch (error) {
    if (!unanswered(error)) throw error
    report.unreachable = true
    return null
  }
  if (answer.status === 401) report.forgotten = true
  else if (answer.status === 429) report.unreachable = true
  else return answer
  return null
}

/** `send`'s answer to a `GET` or a `PUT`, as `answered` reads it. */
export const answerOrEnd = (
  send: HomeCall,
  report: EndedReport,
  method: "GET" | "PUT",
  path: string,
  body?: string
): Promise<HomeAnswer | null> =>
  answered(report, () => send(method, path, body))

/** A shelf's list on home (`GET /shelf/:activity`). */
const LIST = z.object({
  items: z.array(
    z.object({ key: z.string(), contentHash: z.string(), savedAt: z.string() })
  ),
})

/** What home's shelf for `activity` lists, or null with no list to read: `report` says when that ended the send. */
export async function listOnHome(
  send: HomeCall,
  report: EndedReport,
  activity: string
): Promise<z.infer<typeof LIST>["items"] | null> {
  const answer = await answerOrEnd(send, report, "GET", `/shelf/${activity}`)
  if (answer?.status !== 200) return null
  return readAs(LIST, answer.body)?.items ?? null
}

/**
 * Of `going`, those that may be PUT without taking the place of something
 * else another phone keeps on home under the same name (HS3): home holds
 * nothing under it, or the same bytes. The others stay on this phone, shown
 * as its own (`report.nameTaken`), and go once the name is free. With no
 * list to read, none go. LeetType's, which no phone removes or lists, go.
 */
export async function withoutReplacing(
  going: ReadonlyArray<Kept>,
  digests: Readonly<Record<string, string>>,
  send: HomeCall,
  report: SendReport
): Promise<ReadonlyArray<Kept>> {
  const shared = going.filter((item) => item.activity === "topik")
  if (shared.length === 0) return going
  const rest = going.filter((item) => item.activity !== "topik")
  const list = await listOnHome(send, report, "topik")
  if (list === null) {
    if (report.forgotten || report.unreachable) return []
    report.other += shared.length
    return rest
  }
  const there = new Map(list.map((item) => [item.key, item.contentHash]))
  const free = shared.filter((item) => {
    const held = there.get(item.key)
    return (
      held === undefined || held === digests[`topik/${item.key}`].split(" ")[0]
    )
  })
  report.nameTaken = shared.length - free.length
  return [...free, ...rest]
}

/** How a send went, item by item; filled as it goes, so a stop keeps it. */
export type SendReport = EndedReport & {
  sent: number
  kept: number
  replaced: number
  unchanged: number
  /** Activities whose shelf on home was full, and how many did not fit. */
  full: Map<string, number>
  refused: number
  /** Kept here, home holding something else of another phone's under the name. */
  nameTaken: number
  other: number
}

export function emptyReport(): SendReport {
  return {
    sent: 0,
    kept: 0,
    replaced: 0,
    unchanged: 0,
    full: new Map(),
    refused: 0,
    nameTaken: 0,
    other: 0,
    forgotten: false,
    unreachable: false,
  }
}

/**
 * PUTs `items` through `send`, once each, into `report`; `heard` hears each
 * item home answered for with its copy (`held`) or refused (`refused`).
 */
export async function sendKept(
  items: ReadonlyArray<Kept>,
  send: HomeCall,
  report: SendReport,
  heard: (item: Kept, answer: "held" | "refused") => void = () => undefined
): Promise<void> {
  for (const item of items) {
    const answer = await answerOrEnd(
      send,
      report,
      "PUT",
      `/shelf/${item.activity}/${encodeURIComponent(item.key)}`,
      item.body
    )
    if (answer === null) return
    const { status, body } = answer
    if (status === 409) {
      report.full.set(item.activity, (report.full.get(item.activity) ?? 0) + 1)
      continue
    }
    if (status === 422) {
      report.refused += 1
      heard(item, "refused")
      continue
    }
    const change = status === 200 ? stringFieldOf(body, "change") : null
    if (change === "kept") report.kept += 1
    else if (change === "replaced") report.replaced += 1
    else if (change === "unchanged") report.unchanged += 1
    else {
      report.other += 1
      continue
    }
    report.sent += 1
    heard(item, "held")
  }
}
