/**
 * What the app says when this device wouldn't keep something its own screen
 * has no place to say (#2122): what isn't kept, and what that means for the
 * person. One pure table, in the person's terms.
 */
import type { NotKept, TakeScreen } from "@some-ui/intent-kit"
import type { RoomPage } from "@some-ui/shared"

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
  gameBite:
    "This phone couldn't keep the bite you said on a game yet. The app keeps trying, and sends it home if it can, but closing the app before then loses it.",
  usage:
    "This device couldn't keep its notes on how the app is used. Nothing you made is affected.",
  "take:clock.today":
    "What you said about your day wasn't kept, so you'd have to say it again.",
  "take:game-week":
    "The bite you said on a game wasn't kept, so you'd have to say it again.",
  "take:interview-week":
    "Your last interview take wasn't kept, so you'd have to say it again.",
  "take:jobs.notes":
    "The note you said in Jobs wasn't kept, so you'd have to say it again.",
  "take:leetype.spoken-answer":
    "The answer you said in LeetType wasn't kept, so you'd have to say it again.",
  "take:reflection.voice":
    "The reflection you said wasn't kept, so you'd have to say it again.",
  "take:rust-rounds.note":
    "The note you said on a Rust Rounds card wasn't kept, so you'd have to say it again.",
  "take:rust-rounds.week":
    "Your last take on the Rust Rounds week wasn't kept, so you'd have to say it again.",
  "take:soundbites":
    "Your last soundbite wasn't kept, so you'd have to say it again.",
  "take:studio.idea-answers":
    "The answer you said about a video idea wasn't kept, so you'd have to say it again.",
  "take:studio.idea-say-again":
    "The answer you said again about a video idea wasn't kept, so you'd have to say it again.",
  "take:studio.new-idea":
    "What you said about a new video idea wasn't kept, so you'd have to say it again.",
  "take:studio.take-library":
    "Your last take in Studio wasn't kept, so you'd have to say it again.",
  "take:studio.video-notes":
    "The note you said on a video wasn't kept, so you'd have to say it again.",
  "take:topik.grammar-lens":
    "The line you said in the grammar lens wasn't kept, so you'd have to say it again.",
  "take:topik.scene-voice":
    "What you said for the drama's next scene wasn't kept, so you'd have to say it again.",
  "take:quickfire":
    "The reason you said for a Quickfire card wasn't kept, so you'd have to say it again.",
  "take:topik.shop":
    "The guess you said in the shop wasn't kept, so you'd have to say it again.",
}

/** Said after what wasn't kept, where there was no room for it. */
export const NOT_KEPT_NO_ROOM = "There was no room to keep it."

/**
 * The page that makes room for each screen's takes (KEY1): the one the screen
 * itself opens (its `fullPage`), so the two never send the person two ways.
 */
const TAKE_ROOM: Readonly<Record<`take:${TakeScreen}`, RoomPage>> = {
  "take:clock.today": "sendHome",
  "take:game-week": "phoneStorage",
  "take:interview-week": "phoneStorage",
  "take:jobs.notes": "sendHome",
  "take:leetype.spoken-answer": "sendHome",
  "take:reflection.voice": "reflections",
  "take:rust-rounds.note": "sendHome",
  "take:rust-rounds.week": "phoneStorage",
  "take:soundbites": "sendHome",
  "take:studio.idea-answers": "sendHome",
  "take:studio.idea-say-again": "sendHome",
  "take:studio.new-idea": "sendHome",
  "take:studio.take-library": "sendHome",
  "take:studio.video-notes": "phoneStorage",
  "take:topik.grammar-lens": "sendHome",
  "take:topik.scene-voice": "sendHome",
  "take:quickfire": "sendHome",
  "take:topik.shop": "sendHome",
}

const isTake = (thing: NotKept): thing is keyof typeof TAKE_ROOM =>
  thing in TAKE_ROOM

/** The page that makes room for `thing`. */
export const roomFor = (thing: NotKept): RoomPage =>
  isTake(thing) ? TAKE_ROOM[thing] : "phoneStorage"
