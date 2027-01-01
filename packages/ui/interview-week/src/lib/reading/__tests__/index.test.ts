import type { Proving } from "@interview-week/lib/quickfire/finish"
import { finishReadings } from "@interview-week/lib/reading/finish"
import type { FinishedReadings } from "@interview-week/lib/reading/finish"
import {
  answeredIn,
  prepareReadings,
  READINGS_A_NIGHT,
} from "@interview-week/lib/reading/owed"
import type { ReadingBundle } from "@interview-week/lib/reading/owed"
import { ReadingAnswerSchema } from "@interview-week/lib/reading/page"
import { describe, expect, it } from "vitest"
import { z } from "zod"

const NOW = new Date("2027-01-08T10:17:00Z")
const CARD = {
  id: "q1",
  question: "What does this print?",
  code: { text: "fn main() {}" },
  choices: [
    { id: "A", text: "Nothing" },
    { id: "B", text: "0" },
  ],
}
const REFLECTION = "2027-w01-rust:reflection"

type Told = {
  note: string
  /** Home's number for the transcript. */
  n?: number
  ref?: string
  at?: string
  text?: string
  of?: string
  heardAt?: string
}
const transcript = ({
  note,
  n = 1,
  ref = REFLECTION,
  at = "2027-01-07T18:00:00Z",
  text = "Give me a reading on closures.",
  of = "quickfire",
  heardAt = at,
}: Told): { name: string; body: unknown } => ({
  name: `transcript-${note}-${n}.json`,
  body: {
    schema: "some-ui.voice-transcript/1",
    note,
    of,
    ref,
    at,
    text,
    language: text === "" ? null : "en",
    model: "small",
    heardAt,
    ...(text === "" ? { verdict: { kind: "nothing_said" } } : {}),
  },
})

const owed = (
  told: ReadonlyArray<Told>,
  answered: ReadonlyArray<string> = []
): ReadingBundle =>
  prepareReadings({
    now: NOW,
    transcripts: told.map(transcript),
    sets: [
      {
        name: "quickfire-set-2027-w01-rust.json",
        body: {
          id: "2027-w01-rust",
          cards: [CARD],
        },
      },
    ],
    answered: answeredIn(answered),
  })

const notes = (said: ReadonlyArray<{ note: string }>): Array<string> =>
  said.map(({ note }) => note)

