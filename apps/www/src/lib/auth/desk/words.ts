/**
 * What the lan web's Settings › Account › Your desk says (RR43), in the
 * person's terms. `./__tests__/desk.test.ts` holds that no line names the
 * machinery.
 */
import type { DeskSaid } from "./runtime"

export const DESK = {
  heading: "Your desk",
  lead: "The computer where you work Rust Rounds' exercises. Paired, it brings each week from home and tells home how long you worked on an exercise and whether its program ran clean. It can read your weeks and add that time, and nothing else.",
  /** Beside Unpair, once there is a pairing to end. */
  risk: "An exercise's program runs as you there, so it could use the pairing too. Unpair it if one ever does something you didn't expect.",
  unread: "Home didn't say whether your desk is paired.",
  tryAgain: "Try again",
  unpaired: "No desk is paired.",
  paired: (expiresAt: number): string =>
    `Paired until ${new Date(expiresAt).toLocaleDateString([], { month: "short", day: "numeric" })}, and longer each day it's used.`,
  pair: "Pair your desk",
  pairAgain: "Pair again",
  newCode: "Get a new code",
  gettingCode: "Getting a code...",
  codeFor: "Code for your desk",
  /** Around the command: "At your desk, run `reading pair`, then type the code." */
  onTheDesk: "At your desk, run",
  thenType: "then type the code.",
  command: "reading pair",
  replaces: "This desk takes the place of any paired before.",
  typed: "I typed it",
  checking: "Asking home...",
  unpair: "Unpair",
  unpairing: "Unpairing...",
  confirm:
    "Unpair your desk? Work it hasn't told home of stays there, and goes once you pair it again.",
  confirmYes: "Yes, unpair it",
  confirmNo: "Keep it paired",
} as const

export const DESK_SAID: Readonly<Record<DeskSaid, string>> = {
  noCode: "Home gave no code. Try again.",
  unpaired: "Your desk is unpaired. Home keeps the work it told.",
  notUnpaired: "Your desk is still paired. Try again.",
  askTheDesk:
    "Home has a desk paired. Your desk says whether it took this code.",
  notYet:
    "Home has no desk paired yet. Check the code at your desk, or get a new one.",
}
