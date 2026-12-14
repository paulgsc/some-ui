/**
 * Settings' wake alarm switch (Clock epic #3703, C2254) as a closed state:
 * read from the phone, then shown, and while a turn is under way, turning.
 * Pure; `lib/clock/alarm-phone` steps it with what the phone answers.
 */
import { assertNever } from "@some-ui/core-utils"

export type AlarmSwitch =
  | { readonly at: "reading" }
  /** The phone couldn't say: an app without the switch, or a failed read. */
  | { readonly at: "unread"; readonly problem: string }
  | {
      readonly at: "shown" | "turning"
      readonly on: boolean
      /** When a send with the app closed last reached home, epoch ms, or null before one. */
      readonly sentClosedAt: number | null
      /** What went wrong last, in the owner's words, or null. */
      readonly problem: string | null
    }

export type SwitchEvent =
  | {
      readonly type: "read"
      readonly on: boolean
      readonly sentClosedAt: number | null
    }
  | { readonly type: "turn" }
  | { readonly type: "turned"; readonly on: boolean }
  | { readonly type: "failed"; readonly problem: string }

export const SWITCH_START: AlarmSwitch = { at: "reading" }

export function stepSwitch(s: AlarmSwitch, event: SwitchEvent): AlarmSwitch {
  switch (event.type) {
    case "read": {
      // A turn under way holds: its answer is newer than any read.
      return s.at === "turning"
        ? s
        : {
            at: "shown",
            on: event.on,
            sentClosedAt: event.sentClosedAt,
            problem: null,
          }
    }
    case "turn": {
      return s.at === "shown" ? { ...s, at: "turning", problem: null } : s
    }
    case "turned": {
      return s.at === "turning" ? { ...s, at: "shown", on: event.on } : s
    }
    case "failed": {
      return s.at === "reading" || s.at === "unread"
        ? { at: "unread", problem: event.problem }
        : { ...s, at: "shown", problem: event.problem }
    }
    default: {
      return assertNever(event)
    }
  }
}