describe("what is owed an answer", () => {
  it("is each reflection with none yet, the oldest first, with what home heard", () => {
    const { reflections } = owed(
      [
        { note: "new", at: "2027-01-07T10:00:00-08:00" },
        { note: "old", at: "2027-01-07T17:00:00Z" },
        { note: "done" },
        { note: "study", of: "reflection" },
      ],
      ["reading-done.json", "quickfire-set-2027-w01-rust.json"]
    )
    expect(notes(reflections)).toEqual(["old", "new"])
    expect(reflections[0]).toMatchObject({
      heard: "Give me a reading on closures.",
      // What it may speak of: "explain the first one".
      cards: [CARD],
    })
  })

  it("goes by a note's latest hearing", () => {
    const garbled = { note: "again", text: "", at: "2027-01-05T10:00:00Z" }
    const reheard = {
      ...garbled,
      n: 10,
      text: "Closures.",
      heardAt: "2027-01-07T10:00:00Z",
    }
    for (const told of [
      [garbled, reheard],
      [reheard, garbled],
    ]) {
      const { reflections, unheard } = owed(told)
      expect(reflections.map(({ heard }) => heard)).toEqual(["Closures."])
      expect(unheard).toEqual([])
    }
    // Garbled again just now, it has its two days from then.
    const twice = { ...reheard, text: "" }
    for (const told of [
      [garbled, twice],
      [twice, garbled],
    ])
      expect(owed(told).unheard).toEqual([])
  })

  it("is nothing said before 2027-w01", () => {
    const { reflections, reasons } = owed([
      { note: "a", ref: "2026-w53-rust:reflection" },
      { note: "b", ref: "2026-w53-rust:q1" },
    ])
    expect([...reflections, ...reasons]).toEqual([])
  })

  it("gives a week's reasons beside them, which may ask", () => {
    const { reflections, reasons, unheard } = owed([
      { note: "may", ref: "2027-w01-rust:q1" },
      { note: "past", ref: "2027-w01-rust:q1", at: "2027-01-01T10:16:00Z" },
      {
        note: "came-late",
        ref: "2027-w01-react:q1",
        at: "2027-01-01T10:16:00Z",
        heardAt: "2027-01-08T08:00:00Z",
      },
      {
        note: "silent",
        ref: "2027-w01-rust:q2",
        at: "2027-01-05T10:00:00Z",
        text: "",
      },
    ])
    expect(reflections).toEqual([])
    expect(notes(reasons)).toEqual(["came-late", "may"])
    expect(reasons[0]?.cards).toEqual([])
    expect(unheard).toEqual([])
  })

  it("answers a reflection home couldn't make out by itself, once it has had two days to be heard again", async () => {
    const silent = { note: "silent", at: "2027-01-05T10:00:00Z", text: " " }
    const heardLate = { ...silent, heardAt: "2027-01-07T10:00:00Z" }
    expect(owed([heardLate]).unheard).toEqual([])
    expect(owed([heardLate]).reflections).toEqual([])
    const bundle = owed([silent])
    expect(bundle.reflections).toEqual([])
    const { files, problems } = await finished([], bundle)
    expect(problems).toEqual([])
    expect(files).toEqual([
      {
        name: "reading-silent.json",
        body: expect.objectContaining({
          note: "silent",
          ref: REFLECTION,
          at: NOW.toISOString(),
          outcome: "refused",
          why: expect.stringContaining("couldn't make out"),
        }),
      },
    ])
  })
})

/** Prints what a program quotes; and one page. */
const PROVING: Proving = {
  run: (_subject, program) =>
    Promise.resolve({
      run: program.includes("moved")
        ? {
            outcome: "compile-error",
            toolchain: "1.100.1",
            code: "E0382",
            stderr: "error[E0382]: borrow of moved value: `v`\n --> main.rs\n",
            span: null,
          }
        : program === "throw"
          ? {
              language: "typescript",
              outcome: "throws",
              toolchain: "7.0.2",
              node: "22.24.0",
              stdout: "",
              stderr:
                "main.js:1\n\tthrow x\n\t^\n\nTypeError: x is not iterable\n    at main.js:1:1\n",
            }
          : {
              outcome: "prints",
              toolchain: "1.100.1",
              compileStderr: "",
              stdout: `${/"(.*)"/.exec(program)?.[1] ?? ""}\n`,
            },
    }),
  page: (url) =>
    Promise.resolve({
      ok: true,
      html: "<p>A closure expression produces a closure value.</p>",
      at: url,
    }),
}

const finished = (
  answers: ReadonlyArray<unknown>,
  bundle = owed([{ note: "n1" }])
): Promise<FinishedReadings> =>
  finishReadings({
    bundle,
    values: { schema: "some-ui.reading-values/1", answers },
    proving: PROVING,
  })

const CODE = {
  kind: "code",
  subject: "rust",
  text: 'fn main() { println!("7"); }',
  expect: { outcome: "prints", stdout: "7\n" },
}
const SOURCE = {
  kind: "source",
  subject: "rust",
  url: "https://doc.rust-lang.org/reference/types/closure.html",
  version: "1.92",
  says: "A closure expression produces a closure value.",
}
const WORDS = [
  { kind: "heading", text: "Capture" },
  { kind: "text", text: "A closure is a value." },
  { kind: "item", text: "It borrows by default." },
  { kind: "definition", term: "environment", text: "What it captures." },
  { kind: "law", text: "Every FnMut is an FnOnce." },
]
const written = (note: string, blocks: unknown = [CODE]): object => ({
  note,
  outcome: "written",
  about: "Closures in Rust",
  page: { title: "Closures", covers: "What one holds.", blocks },
})

