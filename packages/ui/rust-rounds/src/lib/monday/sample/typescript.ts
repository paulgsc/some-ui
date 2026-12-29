/**
 * A TypeScript ticket as the model writes one (RR41, #4475), and what its
 * program and its starter did when they were proved
 * (`sample/typescript-runs.json`, written by `prove` with tsc 7.0.2 and
 * node 22.24.0): the drill of defect #4048, which filtered home's records
 * down to the alarms. Its real code is named for a test's own reader.
 */
import runs from "@rust-rounds/lib/monday/sample/typescript-runs.json"
import type { ProgramRun } from "@some-ui/program-proof"
import { TypeScriptRunSchema } from "@some-ui/program-proof"
import { z } from "zod"

const PROGRAM = `type Signal =
  | { kind: "alarm"; at: number }
  | { kind: "mode"; mode: string }

const fromHome: Array<Signal> = [
  { kind: "mode", mode: "focus" },
  { kind: "alarm", at: 7 },
]

function kept(all: Array<Signal>) {
  return all.filter(
    (s) => s.kind === "alarm"
  )
}

console.log(fromHome.length)
console.log(kept(fromHome).length)
`

const STARTER = `type Signal =
  | { kind: "alarm"; at: number }
  | { kind: "mode"; mode: string }

const modeOf = (s: Signal): string => s.mode

console.log(modeOf({ kind: "mode", mode: "focus" }))
`

/** The ticket's values, reading `path` of some-ui. */
export const typeScriptTicket = (path: string): object => ({
  id: "TB-104",
  language: "typescript",
  title: "The mode another phone set never arrives",
  spec: "The phone keeps what home answers, and one kind of record goes missing on the way.",
  figures: [],
  forks: [
    {
      question: "Where should the other kind be kept?",
      options: [
        {
          id: "A",
          recommended: true,
          decision: "Keep every record and narrow where one is read",
          why: "The union already says what each record is.",
          model: { id: "narrow-late", name: "Narrow where it is used" },
          cites: ["S1"],
        },
        {
          id: "B",
          recommended: false,
          decision: "Filter once more, for modes",
          why: "Each list then has one type.",
          model: { id: "list-per-kind", name: "A list per kind" },
          cites: ["S1"],
        },
      ],
    },
  ],
  program: PROGRAM,
  expect: { outcome: "prints", stdout: "2\n1\n" },
  concepts: [
    { id: "ts-discriminated-unions", name: "Narrowing a discriminated union" },
  ],
  academy: [
    {
      language: "typescript",
      title: "Read a field only one member has",
      why: "See what the compiler wants before it lets you.",
      forks: [1],
      tests: [{ fork: 1, option: "A" }],
      keywords: ["TS2339", "kind"],
      starter: STARTER,
      tries: ["Check it", "Narrow it with a check on `kind`"],
      clarity: ["What does the check on `kind` prove?"],
      expect: { outcome: "compile-error", code: "TS2339" },
    },
  ],
  code: [{ repo: "some-ui", path, lines: [1, 1] }],
})

/** What both did, by the keys `finish` reads them by. */
export const TYPESCRIPT_RUNS: Readonly<Record<string, ProgramRun>> = z
  .record(z.string(), TypeScriptRunSchema)
  .parse(runs)
