/**
 * Why a Quickfire file is refused (README, "What a put must satisfy"), past
 * its schema: a week's set of cards, which home reads and serves to the
 * phone, and its key, which holds the answers and no token of home's may read
 * (`roles.ts`; paulgsc/some-ui#4469, C3028).
 *
 * The set is held to its keys and to text in each, so one that carries an
 * answer never reaches home. `readSet` in `@some-ui/interview-week`, which
 * this Worker can't import, holds the rest before the routine puts one.
 *
 * - MB2: which of these refusals take the owner's decision to loosen is the
 *   list in its "Falsified by" (README.md, "Gray-area invariants").
 */
import { isRecord, shapeRefusal, WEEK_ID } from "./shape-checks"

const SET_KEYS: ReadonlySet<string> = new Set([
  "schema",
  "id",
  "topic",
  "by",
  "opens",
  "due",
  "cards",
])
const CARD_KEYS: ReadonlySet<string> = new Set([
  "kind",
  "id",
  "question",
  "code",
  "choices",
  "subject",
  "level",
])
const CODE_KEYS: ReadonlySet<string> = new Set(["language", "text"])
const CHOICE_KEYS: ReadonlySet<string> = new Set(["id", "text"])
const KEY_KEYS: ReadonlySet<string> = new Set(["schema", "set", "answers"])

/** `TOPICS` in `packages/ui/interview-week/src/lib/quickfire/set.ts`. */
const TOPICS: ReadonlySet<string> = new Set([
  "rust",
  "typescript",
  "react",
  "nextjs",
  "decisions",
])

const NO_AUDIO = "a Quickfire file carries no audio"
const NO_DRIVE = "a Quickfire file carries no Drive link"

/** Whether `id` is a set's: its week, then its topic, like `2027-w02-rust`. */
function isSetId(id: unknown): id is string {
  if (typeof id !== "string") return false
  const cut = id.lastIndexOf("-")
  return WEEK_ID.test(id.slice(0, cut)) && TOPICS.has(id.slice(cut + 1))
}

/** Why `value` isn't `what`: text under `keys` alone, but for those in `nested`. */
function textsRefusal(
  value: unknown,
  keys: ReadonlySet<string>,
  what: string,
  nested: ReadonlyArray<string> = []
): string | null {
  if (!isRecord(value)) return `each ${what} must be an object`
  for (const [key, held] of Object.entries(value)) {
    if (!keys.has(key)) return `${key} is not part of a ${what}`
    if (!nested.includes(key) && typeof held !== "string") {
      return `a ${what}'s ${key} must be text`
    }
  }
  return null
}

function cardRefusal(card: unknown): string | null {
  const refused = textsRefusal(card, CARD_KEYS, "card", ["code", "choices"])
  if (refused !== null || !isRecord(card)) return refused
  if (card.code !== undefined) {
    const code = textsRefusal(card.code, CODE_KEYS, "card's code")
    if (code !== null) return code
  }
  if (!Array.isArray(card.choices)) return "a card's choices must be a list"
  for (const choice of card.choices) {
    const why = textsRefusal(choice, CHOICE_KEYS, "choice")
    if (why !== null) return why
  }
  return null
}

/** A week's set (`some-ui.quickfire-set/1`), named `quickfire-set-<id>.json`. */
export function quickfireSetRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    SET_KEYS,
    NO_AUDIO,
    NO_DRIVE,
    "Quickfire set"
  )
  if (shape !== null) return shape
  if (!isSetId(body.id)) {
    return "id must be the set's week and topic, like 2027-w02-rust"
  }
  if (name !== `quickfire-set-${body.id}.json`) {
    return "the name must carry the set's id"
  }
  const texts = textsRefusal(body, SET_KEYS, "Quickfire set", ["cards"])
  if (texts !== null) return texts
  if (!Array.isArray(body.cards) || body.cards.length === 0) {
    return "cards must be a list of at least one"
  }
  for (const card of body.cards) {
    const why = cardRefusal(card)
    if (why !== null) return why
  }
  return null
}

/** A set's answers (`some-ui.quickfire-key/1`), named `quickfire-key-<set>.json`. */
export function quickfireKeyRefusal(
  body: Readonly<Record<string, unknown>>,
  text: string,
  name: string
): string | null {
  const shape = shapeRefusal(
    body,
    text,
    KEY_KEYS,
    NO_AUDIO,
    NO_DRIVE,
    "Quickfire key"
  )
  if (shape !== null) return shape
  if (!isSetId(body.set)) {
    return "set must be the set's week and topic, like 2027-w02-rust"
  }
  if (name !== `quickfire-key-${body.set}.json`) {
    return "the name must carry the set's id"
  }
  return Array.isArray(body.answers) && body.answers.length > 0
    ? null
    : "answers must be a list of at least one"
}
