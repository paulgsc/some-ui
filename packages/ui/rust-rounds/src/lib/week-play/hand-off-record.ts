/**
 * What a week keeps of its hand-offs to a chat (RR35, #4057, C2581): each
 * thing said, appended on this phone (`./store`'s `weekHandOffs`), and each
 * hand-off as it goes home with the week sent (`./spec`'s `handOffs`). Its
 * own module so the store and the runtime (`./hand-off`) both read it.
 */
import type { CameBack, CameBackWith, HandOff } from "@some-ui/core-utils"

type PartnerPurpose = Extract<HandOff, { purpose: "partner" }>["purpose"]

/** The case of the hand-off family a week's hand-off is (`HandOff`). */
export const PARTNER: PartnerPurpose = "partner"

/** One thing said of a hand-off, as kept on this phone: appended, never written over. */
export type HandOffMade =
  | {
      readonly kind: "handedOff"
      readonly ticket: string
      /** When the copy landed, ISO. */
      readonly at: string
    }
  | {
      readonly kind: "cameBack"
      readonly ticket: string
      /** The hand-off it answers, by its `at`. */
      readonly handedOffAt: string
      readonly with: CameBackWith
      /** When the owner said so, ISO. */
      readonly at: string
    }

/** A hand-off as it goes home with the week sent: its ticket, when, and the return once said. */
export type WeekHandOff = {
  readonly ticket: string
  readonly purpose: PartnerPurpose
  readonly at: string
  readonly cameBack?: CameBack
}
