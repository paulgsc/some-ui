/**
 * The owner's rules for what reaches the screen (#2231, #2235), on the cards
 * and on a week's screens (RR13): no score,
 * verdict, "you said", level, streak, duration, timer or "done", and no
 * status code or internal name. And nowhere in the package's own source is
 * there a duration, a timer or a completion to show.
 *
 * The work tracker (RR26, #3250) is the one place that says how long, as the
 * owner asked: its words are its own table (`lib/work-tracker/words`), held
 * by its own test, and these never include them.
 */
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { BLOOM_STEPS } from "@rust-rounds/lib/formats"
import type { CodeExcerpt } from "@rust-rounds/lib/formats/week"
import { TYPESCRIPT_RUNS } from "@rust-rounds/lib/monday/sample/typescript"
import {
  entryLine,
  runHeading,
  toolsOf,
  WORDS,
} from "@rust-rounds/lib/play/words"
import { QUILLMOSS_WEEK } from "@rust-rounds/lib/sample-week"
import { WEEK_WORDS } from "@rust-rounds/lib/week-play/words"
import { INDEXING_01_RUNS } from "@rust-rounds/lib/worked-example"
import { describe, expect, it } from "vitest"

/** Every string a table can produce, with sample arguments. */
function everyWord(value: unknown): Array<string> {
  if (typeof value === "string") return [value]
  if (typeof value === "function") {
    const args =
      value.length === 4
        ? // Where a ticket's real code is (RR32). Its line numbers are the
          // file's own, content rather than a code, so the sample keeps
          // them clear of the status-code pattern.
          [["server", "src/clock.rs", [88, 96], "1afd7030d2be8bc4"]]
        : value.length === 3
          ? [
              [QUILLMOSS_WEEK, 1, 3],
              ["QM-1", 2, 3],
              // An opening's take on home: when, which week, how long (#3269).
              ["12 Nov, 9:40 PM", "2026-w46", 24_000],
            ]
          : value.length === 2
            ? [
                ["indexing", 3],
                ["indexing", 1],
                ["QM-1", "Parse the batch"],
                // A send home names, and this phone's own (RR30).
                ["2026-11-14T19:59:07.012Z", "2026-11-15T10:00:00.000Z"],
              ]
            : [
                [0],
                [1],
                [2],
                [12],
                ["1.97.0"],
                [QUILLMOSS_WEEK],
                [true],
                [false],
                // What a hand-off came back with (RR35), each case.
                ["claude"],
                ["other"],
                ["none"],
              ]
    // A sample meant for another word may throw; a word no sample can say
    // fails, so none goes unchecked.
    const said = args.flatMap((sample) => {
      try {
        const word: unknown = Reflect.apply(value, undefined, sample)
        return typeof word === "string" ? [word] : []
      } catch {
        return []
      }
    })
    if (said.length === 0) throw new Error(`no sample says ${value.name}`)
    return said
  }
  if (typeof value === "object" && value !== null) {
    return Object.values(value).flatMap(everyWord)
  }
  return []
}

const PRINTED = {
  language: "typescript",
  toolchain: "7.0.2",
  node: "22.24.0",
} as const

const SHOWN = [
  ...everyWord(WORDS),
  // The week's (RR13), the Practice Home card's included.
  ...everyWord(WEEK_WORDS),
  ...Object.values(INDEXING_01_RUNS).map(runHeading),
  ...(["time", "memory", "output", "exit"] as const).map((why) =>
    runHeading({
      outcome: "stopped",
      toolchain: "1.97.0",
      compileStderr: "",
      why,
      stdout: "",
      stderr: "",
    })
  ),
  // Each end of a TypeScript program (RR41).
  ...[
    ...Object.values(TYPESCRIPT_RUNS),
    { ...PRINTED, outcome: "throws", stdout: "", stderr: "" } as const,
    {
      ...PRINTED,
      outcome: "stopped",
      why: "exit",
      stdout: "",
      stderr: "",
    } as const,
  ].flatMap((run) => [runHeading(run), toolsOf(run)]),
  entryLine(null),
  entryLine({ concept: "indexing", number: 3 }),
]

