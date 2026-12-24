/**
 * Home's record of each move of a Studio take along the conveyor
 * (CONVEYOR1, #2873; paulgsc/server `studio_take_move`):
 * `POST /voice-notes/:id/station`, one per move owed, take by take, each take's oldest first, naming
 * the take's newest move number it was made from (`seq`), over
 * the voice lane's `send` (`./voice-run`'s `sendVoice`), so this module
 * makes no request of its own. It sends where the take was moved from and
 * to, when, its labels when they change and a comment, and nothing else of
 * the phone's. Home keeps each move as its own row and never rewrites one.
 * Its answers:
 *
 * - `200` carrying the take back at the station moved to, `moved`, or
 *   `unchanged` for a move it already holds (one sent again): held;
 * - `409`, the take no longer stands where the move was made from: home is
 *   asked once for the take's station and history
 *   (`GET /voice-notes/:id/station`). A move it holds (one kept before,
 *   whose answer this phone never kept, then moved on from) is held; any
 *   other is dropped as stale, with where home says the take is, and said
 *   on the take's row; the phone's later moves of the take go with it
 *   (`lib/take-conveyor`), and are not sent. A read home can't answer
 *   leaves the move owed, and a `401` there as below;
 * - `422` naming only `at`, a move dated past home's clock (a phone clock
 *   running ahead): still owed, with the take's later moves, until home's
 *   clock catches up;
 * - any other `422`, a move home won't take as it is: refused for good,
 *   said to the native log;
 * - `404` as home's JSON error: home keeps no such take on the conveyor
 *   (let go, an idea's answer, or none of this phone's owner): dropped as
 *   off the conveyor, with the take's later moves. Nothing on the phone
 *   makes a move yet; the conveyor page (CONVEYOR2, #2874) must offer moves
 *   only on rows home names a station for, so that this never drops a move
 *   of a take home doesn't hold yet;
 * - `404` in plain words, a home without the conveyor's routes: every move
 *   stays owed and the run asks no more of them, said to the native log
 *   once a launch;
 * - `401`: home no longer knows this phone, and the run ends there;
 * - anything else leaves the take's moves owed, sent last the next time, and
 *   the other takes' go (ITEM1, core-utils' `each-in-turn`).
 */
import type { HomeCall, HomeExchanged, ItemEnd } from "@some-ui/core-utils"
import {
  createTurns,
  eachInTurn,
  FORGOTTEN_HERE,
  isRecord,
  jsonOf,
  PASSED,
  unexpectedOf,
  WENT,
} from "@some-ui/core-utils"

import type { StationMove, There } from "@/lib/take-conveyor/model"
import { isTakeStation } from "@/lib/take-conveyor/model"
import type { StationsPort } from "@/lib/take-conveyor/runtime"

import { untakenTold } from "./keyed-send"

/** The move's request, as home takes it: the take's id in the path. */
export const stationPath = (move: StationMove): string =>
  `/voice-notes/${encodeURIComponent(move.take)}/station`

/** The move's body: from, to, when, and what rides along. */
export const stationBody = (move: StationMove): string =>
  JSON.stringify({
    from: move.from,
    to: move.to,
    at: move.at,
    seq: move.seq,
    ...(move.labels === null ? {} : { labels: move.labels }),
    ...(move.comment === null ? {} : { comment: move.comment }),
  })

/** Whether a `200`'s body carries the take back where the move put it. */
function carriesBack(body: string, move: StationMove): boolean {
  const answer = jsonOf(body)
  if (!isRecord(answer) || !isRecord(answer.take)) return false
  return (
    (answer.change === "moved" || answer.change === "unchanged") &&
    answer.take.id === move.take &&
    answer.take.station === move.to
  )
}

/** The same instant, however each writes it. */
const sameAt = (a: unknown, b: string): boolean =>
  typeof a === "string" && new Date(a).getTime() === new Date(b).getTime()

/** What home's read of a take says: where it is, and whether it holds `move`. */
function readStation(
  body: string,
  move: StationMove
): { readonly there: There | null; readonly holds: boolean } | null {
  const answer = jsonOf(body)
  if (!isRecord(answer) || !Array.isArray(answer.history)) return null
  const holds = answer.history.some(
    (row) =>
      isRecord(row) &&
      row.seq === move.seq + 1 &&
      row.from === move.from &&
      row.to === move.to &&
      sameAt(row.at, move.at)
  )
  const { station, seq } = answer
  return {
    there:
      isTakeStation(station) &&
      typeof seq === "number" &&
      Number.isInteger(seq) &&
      seq >= 0
        ? { station, seq }
        : null,
    holds,
  }
}

