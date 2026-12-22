import type { HomeRead } from "@some-ui/core-utils"

import type { HomeFileRead } from "."

type NotRead = Exclude<HomeRead<never>["kind"], "read">
type FileNotRead = Exclude<HomeFileRead["kind"], "read">

/**
 * What the picker's "From home" list says, in the person's terms: what is
 * kept where, never the machinery behind it (`./index.test.ts`).
 */
export const HOME_FILES_WORDS = {
  heading: "From home",
  look: "See what home has",
  lookAgain: "Look again",
  looking: "Looking at what home has…",
  /** Home's list is its newest, so these speak of the list alone. */
  none: "Home listed no sessions for LeetType.",
  allHere: "Every session home listed is on this phone.",
  inOrder: "In order",
  newest: "Newest",
  place: (thread: number, nth: number): string =>
    `Thread ${String(thread)}, session ${String(nth)}`,
  keep: "Keep on this phone",
  keepNamed: (title: string): string => `Keep ${title} on this phone`,
  keeping: (n: number): string =>
    n === 1
      ? "Keeping it on this phone…"
      : `Keeping ${String(n)} on this phone…`,
  kept: (n: number): string =>
    n === 0
      ? "None of them was kept on this phone."
      : n === 1
        ? "Kept 1 session on this phone. It plays offline."
        : `Kept ${String(n)} sessions on this phone. They play offline.`,
  /** The sessions tapped one by one and still coming. */
  getting: (titles: ReadonlyArray<string>): string =>
    titles.length === 1
      ? `Getting ${titles[0] ?? ""} from home…`
      : `Getting ${String(titles.length)} sessions from home…`,
  keptOne: (title: string): string =>
    `Kept ${title} on this phone. It plays offline.`,
  alreadyHere: (title: string): string => `${title} is already on this phone.`,
  noRoom: (title: string): string =>
    `${title} wasn't kept: this phone is full.`,
  moreLeft: (n: number): string =>
    n === 1 ? "1 more wasn't kept." : `${String(n)} more weren't kept.`,
  /** Why home's list didn't come; what is on the phone still plays. */
  notListed: {
    unpaired: "This phone isn't paired with home.",
    away: "Home didn't answer. What is on this phone still plays.",
    busy: "This phone was busy with home. Look again in a moment.",
    older:
      "Home runs an older version that has no sessions for LeetType. Update it to see them here.",
    unreadable: "Home answered with something this phone can't read.",
  } satisfies Record<NotRead, string>,
  /** Why one session didn't come from home. */
  notRead: {
    unpaired: (title: string): string =>
      `${title} wasn't kept: this phone isn't paired with home.`,
    away: (title: string): string =>
      `${title} wasn't kept: home didn't answer. Try again on the home network.`,
    busy: (title: string): string =>
      `${title} wasn't kept: it couldn't be asked for just now. Try again in a moment.`,
    gone: (title: string): string =>
      `${title} wasn't kept: home no longer has it.`,
    unreadable: (title: string): string =>
      `${title} wasn't kept: home answered with something this phone can't read.`,
  } satisfies Record<FileNotRead, (title: string) => string>,
} as const
