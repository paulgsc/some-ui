/**
 * tsc's errors, read back out of what it prints. TypeScript 7 has no stable
 * compiler API (`pnpm-workspace.yaml`, the `typescript` catalog entry), so
 * its `--pretty` printout is the one account of an error's end and of the
 * places that explain it:
 *
 *     main.ts:4:1 - error TS2554: Expected 2 arguments, but got 1.
 *
 *     4 f({ x: 1 })
 *       ~
 *
 *       main.ts:3:18 - An argument for 'b' was not provided.
 *         3 function f(a: A, b: string) {}
 *                            ~~~~~~~~~
 *
 * tsc counts a column and draws a `~` for each UTF-16 unit, and a tab as one
 * space; a span here counts characters, as rustc's does. `tsc-printout.test`
 * reads what the pinned tsc really prints, so a version that prints another
 * way fails there.
 */
import type { TscDiagnostic, TscPlace } from "./typescript"

/** The colours `--pretty` prints, which no reader of the text wants. */
// oxlint-disable-next-line no-control-regex -- an escape code is what it takes out
const COLOUR = /\u001B\[[0-9;]*m/g

export const plainText = (printed: string): string =>
  printed.replaceAll(COLOUR, "")

// A frame's row starts with its line's number, and may hold any text after it.
const ERROR = /^(?!\d+ )(?:(\S.*?):(\d+):(\d+) - )?error (TS\d{4,5}): (.*)$/
const RELATED = /^ {2}(\S.*?):(\d+):(\d+) - (.*)$/
const NUMBERED = /^( *)(\d+)(?: |$)/

/** `column`, counted in UTF-16 units, as characters of `line`. */
const charColumn = (line: string | undefined, column: number): number =>
  line === undefined
    ? column
    : Array.from(line.slice(0, column - 1)).length +
      1 +
      Math.max(0, column - 1 - line.length)

/**
 * Where the underlining of the frame `rows` ends: its last numbered line, and
 * the column past its last `~`. Null when the frame underlines nothing.
 */
function endOf(
  rows: ReadonlyArray<string>
): { line: number; column: number } | null {
  let end: { line: number; column: number } | null = null
  rows.forEach((row, i) => {
    const numbered = NUMBERED.exec(row)
    const marks = rows[i + 1]
    if (numbered === null || marks === undefined || !/^ *~+$/.test(marks))
      return
    const gutter = (numbered[1] ?? "").length + (numbered[2] ?? "").length + 1
    end = { line: Number(numbered[2]), column: marks.length - gutter + 1 }
  })
  return end
}

function placeOf(
  file: string,
  line: number,
  column: number,
  frame: ReadonlyArray<string>,
  /** The program's own lines, whose columns are counted in characters. */
  own: { readonly file: string; readonly lines: ReadonlyArray<string> }
): TscPlace {
  const end = endOf(frame) ?? { line, column }
  const text = (at: number): string | undefined =>
    file === own.file ? own.lines[at - 1] : undefined
  return {
    file,
    span: {
      lineStart: line,
      columnStart: charColumn(text(line), column),
      lineEnd: end.line,
      columnEnd: charColumn(text(end.line), end.column),
    },
  }
}

/**
 * Every error in `printed` (`plainText`), in tsc's order, for a program
 * whose `source` was compiled as `file`.
 */
export function tscDiagnostics(
  printed: string,
  file: string,
  source: string
): Array<TscDiagnostic> {
  const own = { file, lines: source.split("\n") }
  const lines = printed.split("\n")
  const found: Array<TscDiagnostic> = []
  let at = 0
  /** The lines from here that `takes` takes, passed over. */
  const take = (takes: (line: string) => boolean): Array<string> => {
    const taken: Array<string> = []
    for (let line = lines[at]; line !== undefined && takes(line);) {
      taken.push(line)
      at += 1
      line = lines[at]
    }
    return taken
  }
  const blank = (line: string): boolean => line === ""
  const text = (line: string): boolean => line !== "" && !ERROR.test(line)
  while (at < lines.length) {
    const head = ERROR.exec(lines[at] ?? "")
    at += 1
    if (head === null) continue
    const [, place, line, column, code = "", first = ""] = head
    const message = [first, ...take(text)].join("\n")
    if (place === undefined) {
      found.push({ code, message, at: null, related: [] })
      continue
    }
    take(blank)
    const frame = take(text)
    const related: TscDiagnostic["related"] = []
    for (;;) {
      const back = at
      take(blank)
      const beside = RELATED.exec(lines[at] ?? "")
      if (beside === null) {
        at = back
        break
      }
      at += 1
      const [, there = "", its = "", from = "", says = ""] = beside
      const shown = take(text)
      related.push({
        message: says,
        at: placeOf(there, Number(its), Number(from), shown, own),
      })
    }
    found.push({
      code,
      message,
      at: placeOf(place, Number(line), Number(column), frame, own),
      related,
    })
  }
  return found
}