describe("an answer", () => {
  it("holds a reading, each program with what it did and each quote with its page", async () => {
    const refused = {
      ...CODE,
      text: "fn main() { moved }",
      expect: { outcome: "compile-error", code: "E0382" },
    }
    const { files, problems } = await finished([
      written("n1", [...WORDS, CODE, refused, SOURCE]),
    ])
    expect(problems).toEqual([])
    const [file] = files
    expect(file?.name).toBe("reading-n1.json")
    const answer = ReadingAnswerSchema.parse(file?.body)
    if (answer.outcome !== "written") throw new Error("it wasn't written")
    expect(answer).toMatchObject({ note: "n1", ref: REFLECTION })
    expect(answer.page.blocks).toEqual([
      ...WORDS,
      {
        kind: "code",
        language: "rust",
        text: CODE.text,
        outcome: "prints",
        output: "7\n",
      },
      {
        kind: "code",
        language: "rust",
        text: refused.text,
        outcome: "compile-error",
        output: "E0382: borrow of moved value: `v`",
      },
      {
        kind: "source",
        url: SOURCE.url,
        version: SOURCE.version,
        says: SOURCE.says,
      },
    ])
  })

  it("takes a TypeScript program that throws, by the error's own words, and a quote alone", async () => {
    const throws = {
      kind: "code",
      subject: "react",
      text: "throw",
      expect: { outcome: "throws" },
      says: "is not iterable",
    }
    for (const [block, drawn] of [
      [
        throws,
        {
          kind: "code",
          language: "typescript",
          text: "throw",
          outcome: "throws",
          output: "x is not iterable",
        },
      ],
      [SOURCE, expect.objectContaining({ says: SOURCE.says })],
    ]) {
      const { files, problems } = await finished([written("n1", [block])])
      expect(problems).toEqual([])
      expect(files[0]?.body).toMatchObject({ page: { blocks: [drawn] } })
    }
  })

  const long = Array.from({ length: 901 }, () => "word").join(" ")
  it.each<[string, unknown, string]>([
    [
      "a program that does something else",
      written("n1", [
        { ...CODE, expect: { outcome: "prints", stdout: "8\n" } },
      ]),
      "doesn't do what it says",
    ],
    [
      "a quote its page doesn't have",
      written("n1", [{ ...SOURCE, says: "A closure is always on the heap." }]),
      SOURCE.url,
    ],
    [
      "a page that isn't its subject's own",
      written("n1", [{ ...SOURCE, url: "https://example.com/" }]),
      "isn't rust's own docs",
    ],
    [
      "a Next.js program, which nothing here runs",
      written("n1", [{ ...CODE, subject: "nextjs" }]),
      "proved by its docs",
    ],
    ["nothing settled", written("n1", WORDS), "nothing in it is settled"],
    [
      "too many words",
      written("n1", [CODE, { kind: "text", text: long }]),
      "at most 900",
    ],
    [
      "a program too long to read",
      written("n1", [{ ...CODE, text: `${CODE.text}${"\n".repeat(40)}` }]),
      "at most 40 lines",
    ],
    [
      "what the mailbox would refuse",
      written("n1", [CODE, { kind: "text", text: "-".repeat(256) }]),
      "the mailbox would refuse it",
    ],
    [
      "a program too wide to read",
      written("n1", [{ ...CODE, text: `${CODE.text} // ${"x ".repeat(30)}` }]),
      "of 80 characters",
    ],
    [
      "a block that lacks a text, naming it",
      written("n1", [CODE, { kind: "definition", text: "x" }]),
      "term",
    ],
    [
      "a space at a line's end",
      { note: "n1", outcome: "refused", about: " Moves", why: "No." },
      "space at an end",
    ],
    [
      "two lines where there is one",
      { note: "n1", outcome: "refused", about: "Moves", why: "No.\nNo." },
      "one line",
    ],
    [
      "half an emoji",
      written("n1", [CODE, { kind: "text", text: "\ud83d" }]),
      "middle of a character",
    ],
    ["a note that isn't owed", { note: "n9", outcome: "none" }, "n9: nothing"],
    ["one refused without why", { note: "n1", outcome: "refused" }, "why"],
  ])("isn't put with %s", async (_what, answer, why) => {
    const { files, problems } = await finished([answer])
    expect(files).toEqual([])
    expect(problems.join("\n")).toContain(why)
  })

  it("is owed for each reflection, and for a reason only when it asks", async () => {
    const bundle = owed([
      { note: "said" },
      { note: "why", ref: "2027-w01-rust:q1" },
    ])
    const none = await finished([], bundle)
    expect(none.problems).toEqual(["said: not answered"])
    const all = await finished(
      [
        { note: "said", outcome: "none" },
        {
          note: "why",
          outcome: "refused",
          about: "C++",
          why: "Not one of the four.",
        },
      ],
      bundle
    )
    expect(all.problems).toEqual([])
    expect(all.files.map(({ name }) => name)).toEqual([
      "reading-said.json",
      "reading-why.json",
    ])
  })

  it("is given once", async () => {
    const bundle = owed(
      ["a", "b", "c", "d"].map((note, i) => ({
        note,
        at: `2027-01-07T1${i}:00:00Z`,
      }))
    )
    const made = await finished(
      [
        { note: "a", outcome: "none" },
        written("b"),
        { note: "c", outcome: "none" },
        { note: "c", outcome: "none" },
      ],
      bundle
    )
    expect(made.problems).toEqual(["c: answered twice", "d: not answered"])
    expect(made.waiting).toEqual([])
    // Only a reading counts toward the night's.
    const refused = { outcome: "refused", about: "C++", why: "No." }
    const all = await finished(
      [
        { note: "a", ...refused },
        { note: "b", ...refused },
        { note: "c", ...refused },
        written("d"),
      ],
      bundle
    )
    expect(all.problems).toEqual([])
    expect(all.files).toHaveLength(4)
  })

  it("holds no other back when one fails, and says which wait past the night's readings", async () => {
    const all = ["a", "b", "c", "d", "e"]
    const bundle = owed(
      all.map((note, i) => ({ note, at: `2027-01-07T1${i}:00:00Z` }))
    )
    const first = all.slice(0, READINGS_A_NIGHT)
    const made = await finished(
      first.map((note) => written(note)),
      bundle
    )
    expect(made.problems).toEqual([])
    expect(made.waiting).toEqual(["d", "e"])
    const over = await finished(
      [...first, "d"].map((note) =>
        written(note, note === "a" ? WORDS : [CODE])
      ),
      bundle
    )
    expect(over.files.map(({ name }) => name)).toEqual([
      "reading-b.json",
      "reading-c.json",
    ])
    expect(over.problems.map((problem) => problem.slice(0, 2))).toEqual([
      "a:",
      "d:",
    ])
    expect(over.waiting).toEqual(["e"])
  })
})

it("the mailbox takes every answer finish makes ready", async () => {
  // By its file: the Worker is no dependency of this package.
  const shapes: unknown = await import(
    new URL(
      "../../../../../../../apps/mailbox/src/reading-shapes.ts",
      import.meta.url
    ).pathname
  )
  const refusal = z
    .object({ readingRefusal: z.instanceof(Function) })
    .parse(shapes).readingRefusal
  const said = ["0", "1", "2", "3"].map((n) => ({
    note: `0f8fad5b-d9cb-469f-a165-70867728950${n}`,
    at: "2027-01-05T10:00:00Z",
    text: n === "3" ? "" : "Closures.",
  }))
  const [a = "", b = "", c = ""] = notes(said)
  const { files, problems } = await finished(
    [
      written(a, [...WORDS, CODE, SOURCE]),
      { note: b, outcome: "refused", about: "C++", why: "It isn't covered." },
      { note: c, outcome: "none" },
    ],
    owed(said)
  )
  expect(problems).toEqual([])
  expect(files).toHaveLength(said.length)
  for (const { name, body } of files) {
    const why: unknown = refusal(
      body,
      `${JSON.stringify(body, null, 2)}\n`,
      name
    )
    expect(why, name).toBeNull()
  }
})