const BANNED: ReadonlyArray<[string, RegExp]> = [
  [
    "a score or verdict",
    /\b(score|correct|incorrect|wrong|right answer|verdict|grade|pass|fail(ed)?\b)/i,
  ],
  // A ticket's speak-to points are named (RR24, the owner's approved words:
  // "Speak to each point", "Point 2 of 8"); points counted as a score never
  // are. A count of points is only ever of points said.
  ["points scored", /\b\d+\s*points?\b(?! said)/i],
  ["what you said, judged", /\byou said\b/i],
  ["a level, streak or XP", /\b(level|streak|xp)\b/i],
  [
    "a duration or timer",
    // The teleprompter's pace, "About 170 words a minute", is how fast the
    // band moves (C734), and a focus's "In 6 hours" is when the routine
    // folds it in (RR34, C2562): neither is how long anything took. Nor is
    // a reading's length, "about 3 min" (RR39, #4153): it sizes the page.
    /\b((?<!words a )minutes?|seconds?|(?<!In 6 )hours?|timer|duration|(?<!about )\d+\s?(s|min)\b)/i,
  ],
  ["a completion", /\b(done|complete[ds]?|completion|finish(ed)?|the end)\b/i],
  ["a status code", /\b[1-5]\d\d\b/],
  [
    "an internal name",
    /\b(schema|rust-round|outcome|compile-error|stopped|kind|null|undefined|bloom|pending|sync|grant|session)\b/i,
  ],
]

describe("the words on screen", () => {
  it("are all here to check", () => {
    expect(SHOWN.length).toBeGreaterThan(60)
  })

  it.each(BANNED)("hold no %s", (_, pattern) => {
    expect(SHOWN.filter((word) => pattern.test(word))).toEqual([])
  })

  it("name every Bloom step only inside a refine prompt's aim", () => {
    expect(Object.keys(WORDS.aim).sort()).toEqual([...BLOOM_STEPS].sort())
  })

  // The brief's title says what the week is (C2543).
  it("titles a week on real code by its code, and one before by its story", () => {
    const [first, ...rest] = QUILLMOSS_WEEK.tickets
    if (first === undefined) throw new Error("the sample has a ticket")
    expect(WEEK_WORDS.briefTitle(QUILLMOSS_WEEK)).toBe("This week's story")
    const excerpt: CodeExcerpt = {
      repo: "server",
      commit: "1".repeat(40),
      path: "src/clock.rs",
      lines: [1, 1],
      text: "fn x() {}",
    }
    expect(
      WEEK_WORDS.briefTitle({
        tickets: [{ ...first, code: [excerpt] }, ...rest],
      })
    ).toBe("This week's code")
  })

  // Where a ticket's real code is (RR32).
  describe("where a ticket's real code is", () => {
    const { where } = WEEK_WORDS.flow.code
    it("names the repo, the file, its lines and the commit's first seven digits", () => {
      expect(
        where("server", "src/clock.rs", [88, 104], "1afd7030d2be8bc47f742b75")
      ).toBe("server · src/clock.rs · lines 88–104 · at 1afd703")
      expect(where("some-ui", "a.ts", [5, 5], "26dc0c969f32")).toBe(
        "some-ui · a.ts · line 5 · at 26dc0c9"
      )
    })
  })
})

/** The package's own source, tests and fixtures aside. */
function sources(dir: string): Array<string> {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      return entry.name === "__tests__" ? [] : sources(path)
    }
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
      ? [path]
      : []
  })
}

describe("the package", () => {
  const files = sources(join(import.meta.dirname, "..", "..", ".."))

  it("is all here to check", () => {
    expect(files.some((file) => file.endsWith("machine.ts"))).toBe(true)
    expect(files.some((file) => file.endsWith("index.tsx"))).toBe(true)
  })

  it("has no duration, timer, portion or completion anywhere", () => {
    const pattern =
      /\b(duration\w*|timer|setTimeout|setInterval|portion|completed?|completion|endScreen|wind-?down)\b/i
    // The one length the package reads: how long a take of the opening's
    // answer runs, which its page says (the owner, 2026-11-19, #3269: "from
    // when and how long"), as the shared take rows already do.
    const takeLength = (file: string, line: string): boolean =>
      file.endsWith(join("lib", "week-play", "opening.ts")) &&
      /\.durationMs\b/.test(line)
    const found = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, index) =>
          pattern.test(line) && !takeLength(file, line)
            ? [`${file}:${index + 1}: ${line.trim()}`]
            : []
        )
    )
    expect(found).toEqual([])
  })
})
