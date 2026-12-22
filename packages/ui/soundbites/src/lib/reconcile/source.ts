/**
 * What a take home couldn't hear was said for, where the owner can go back
 * to it, read it again and record it again (#3339): a spoken card's part, an
 * interview week's question, or a card it reads aloud. Read from what home
 * was told of the take (`of`, `ref`), which the phone named when it sent it.
 * Any other take (a game's bite, a reflection, one recorded on Takes) has no
 * page to say it again from, so none. Pure; the words are `./words`', and
 * the build links each kind to its page.
 */
import { assertNever } from "@some-ui/core-utils"
import { spokenPartOfLine } from "@some-ui/video-render"

/** A page a take can be said again from. */
export type TakeSource =
  /** Part `part` (from 0) of spoken card `card`. */
  | { readonly kind: "spoken"; readonly card: string; readonly part: number }
  /**
   * An interview question, by its id, in its `session`: a real step's mock
   * session (`step-<outcomeId>`, #3844), or null for the week.
   */
  | {
      readonly kind: "question"
      readonly question: string
      readonly session: string | null
    }
  /** An interview card read aloud, by its id, in its `session` as a question's. */
  | {
      readonly kind: "read"
      readonly card: string
      readonly session: string | null
    }

/** What an interview take's ref names after its week: a read is `read:<card>`. */
const READ = "read:"

/** What a real step's mock session's id begins with, where a week's id is (#3844). */
const STEP = "step-"

/** Where `take` can be said again from; null for none. */
export function sourceOf(take: {
  readonly of: string
  readonly ref: string
}): TakeSource | null {
  if (take.of === "studio") {
    const spoken = spokenPartOfLine(take.ref)
    return spoken === null ? null : { kind: "spoken", ...spoken }
  }
  if (take.of === "interview") {
    // `<week>:<question>`, or `<week>:read:<card>` (www's interview spec).
    const at = take.ref.indexOf(":")
    const item = at === -1 ? "" : take.ref.slice(at + 1)
    const first = take.ref.slice(0, Math.max(at, 0))
    const session = first.startsWith(STEP) ? first : null
    if (item.startsWith(READ)) {
      const card = item.slice(READ.length)
      return card === "" ? null : { kind: "read", card, session }
    }
    return item === "" || item.includes(":")
      ? null
      : { kind: "question", question: item, session }
  }
  return null
}

/**
 * A source as the key of the page it opens (EDGES, #3981): what the
 * attention kind's `across` edge names (`./kind`), and the build's link reads
 * back with `sourceOfPage`. Each part is URI-encoded, so an id holding `:`
 * reads back whole; a session that is none is empty.
 */
export type SourcePage =
  | `spoken:${string}:${number}`
  | `question:${string}:${string}`
  | `read:${string}:${string}`

const part = (text: string | null): string => encodeURIComponent(text ?? "")

/** The key of the page `source` opens. */
export function sourcePage(source: TakeSource): SourcePage {
  switch (source.kind) {
    case "spoken": {
      return `spoken:${part(source.card)}:${source.part}`
    }
    case "question": {
      return `question:${part(source.question)}:${part(source.session)}`
    }
    case "read": {
      return `read:${part(source.card)}:${part(source.session)}`
    }
    default: {
      return assertNever(source)
    }
  }
}

const sessionOf = (text: string): string | null =>
  text === "" ? null : decodeURIComponent(text)

/** The source a page key names; null for a key no source makes. */
export function sourceOfPage(page: string): TakeSource | null {
  const [kind, first, second, ...rest] = page.split(":")
  if (first === undefined || second === undefined || rest.length > 0) {
    return null
  }
  const id = decodeURIComponent(first)
  if (id === "") return null
  if (kind === "spoken") {
    const at = Number(second)
    return Number.isInteger(at) && at >= 0 && second !== ""
      ? { kind: "spoken", card: id, part: at }
      : null
  }
  if (kind === "question") {
    return { kind: "question", question: id, session: sessionOf(second) }
  }
  if (kind === "read") {
    return { kind: "read", card: id, session: sessionOf(second) }
  }
  return null
}
