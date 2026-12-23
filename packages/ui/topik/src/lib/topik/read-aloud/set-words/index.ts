/**
 * Every word a set's coming in says over the screen (#3983, C2415, C2416),
 * and the list of sets home keeps that left this phone (KH4): what was added, which sets left the phone and why, whose pace went, and
 * why nothing was added. Pure, and the one place those words live, so they
 * stay in the person's terms: what is kept where. No cache, cap, id or
 * storage term reaches the screen (`index.test.ts`).
 */

import { counted } from "@some-ui/core-utils"
import type { NoRoom } from "@some-ui/voice-capture"

/** One set's coming in, as the note says it. */
export type SetsAdded = {
  /** The titles of the sets added, in the order picked. */
  readonly titles: ReadonlyArray<string>
  /** Lines of them that couldn't be read. */
  readonly unread: number
  /** Titles of the oldest sets home holds that left to make room. */
  readonly room: ReadonlyArray<string>
  /** Titles of sets an older build archived that home holds, which left. */
  readonly setAside: ReadonlyArray<string>
  /** Words a set picked again dropped or changed, that had a pace. */
  readonly pacesGone: number
}

const leftToMakeRoom = (room: ReadonlyArray<string>): string =>
  room.length === 0
    ? ""
    : room.length === 1
      ? ` To make room, "${room[0] ?? ""}" left this phone.`
      : ` To make room, ${counted(room.length, "older word set")} left this phone.`

const archivedLeft = (setAside: ReadonlyArray<string>): string =>
  setAside.length === 0
    ? ""
    : setAside.length === 1
      ? ` "${setAside[0] ?? ""}", which you'd archived, left this phone.`
      : ` ${counted(setAside.length, "word set")} you'd archived left this phone.`

const paceGone = (n: number): string =>
  n === 0
    ? ""
    : n === 1
      ? " The set you picked again dropped or changed one word you'd read, so its pace is gone."
      : ` The set you picked again dropped or changed ${String(n)} words you'd read, so their pace is gone.`

export const SET_WORDS = {
  /** Sets came in. */
  added: ({ titles, unread, room, setAside, pacesGone }: SetsAdded): string => {
    const left = room.length + setAside.length
    const one = left === 1
    return [
      `Added ${titles.map((title) => `"${title}"`).join(" and ")}.`,
      unread > 0 ? ` ${counted(unread, "line")} couldn't be read.` : "",
      leftToMakeRoom(room),
      archivedLeft(setAside),
      left === 0
        ? ""
        : ` Home has a copy of ${one ? "it" : "each"}, and your counts and the pace of ${one ? "its" : "their"} words stay on this phone.`,
      paceGone(pacesGone),
    ].join("")
  },
  /** Nothing came in: home holds too few of the sets that could leave, or that isn't known yet. */
  noRoom: {
    untilHome: (limit: number): string =>
      `This phone keeps ${String(limit)} word sets, and home doesn't have the latest copy yet of enough of the ones you aren't opening now to let some go, so nothing was added. Once home has the latest copies of more of them, adding sets lets the oldest of those leave to make room.`,
    checking: (limit: number): string =>
      `This phone keeps ${String(limit)} word sets and was still checking which of them home has, so nothing was added. Try again in a moment.`,
  } satisfies Readonly<Record<NoRoom, (limit: number) => string>>,
  /** Nothing came in: the phone couldn't keep the change. */
  notKept: "This phone couldn't keep that just now, so nothing was added.",
  /** The sets home keeps that left this phone (KH4): their heading. */
  keptOnHome: "Kept on home",
  /** Under it. */
  keptOnHomeDetail:
    "Word sets that left this phone to make room. Opening one brings it back here.",
  /** The mark on a card whose sets are on this phone (KH5). */
  onThisPhone: "On this phone",
  /** The readout of how near the phone is to keeping no more (KH5). */
  onPhone: (n: number, limit: number): string =>
    `${String(n)} of ${String(limit)} word sets on this phone`,
  /** Away from home, over the list (KH5). */
  away: "Away from home. The word sets listed here are the ones this phone holds.",
} as const
