/**
 * Why a Quickfire file is refused (README, "What a put must satisfy"), past
 * its schema: a week's set of cards, which home reads and serves to the
 * phone, and its key, which holds the answers and no token of home's may read
 * (`roles.ts`; paulgsc/some-ui#4469, C3028).
 *
 * The set is held to its keys, to a closed set of words where it has one, to
 * text elsewhere, and its bytes to exactly
 * what it says (a key given twice, of which only the last is read, could carry
 * one), so a set that carries an answer never reaches home. `readSet` in `@some-ui/interview-week`, which
 * this Worker can't import, holds the rest before the routine puts one.
 *
 * - MB2: which of these refusals take the owner's decision to loosen is the
 *   list in its "Falsified by" (README.md, "Gray-area invariants").
 */
import { isInstant, isRecord, shapeRefusal, WEEK_ID } from "./shape-checks"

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

const LETTERS = "ABCDEF"
/** A routine's name: `claude-routine`. */
const BY = /^[a-z]+-routine$/

const NO_AUDIO = "a Quickfire file carries no audio"
const NO_DRIVE = "a Quickfire file carries no Drive link"

/** Whether `id` is a set's: its week, then its topic, like `2027-w02-rust`. */
export function isSetId(id: unknown): id is string {
  if (typeof id !== "string") return false
  const cut = id.lastIndexOf("-")
  return WEEK_ID.test(id.slice(0, cut)) && TOPICS.has(id.slice(cut + 1))
}

const SUBJECTS: ReadonlySet<string> = new Set(
  [...TOPICS].filter((topic) => topic !== "decisions")
)
const KINDS: ReadonlySet<string> = new Set(["knowledge", "decision"])
const LEVELS: ReadonlySet<string> = new Set(["everyday", "sometimes", "seldom"])
const LANGUAGES: ReadonlySet<string> = new Set(["rust", "typescript"])

/** Whether `value` is one of `words`, or left out. */
const isWord = (value: unknown, words: ReadonlySet<string>): boolean =>
  value === undefined || (typeof value === "string" && words.has(value))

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

function cardRefusal(card: unknown, index: number): string | null {
  const refused = textsRefusal(card, CARD_KEYS, "card", ["code", "choices"])
  if (refused !== null || !isRecord(card)) return refused
  if (card.id !== `q${index + 1}`) return "cards are numbered q1 on, in order"
  if (
    card.kind === undefined ||
    !isWord(card.kind, KINDS) ||
    !isWord(card.subject, SUBJECTS) ||
    !isWord(card.level, LEVELS)
  ) {
    return "a card's kind, subject and level must be words a set knows"
  }
  if (card.code !== undefined) {
    const code = textsRefusal(card.code, CODE_KEYS, "card's code")
    if (code !== null) return code
    if (!isRecord(card.code) || !isWord(card.code.language, LANGUAGES)) {
      return "a card's code's language must be rust or typescript"
    }
  }
  if (!Array.isArray(card.choices)) return "a card's choices must be a list"
  for (const [at, choice] of card.choices.entries()) {
    const why = textsRefusal(choice, CHOICE_KEYS, "choice")
    if (why !== null) return why
    if (
      !isRecord(choice) ||
      at >= LETTERS.length ||
      choice.id !== LETTERS[at]
    ) {
      return "choices are lettered A to F, in order"
    }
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
  if (
    text !== JSON.stringify(body) &&
    text !== `${JSON.stringify(body, null, 2)}\n`
  ) {
    return "a Quickfire set is written as JSON.stringify writes it"
  }
  if (!isSetId(body.id)) {
    return "id must be the set's week and topic, like 2027-w02-rust"
  }
  if (name !== `quickfire-set-${body.id}.json`) {
    return "the name must carry the set's id"
  }
  const texts = textsRefusal(body, SET_KEYS, "Quickfire set", ["cards"])
  if (texts !== null) return texts
  if (!body.id.endsWith(`-${String(body.topic)}`)) {
    return "topic must be the id's"
  }
  if (!isInstant(body.opens) || !isInstant(body.due)) {
    return "opens and due must be instants"
  }
  if (typeof body.by !== "string" || !BY.test(body.by)) {
    return "by must be the routine's name, like claude-routine"
  }
  if (!Array.isArray(body.cards) || body.cards.length === 0) {
    return "cards must be a list of at least one"
  }
  for (const [index, card] of body.cards.entries()) {
    const why = cardRefusal(card, index)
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