/**
 * After a `409`: home's word on the take. Held when its history holds the
 * move; stale, with where the take is, when home reads it back (or holds no
 * such take now); and otherwise the move is still owed, so
 * the next run asks again, since a `409` repeats.
 */
async function afterConflict(
  move: StationMove,
  send: HomeCall
): Promise<
  | { readonly kind: "held" }
  | { readonly kind: "off" }
  | { readonly kind: "stale"; readonly there: There | null }
  | { readonly kind: "ended"; readonly end: ItemEnd }
> {
  const read = await send("GET", stationPath(move))
  if (read.status === 404 && fromHome(read.body)) return { kind: "off" }
  if (read.status === 401) {
    return { kind: "ended", end: FORGOTTEN_HERE }
  }
  const station = read.status === 200 ? readStation(read.body, move) : null
  if (station === null) {
    return {
      kind: "ended",
      end: unexpectedOf("a read of a Studio take", read.status),
    }
  }
  return station.holds
    ? { kind: "held" }
    : { kind: "stale", there: station.there }
}

/**
 * Whether a `404` is home's own word that it keeps no such take on the
 * conveyor (its JSON error), rather than a home that lacks the route
 * (plain words; `./runtime` asks home what it serves then).
 */
const fromHome = (body: string): boolean => body.trimStart().startsWith("{")

/**
 * Whether a `422` refuses only when the move was made (`details.at`): home
 * takes no move dated past its own clock, so it is a phone clock running
 * ahead, which time mends.
 */
function onlyWhen(body: string): boolean {
  const answer = jsonOf(body)
  if (!isRecord(answer) || !isRecord(answer.error)) return false
  const { details } = answer.error
  return isRecord(details) && Object.keys(details).join() === "at"
}

/** Home not taking a move, said to the native log. */
const untaken = untakenTold("Studio takes (where each is, to home)", {
  unkept:
    "Home didn't find a take moved on this phone, or keeps no conveyor yet, so the move is sent again next time.",
  refused:
    "Home didn't take a move of a Studio take, so the take shows where it was before.",
})

/** Whose turn it is among the takes with a move owed. */
const turns = createTurns(Infinity)

/** Sends each move owed, take by take, those home failed at last, and says how the exchange ended. */
export function sendStationMoves(
  port: StationsPort,
  send: HomeCall
): Promise<HomeExchanged> {
  // By its take: one whose move stays owed this run sends none of its later
  // ones, which were made from where that one would have put it.
  return eachInTurn(
    turns,
    port.due(),
    ({ take }) => take,
    async (move): Promise<ItemEnd> => {
      // An earlier answer this run may have settled it (`lib/take-conveyor`).
      if (!port.due().some((due) => due.move === move.move)) return PASSED
      const answer = await send("POST", stationPath(move), stationBody(move))
      if (answer.status === 200 && carriesBack(answer.body, move)) {
        port.answered(move.move, { kind: "held" })
        return WENT
      }
      if (answer.status === 401) return FORGOTTEN_HERE
      if (answer.status === 404 && fromHome(answer.body)) {
        port.answered(move.move, { kind: "off" })
        return PASSED
      }
      if (answer.status === 404) {
        // A home without the route answers every move so: ask nothing more.
        untaken(move.move, 404)
        return { kind: "ends", ended: { kind: "synced" } }
      }
      if (answer.status === 409) {
        const after = await afterConflict(move, send)
        if (after.kind === "ended") return after.end
        port.answered(move.move, after)
        return PASSED
      }
      // A phone clock ahead of home's: the move goes once home's catches up.
      if (answer.status === 422 && onlyWhen(answer.body)) {
        return { kind: "waits" }
      }
      if (answer.status === 422) {
        port.answered(move.move, { kind: "refused" })
        untaken(move.move, 422)
        return PASSED
      }
      return unexpectedOf("a move of a Studio take", answer.status)
    }
  )
}
