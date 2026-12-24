/**
 * What the app says when this device wouldn't keep something its own screen
 * has no place to say (#2122): what isn't kept, and what that means for the
 * person. One pure table, in the person's terms.
 */
import type { NotKept } from "@some-ui/intent-kit"

export const NOT_KEPT_WORDS: Readonly<Record<NotKept, string>> = {
  stopLeft:
    "This device couldn't keep where you left that session, so it can't take you back to that place.",
  stopLapsed:
    "This device couldn't keep its note that you left that session partway.",
  stopReason: "This device couldn't keep that answer about what came up.",
  stopEnd:
    "This device couldn't note what became of the session you stopped, so what it says of that stop may be out of date.",
  shared:
    "This device couldn't note all of those as shared, so a card may not say so. The reflections themselves haven't changed.",
  homeAddress:
    "This device couldn't keep that address for home, so you may have to type it again.",
  welcome:
    "This device couldn't note what you chose about home, so it may ask again when the app opens.",
  choice:
    "This device couldn't keep that choice, so it won't be remembered next time.",
  readAloud:
    "This device couldn't keep how your reading aloud is going just now: your pace, today's count or your place in a set may be missing next time.",
  drama:
    "This device couldn't keep your place in the drama, or that you played it.",
  dramaReview:
    "This device couldn't keep what you said about the drama, or that you played it, so the next prompt may go without both.",
  opened:
    "This device couldn't note what you opened, so it may show as new again.",
  typingSpeed:
    "This device couldn't keep your typing speed, so the next round won't start from it.",
  usage:
    "This device couldn't keep its notes on how the app is used. Nothing you made is affected.",
}
