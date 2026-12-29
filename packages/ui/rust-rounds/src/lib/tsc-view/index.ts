/**
 * tsc's result as the phone lays it out (RR41, paulgsc/some-ui#4475), in the
 * shapes `lib/rustc-view` lays rustc's out in, so one component paints both:
 * each error in tsc's words and order, and its printout as a terminal
 * colours it.
 */
import type {
  DiagnosticView,
  Mark,
  PrintedRun,
} from "@rust-rounds/lib/rustc-view"
import type { TscDiagnostic, TscPlace } from "@some-ui/program-proof"
import { LANGUAGE_FACTS } from "@some-ui/program-proof"
import type { CodeSpan } from "@some-ui/shared"

const NO_MARKS: ReadonlyArray<Mark> = []

const locationOf = ({ file, span }: TscPlace): string =>
  `${file}:${String(span.lineStart)}:${String(span.columnStart)}`

/** Every error, each with the places tsc adds to explain it. */
export const tscDiagnosticView = (
  diagnostics: ReadonlyArray<TscDiagnostic>
): ReadonlyArray<DiagnosticView> =>
  diagnostics.map(({ code, message, at, related }) => ({
    kind: "diagnostic",
    head: `error ${code}`,
    level: "error",
    message,
    location: at === null ? null : locationOf(at),
    marks: NO_MARKS,
    children: related.map((place) => ({
      // tsc gives these no level of their own.
      level: null,
      message: place.message,
      spanless: false,
      location: locationOf(place.at),
      marks: NO_MARKS,
      fixes: [],
      loose: [],
    })),
  }))

/** Where the program's own code is underlined: its first error's place. */
export function tscSpan(
  diagnostics: ReadonlyArray<TscDiagnostic>
): CodeSpan | null {
  const at = diagnostics[0]?.at ?? null
  return at?.file === LANGUAGE_FACTS.typescript.file ? at.span : null
}

function printedLine(line: string): ReadonlyArray<PrintedRun> {
  // `main.ts:3:9 - error TS2339: Property …`: a frame's row starts with its number.
  const head = /^(?!\d+ )(\S+:\d+:\d+)( - )(error TS\d+: )(.*)$/.exec(line)
  if (head !== null) {
    const [, place = "", dash = "", error = "", message = ""] = head
    return [
      { text: place, tone: "dim" },
      { text: dash, tone: "plain" },
      { text: error, tone: "error" },
      { text: message, tone: "heading" },
    ]
  }
  if (/^ *~+$/.test(line)) return [{ text: line, tone: "primary" }]
  const row = /^( *\d+ )(.*)$/.exec(line)
  if (row === null) return [{ text: line, tone: "plain" }]
  return [
    { text: row[1] ?? "", tone: "gutter" },
    { text: row[2] ?? "", tone: "plain" },
  ]
}

/** tsc's printout in runs of one tone; joining them, lines by `\n`, gives `text` back. */
export const tscPrintedLines = (
  text: string
): ReadonlyArray<ReadonlyArray<PrintedRun>> =>
  text
    .split("\n")
    .map((line) => printedLine(line).filter((run) => run.text !== ""))
