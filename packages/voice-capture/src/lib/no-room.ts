/**
 * Why a phone's list at its cap keeps nothing new (#4198). At its cap a list
 * makes room by letting go what home holds, so whether it can turns on what
 * home holds, which the phone doesn't know until it has read which home it is
 * paired with. That third answer is its own member, so no screen says home
 * hasn't what is on the phone while it is only not known yet (PO1, www's
 * `lib/home-link/__tests__/parked-asks.test.ts`).
 */
import type { HomeHolds } from "./bundle-store"

/**
 * `untilHome`: home holds too few of what is kept here for one to leave.
 * `checking`: whether it does isn't known yet, and it may hold enough.
 */
export type NoRoom = "untilHome" | "checking"

/**
 * Why nothing new is kept, or null while there is room or it can be made.
 * `makesRoom` is the list's own rule, asked whether room can be made with
 * those `leaves` lets go; `atHome` is what the phone knows home holds.
 * Nothing leaves on an answer not known yet: `checking` is no room too.
 */
export function noRoomWhile<T>(
  makesRoom: (leaves: (item: T) => boolean) => boolean,
  atHome: (item: T) => HomeHolds
): NoRoom | null {
  if (makesRoom((item) => atHome(item) === "held")) return null
  return makesRoom((item) => atHome(item) !== "notHeld")
    ? "checking"
    : "untilHome"
}
