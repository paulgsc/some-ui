import { readFileSync } from "node:fs"
import { CARRIED_RULES } from "@interview-week/lib/quickfire/carried"
import { finishQuickfire } from "@interview-week/lib/quickfire/finish"
import type { Proving } from "@interview-week/lib/quickfire/finish"
import { offer, PROOFS } from "@interview-week/lib/quickfire/key"
import { quoteProblem } from "@interview-week/lib/quickfire/page"
import { pageReader } from "@interview-week/lib/quickfire/pages"
import {
  CARDS_A_SET,
  keyFileName,
  prepareQuickfire,
  setFileName,
} from "@interview-week/lib/quickfire/routine"
import type { Bundle } from "@interview-week/lib/quickfire/routine"
import { SUBJECTS } from "@interview-week/lib/quickfire/set"
import type { Subject } from "@interview-week/lib/quickfire/set"
import { weekAround } from "@some-ui/core-utils"
import { describe, expect, it } from "vitest"

const RUST_RUN = { outcome: "prints", toolchain: "1.100.1", compileStderr: "" }
const WEEK_MS = 7 * 86_400_000
const DOCS: Record<string, string> = {
  typescript: "www.typescriptlang.org",
  react: "react.dev",
  nextjs: "nextjs.org",
}
/** A Tuesday in 2027's week `n`. */
const week = (n: number): Date =>
  new Date(Date.parse("2027-01-05T12:00:00-08:00") + (n - 1) * WEEK_MS)

/** A set of Rust facts as an earlier run put it: one card a concept, "yes" its right choice. */
function put(
  now: Date,
  concepts: ReadonlyArray<string>,
  topic = "rust",
  round = 1
): Extract<ReturnType<typeof offer>, { ok: true }> {
  const made = offer(
    {
      topic,
      cards: concepts.map((id) => ({
        kind: "knowledge",
        subject: topic,
        level: "sometimes",
        question: `Is it ${id}, in ${weekAround(now).id}?`,
        choices: [
          { text: "yes", right: true, why: "It is." },
          { text: "no", right: false, why: "It is." },
        ],
        concept: { id, name: id },
        proof: [
          topic === "rust"
            ? {
                kind: "run",
                program: "fn main() {}",
                run: { ...RUST_RUN, stdout: "" },
              }
            : {
                kind: "docs",
                url: `https://${DOCS[topic] ?? ""}/page`,
                version: "1",
                says: "It says so on this page.",
              },
        ],
      })),
    },
    now,
    "claude-routine",
    round
  )
  if (!made.ok) throw new Error(made.problems.join("\n"))
  return made
}

/** A card that is public, key and all. */
const PUBLISHED = [
  {
    subject: "rust",
    concept: { id: "public", name: "A public fact" },
    question: "Is this one public?",
  },
]

type Pick = "right" | "wrong" | null
type Put = {
  readonly made: ReturnType<typeof put>
  picks?: ReadonlyArray<Pick>
  /** Its week still runs. */
  open?: true
}

const file = (
  name: string,
  body: unknown
): { name: string; body: unknown } => ({
  name,
  body: JSON.parse(JSON.stringify(body)),
})

/** The mailbox after `puts`, home listing those with `picks`, closed unless `open`. */
function mailbox(
  puts: ReadonlyArray<Put>
): Omit<Parameters<typeof prepareQuickfire>[0], "now"> {
  return {
    published: PUBLISHED,
    brief: puts.map(({ made: { set } }) => file(setFileName(set.id), set)),
    keys: puts.map(({ made: { set, key } }) => file(keyFileName(set.id), key)),
    transcripts: [],
    index: {
      schema: "some-ui.routine-index/1",
      routine: "quickfire",
      asOf: null,
      sets: puts.flatMap(({ made: { set, key }, picks, open }) =>
        picks === undefined
          ? []
          : [
              {
                set: set.id,
                opens: set.opens,
                due: set.due,
                closed: open !== true,
                cards: set.cards.map(({ id }, i) => {
                  const right = key.answers[i]?.right
                  const pick = picks[i] ?? null
                  return {
                    card: id,
                    picks: [],
                    pick:
                      pick === null
                        ? null
                        : {
                            choice:
                              pick === "right"
                                ? right
                                : right === "A"
                                  ? "B"
                                  : "A",
                            at: set.opens,
                          },
                    takes: [],
                  }
                }),
              },
            ]
      ),
    },
  }
}

const rustIn = (bundle: Bundle): Bundle["sets"][number] => {
  const found = bundle.sets.find(({ topic }) => topic === "rust")
  if (found === undefined) throw new Error("no Rust set owed")
  return found
}
const againIn = (bundle: Bundle): Array<string> =>
  rustIn(bundle).cards.flatMap(({ again }) =>
    again === null ? [] : [`${again.id}: ${again.why}`]
  )

describe("what a week is owed", () => {
  it("is a set for each subject, all new facts, from an empty mailbox", () => {
    const bundle = prepareQuickfire({ now: week(2), ...mailbox([]) })
    expect(bundle.sets.map(({ id }) => id)).toEqual([
      "2027-w02-rust",
      "2027-w02-typescript",
      "2027-w02-react",
      "2027-w02-nextjs",
    ])
    for (const { cards } of bundle.sets) {
      expect(cards).toHaveLength(CARDS_A_SET)
      expect(cards.every(({ again }) => again === null)).toBe(true)
    }
    expect(bundle.essays).toEqual([])
  })

  it("is nothing more once its sets are put", () => {
    const bundle = prepareQuickfire({
      now: week(2),
      ...mailbox([{ made: put(week(2), ["moves"]) }]),
    })
    expect(bundle.sets.map(({ topic }) => topic)).not.toContain("rust")
  })

  it("asks again what was missed: wrong, then left, never what was just known", () => {
    const made = put(week(1), ["left", "known", "wrong"])
    const bundle = prepareQuickfire({
      now: week(2),
      ...mailbox([{ made, picks: [null, "right", "wrong"] }]),
    })
    expect(againIn(bundle)).toEqual([
      "wrong: not-yet-known",
      "left: not-answered",
    ])
    const [first] = rustIn(bundle).cards
    expect(first).toMatchObject({
      level: "sometimes",
      again: { asked: [{ question: "Is it wrong, in 2027-w01?", code: null }] },
    })
    expect(rustIn(bundle).cards).toHaveLength(CARDS_A_SET)
    expect(rustIn(bundle).met.map(({ id }) => id)).toEqual([
      "public",
      "left",
      "known",
      "wrong",
    ])
  })

  it("brings a known fact back once it may have faded, and first when it decayed", () => {
    const first = { made: put(week(1), ["known"]), picks: ["right"] } as const
    const at = (n: number, puts: ReadonlyArray<Put>): Array<string> =>
      againIn(prepareQuickfire({ now: week(n), ...mailbox(puts) }))
    expect(at(2, [first])).toEqual([])
    expect(at(3, [first])).toEqual(["known: faded"])
    const later: Put = {
      made: put(week(3), ["left", "known"]),
      picks: [null, "wrong"],
    }
    expect(at(4, [first, later])).toEqual([
      "known: decayed",
      "left: not-answered",
    ])
  })

  it("doesn't ask again what it is still to hear about", () => {
    const first: Put = { made: put(week(1), ["wrong"]), picks: ["wrong"] }
    const open: Put = { made: put(week(2), ["wrong"]) }
    expect(
      againIn(prepareQuickfire({ now: week(3), ...mailbox([first, open]) }))
    ).toEqual([])
  })

  it("keeps at least two new facts however much was missed", () => {
    const made = put(week(1), ["a", "b", "c", "d", "e"])
    const picks = ["wrong", "wrong", "wrong", "wrong", "wrong"] as const
    const { cards } = rustIn(
      prepareQuickfire({ now: week(2), ...mailbox([{ made, picks }]) })
    )
    expect(cards.filter(({ again }) => again === null)).toHaveLength(2)
  })

  it("owes a closed week its essay, waits while home's record is missing, and says it once", () => {
    const made = put(week(1), ["moves"])
    const owed = prepareQuickfire({
      now: week(2),
      ...mailbox([{ made, picks: ["right"] }]),
    })
    expect(owed.essays.map((essay) => essay.week)).toEqual(["2027-w01"])
    expect(owed.unheard).toEqual([])
    const waiting = prepareQuickfire({ now: week(2), ...mailbox([{ made }]) })
    // What was missed there waits, and the run says so.
    expect(waiting.unheard).toEqual(["2027-w01-rust"])
    expect(waiting.essays).toEqual([])
    expect(waiting.waiting.map((w) => w.week)).toEqual(["2027-w01"])
    const held = mailbox([{ made, picks: ["right"] }])
    const written = prepareQuickfire({
      now: week(2),
      ...held,
      brief: [
        ...held.brief,
        file("cards-essay-quickfire-2027-w01-2027-01-11.json", {}),
      ],
    })
    expect([written.essays, written.waiting]).toEqual([[], []])
  })

  it("owes a week nobody touched no essay, asks its facts again, and owes it once a pick comes late (C3072)", async () => {
    const made = put(week(1), ["left", "alone"])
    const other = put(week(1), ["hook"], "react")
    const untouched = prepareQuickfire({
      now: week(2),
      ...mailbox([
        { made, picks: [null, null] },
        { made: other, picks: [null] },
      ]),
    })
    expect([
      untouched.essays,
      untouched.waiting,
      untouched.unheard,
      untouched.unread,
    ]).toEqual([[], [], [], []])
    expect(againIn(untouched)).toEqual([
      "alone: not-answered",
      "left: not-answered",
    ])
    const finish = await finished(five({ concept: undefined }), {
      ...untouched,
      sets: [],
    })
    // Its one problem is the set this test writes unasked: no essay is missed.
    expect(finish.problems).toEqual([
      "2027-w02-rust: no set of that id is owed",
    ])
    const late = prepareQuickfire({
      now: week(2),
      ...mailbox([
        { made, picks: [null, "right"] },
        { made: other, picks: [null] },
      ]),
    })
    expect(late.essays.map((essay) => essay.week)).toEqual(["2027-w01"])
  })

  it("owes a full week of four sets its essay", () => {
    const topics = ["rust", "typescript", "react", "nextjs"]
    const puts = topics.map((topic) => ({
      made: put(week(1), ["a", "b", "c", "d", "e"], topic),
      picks: ["wrong", "right", null, "right", "wrong"] as const,
    }))
    const { essays, waiting } = prepareQuickfire({
      now: week(2),
      ...mailbox(puts),
    })
    expect(waiting).toEqual([])
    expect(essays.map((essay) => essay.sets.length)).toEqual([4])
    const taught = essays.flatMap(({ sets }) =>
      sets.flatMap(({ cards }) => cards)
    )
    expect(taught.length + (essays[0]?.untaught.length ?? 0)).toBe(
      topics.length * CARDS_A_SET
    )
  })

  it("waits for a language it can't read, by home's record or its own file", () => {
    const full = mailbox([
      { made: put(week(1), ["a"]), picks: ["right"] },
      { made: put(week(1), ["b"], "react"), picks: ["right"] },
    ])
    const why = "2027-w01-react"
    const gone = (name: string): boolean => /react/.test(name)
    const cases = [
      { ...full, keys: full.keys.filter(({ name }) => !gone(name)) },
      {
        ...full,
        brief: full.brief.filter(({ name }) => !gone(name)),
        keys: full.keys.filter(({ name }) => !gone(name)),
      },
      { ...full, brief: [], keys: [] },
    ]
    for (const held of cases) {
      const { essays, waiting } = prepareQuickfire({ now: week(2), ...held })
      expect(essays).toEqual([])
      expect(waiting.map((w) => w.why).join()).toContain(why)
    }
  })

  it("is another round once every card of the newest has a pick, and nothing before (#4696)", () => {
    const owed = (...puts: ReadonlyArray<Put>): string | undefined =>
      prepareQuickfire({ now: week(2), ...mailbox(puts) }).sets.find(
        ({ topic }) => topic === "rust"
      )?.id
    const round = (n: number, picks?: ReadonlyArray<Pick>): Put => ({
      made: put(week(2), [`a${n}`, `b${n}`], "rust", n),
      open: true,
      ...(picks === undefined ? {} : { picks }),
    })
    const answered = ["right", "wrong"] as const
    expect(owed(round(1))).toBeUndefined()
    expect(owed(round(1, [null, null]))).toBeUndefined()
    expect(owed(round(1, ["right", null]))).toBeUndefined()
    expect(owed(round(1, answered))).toBe("2027-w02-rust-2")
    expect(owed(round(1, answered), round(2))).toBeUndefined()
    expect(owed(round(1, answered), round(2, answered))).toBe("2027-w02-rust-3")
    // An earlier one left alone never holds back what the newest earned.
    expect(owed(round(1), round(2, answered))).toBe("2027-w02-rust-3")
    const full = [1, 2, 3, 4, 5, 6, 7].map((n) => round(n, answered))
    expect(owed(...full.slice(0, 6))).toBe("2027-w02-rust-7")
    expect(owed(...full)).toBeUndefined()
  })

  it("holds back a subject's next round while one of its week can't be read, or home lists it in part", () => {
    const answered: Put = {
      made: put(week(2), ["a", "b"]),
      picks: ["right", "wrong"],
      open: true,
    }
    const second: Put = {
      made: put(week(2), ["c"], "rust", 2),
      picks: ["right"],
      open: true,
    }
    const topics = (over: object, ...puts: ReadonlyArray<Put>): Array<string> =>
      prepareQuickfire({
        now: week(2),
        ...mailbox(puts),
        ...over,
      }).sets.map(({ topic }) => topic)
    expect(topics({}, answered, second)).toContain("rust")
    // What the first asked isn't known, so another could ask it again.
    const { keys, index } = mailbox([answered, second])
    expect(topics({ keys: keys.slice(1) }, answered, second)).toEqual([
      "typescript",
      "react",
      "nextjs",
    ])
    const partly = JSON.parse(JSON.stringify(index))
    partly.sets[1].cards = []
    expect(topics({ index: partly }, answered, second)).not.toContain("rust")
    const one = JSON.parse(JSON.stringify(mailbox([answered]).index))
    one.sets[0].cards.pop()
    expect(topics({ index: one }, answered)).not.toContain("rust")
  })

  it("waits for a round home hasn't listed, though another of its week is", () => {
    const missed: Put = {
      made: put(week(1), ["a", "b"]),
      picks: ["wrong", "wrong"],
    }
    const first: Put = { made: put(week(2), ["new"]), picks: ["right"] }
    const unlisted: Put = { made: put(week(2), ["a", "b"], "rust", 2) }
    const bundle = prepareQuickfire({
      now: week(3),
      ...mailbox([missed, first, unlisted]),
    })
    expect(againIn(bundle)).toEqual([])
  })

  it("isn't held back for good by an old set home never listed", () => {
    const unlisted: Put = { made: put(week(1), ["a"]) }
    const missed: Put = { made: put(week(2), ["a"]), picks: ["wrong"] }
    expect(
      againIn(
        prepareQuickfire({ now: week(3), ...mailbox([unlisted, missed]) })
      )
    ).toEqual(["a: not-yet-known"])
  })

  it("judges no week by picks home listed while it ran", () => {
    const stale: Put = {
      made: put(week(1), ["a"]),
      picks: ["wrong"],
      open: true,
    }
    const bundle = prepareQuickfire({ now: week(2), ...mailbox([stale]) })
    expect(againIn(bundle)).toEqual([])
    expect(bundle.essays).toEqual([])
  })

  it("passes over each round whose key alone was put", () => {
    const { keys } = mailbox([{ made: put(week(2), ["z"], "rust", 3) }])
    const answered: Put = {
      made: put(week(2), ["a"]),
      picks: ["right"],
      open: true,
    }
    const held = mailbox([answered])
    const bundle = prepareQuickfire({
      now: week(2),
      ...held,
      keys: [...held.keys, ...keys],
    })
    expect(rustIn(bundle).id).toBe("2027-w02-rust-4")
  })

  it("starts each week at its first round, whatever the last week left", () => {
    const first: Put = { made: put(week(1), ["a"]), picks: ["right"] }
    const left: Put = { made: put(week(1), ["b"], "rust", 2), picks: [null] }
    const bundle = prepareQuickfire({
      now: week(2),
      ...mailbox([first, left]),
    })
    expect(rustIn(bundle).id).toBe("2027-w02-rust")
    expect(againIn(bundle)).toEqual(["b: not-answered"])
  })

  it("asks no fact twice in a week, and spreads what was missed over its rounds", () => {
    const missed = ["a", "b", "c", "d", "e"]
    const last: Put = {
      made: put(week(1), missed),
      picks: missed.map((): Pick => "wrong"),
    }
    const one = rustIn(
      prepareQuickfire({ now: week(2), ...mailbox([last]) })
    ).cards.flatMap(({ again }) => (again === null ? [] : [again.id]))
    const asked: Put = {
      made: put(week(2), [...one, "new"]),
      // Missed again already, and still not due before next week.
      picks: [...one, "new"].map((): Pick => "wrong"),
      open: true,
    }
    const two = rustIn(
      prepareQuickfire({ now: week(2), ...mailbox([last, asked]) })
    )
    expect(two.id).toBe("2027-w02-rust-2")
    const again = two.cards.flatMap((slot) =>
      slot.again === null ? [] : [slot.again.id]
    )
    expect([...one, ...again].sort()).toEqual(missed)
    expect(two.met.map(({ id }) => id)).toContain("new")
  })

  it("waits for no essay while the week runs, though home lists its picks", () => {
    const made = put(week(2), ["a"])
    const bundle = prepareQuickfire({
      now: week(2),
      ...mailbox([{ made, picks: ["right"], open: true }]),
    })
    expect([bundle.essays, bundle.waiting, bundle.unheard]).toEqual([
      [],
      [],
      [],
    ])
  })

  it("writes one essay over every round of a week, and waits for one it can't read", () => {
    const rounds = [1, 2, 3].map((n): Put => ({
      made: put(week(1), [`a${n}`, `b${n}`], "rust", n),
      picks: ["right", "wrong"],
    }))
    const all = mailbox(rounds)
    const { essays } = prepareQuickfire({ now: week(2), ...all })
    expect(essays.map((essay) => essay.week)).toEqual(["2027-w01"])
    expect(essays[0]?.sets.map(({ set }) => set)).toEqual([
      "2027-w01-rust",
      "2027-w01-rust-2",
      "2027-w01-rust-3",
    ])
    const { waiting } = prepareQuickfire({
      now: week(2),
      ...all,
      keys: all.keys.filter(({ name }) => !name.endsWith("-2.json")),
    })
    expect(waiting.map(({ why }) => why).join()).toContain("2027-w01-rust-2")
  })

  it("never writes a set over a key whose set was never put, and passes that round over", () => {
    const { brief: _never, ...rest } = mailbox([
      { made: put(week(2), ["moves"]) },
    ])
    const bundle = prepareQuickfire({ now: week(2), ...rest, brief: [] })
    expect(rustIn(bundle).id).toBe("2027-w02-rust-2")
    expect(bundle.unread).toEqual([
      {
        name: "quickfire-key-2027-w02-rust.json",
        why: "its set was never put",
      },
    ])
  })
})

/** What the model writes for one card, in the test's own words. */
const card = (n: number, over: object = {}): Record<string, unknown> => ({
  question: `Does case ${n} print?`,
  choices: [
    { text: "yes", right: true, why: "It does." },
    { text: "no", right: false, why: "It does." },
  ],
  concept: { id: `case-${n}`, name: `Case ${n}` },
  proof: [
    {
      kind: "run",
      program: `fn main() { println!("${n}"); }`,
      expect: { outcome: "prints", stdout: `${n}\n` },
    },
  ],
  ...over,
})

const PAGE =
  '<p>Changing a <code>ref</code> doesn&#x27;t<!-- --> re-render.</p><script>"Not said."</script>'

/** Runs each program as printing its own number, and one page of docs. */
const PROVING: Proving = {
  run: (_subject, program) =>
    Promise.resolve({
      run:
        program === "unclosed"
          ? {
              outcome: "compile-error",
              toolchain: "1.100.1",
              code: null,
              // As `prove` gives it: the printed words, and no `diagnostics`.
              stderr:
                "warning: unused\n\nerror: this file contains an unclosed delimiter\n --> main.rs:1:9\n",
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
                  'main.js:1\n\tlocalStorage.setItem("Rendered more hooks")\n\t^\n\nReferenceError: localStorage is not defined\n    at main.js:1:1\n\nNode.js v22.24.0',
              }
            : {
                outcome: "prints",
                toolchain: "1.100.1",
                compileStderr: "",
                stdout: `${/"(\d+)"/.exec(program)?.[1] ?? ""}\n`,
              },
    }),
  page: (url) =>
    Promise.resolve(
      url.endsWith("/gone")
        ? { ok: false, why: "it answered 404" }
        : {
            ok: true,
            html: PAGE,
            at: url.endsWith("/moved") ? "https://example.com/" : url,
          }
    ),
}

/** A bundle owed one Rust set, after `puts`. */
function rustOwed(puts: ReadonlyArray<Put> = []): Bundle {
  const bundle = prepareQuickfire({ now: week(2), ...mailbox(puts) })
  return { ...bundle, sets: [rustIn(bundle)], essays: [] }
}

type Finished = Awaited<ReturnType<typeof finishQuickfire>>

async function finished(
  cards: ReadonlyArray<unknown>,
  bundle = rustOwed(),
  over: { sets?: ReadonlyArray<object>; proving?: Proving } = {}
): Promise<Finished & { ok: boolean }> {
  const made = await finishQuickfire({
    bundle,
    values: {
      schema: "some-ui.quickfire-values/1",
      sets: [{ id: "2027-w02-rust", cards }, ...(over.sets ?? [])],
      essays: [],
    },
    proving: over.proving ?? PROVING,
    published: PUBLISHED,
    commit: "a".repeat(40),
    date: "2027-01-12",
    resumeEmployers: ["Quillmoss"],
  })
  return { ...made, ok: made.problems.length === 0 }
}

const five = (first: object = {}): Array<unknown> =>
  [1, 2, 3, 4, 5].map((n) => card(n, n === 1 ? first : {}))

const docs = (
  says: string,
  url = "https://doc.rust-lang.org/book"
): object => ({
  proof: [{ kind: "docs", url, version: "1.100.1", says }],
})

const REF = "Changing a ref doesn't re-render."

/** A proof that `subject`'s own docs say `says`, at `path`. */
const quoting = (subject: Subject, says: string, path = "page"): object =>
  docs(says, `https://${PROOFS[subject].docs[0] ?? ""}/${path}`)

/** Every subject's set, each card proved by its docs but the first of `subject`'s, which is `first`. */
function fourSets(
  subject: Subject,
  first: object,
  proving = PROVING
): Promise<Finished> {
  const bundle = prepareQuickfire({ now: week(2), ...mailbox([]) })
  return finishQuickfire({
    bundle,
    values: {
      schema: "some-ui.quickfire-values/1",
      sets: SUBJECTS.map((topic) => ({
        id: `2027-w02-${topic}`,
        cards: [1, 2, 3, 4, 5].map((n) =>
          card(n, topic === subject && n === 1 ? first : quoting(topic, REF))
        ),
      })),
      essays: [],
    },
    proving,
    published: PUBLISHED,
    commit: "a".repeat(40),
    date: "2027-01-12",
    resumeEmployers: [],
  })
}

describe("QP1: a card whose key isn't proved is never offered", () => {
  it.each(SUBJECTS)(
    "is so of %s, by its docs and by a run",
    async (subject) => {
      const wrong = {
        proof: [
          {
            kind: "run",
            program: 'fn main() { println!("7"); }',
            expect: { outcome: "prints", stdout: "8\n" },
          },
        ],
      }
      for (const first of [quoting(subject, "It is not said there."), wrong]) {
        const made = await fourSets(subject, first)
        expect(made.problems).toEqual([
          expect.stringContaining(`2027-w02-${subject}, card 1: `),
        ])
        expect(made.files.map(({ name }) => name)).not.toContain(
          setFileName(`2027-w02-${subject}`)
        )
      }
    }
  )

  it("offers the key, then its set, once every card is proved", async () => {
    const made = await finished(five())
    if (!made.ok) throw new Error(made.problems.join("\n"))
    expect(made.files.map(({ name }) => name)).toEqual([
      "quickfire-key-2027-w02-rust.json",
      "quickfire-set-2027-w02-rust.json",
    ])
    expect(JSON.stringify(made.files[1]?.body)).not.toMatch(/It does|fn main/)
  })

  it("offers a later round under its own number, key and set alike", async () => {
    const answered: Put = {
      made: put(week(2), ["a"]),
      picks: ["right"],
      open: true,
    }
    const bundle = prepareQuickfire({ now: week(2), ...mailbox([answered]) })
    const id = "2027-w02-rust-2"
    const { files } = await finishQuickfire({
      bundle,
      values: {
        schema: "some-ui.quickfire-values/1",
        sets: [{ id, cards: five() }],
        essays: [],
      },
      proving: PROVING,
      published: PUBLISHED,
      commit: "a".repeat(40),
      date: "2027-01-12",
      resumeEmployers: [],
    })
    expect(files).toMatchObject([
      { name: `quickfire-key-${id}.json`, body: { set: id } },
      { name: `quickfire-set-${id}.json`, body: { id } },
    ])
  })

  const refused: Array<[string, object, string]> = [
    [
      "a program that does something else",
      {
        proof: [
          {
            kind: "run",
            program: 'fn main() { println!("7"); }',
            expect: { outcome: "prints", stdout: "8\n" },
          },
        ],
      },
      'it printed "7\\n"',
    ],
    [
      "a sentence the page doesn't say",
      docs("It is not said there."),
      "doesn't say",
    ],
    ["a word that is on any page", docs("ref"), "quote the whole sentence"],
    [
      "a page that isn't there",
      docs("It says so on this page.", "https://doc.rust-lang.org/gone"),
      "it answered 404",
    ],
    [
      "someone else's page",
      docs("It says so on this page.", "https://example.com/"),
      "isn't rust's own docs",
    ],
    [
      "a throw that doesn't say why",
      {
        proof: [{ kind: "run", program: "x", expect: { outcome: "panics" } }],
      },
      "says is some of the error's message",
    ],
    [
      "a throw for another reason",
      {
        proof: [
          {
            kind: "run",
            program: "throw",
            expect: { outcome: "throws" },
            says: "Rendered more hooks",
          },
        ],
      },
      "localStorage is not defined",
    ],
    ["a quote of no letters", docs("` ` ` ` ` ` ` ` ` ` `"), "too short"],
    [
      "a page that led off the docs",
      docs("It says so on this page.", "https://doc.rust-lang.org/moved"),
      "led to https://example.com/",
    ],
    [
      "a refusal with no code that doesn't say which",
      {
        proof: [
          {
            kind: "run",
            program: "x",
            expect: { outcome: "compile-error", code: null },
          },
        ],
      },
      "says is some of the error's message",
    ],
    [
      "a refusal with no code for another reason",
      {
        proof: [
          {
            kind: "run",
            program: "unclosed",
            expect: { outcome: "compile-error", code: null },
            says: "cannot find macro",
          },
        ],
      },
      "unclosed delimiter",
    ],
    ["no proof", { proof: [] }, "no proof"],
    [
      "a run it only states",
      {
        proof: [
          { kind: "run", program: "x", run: { ...RUST_RUN, stdout: "" } },
        ],
      },
      "Unrecognized key",
    ],
  ]
  it.each(refused)("refuses %s", async (_, over, problem) => {
    const made = await finished(five(over))
    expect(made.ok ? "" : made.problems.join("\n")).toContain(problem)
  })

  it("takes a refusal with no code that says its own message", async () => {
    const proof = [
      {
        kind: "run",
        program: "unclosed",
        expect: { outcome: "compile-error", code: null },
        says: "contains an unclosed delimiter",
      },
    ]
    expect((await finished(five({ proof }))).problems).toEqual([])
  })

  it("takes a throw that says its own message", async () => {
    const proof = [
      {
        kind: "run",
        program: "throw",
        expect: { outcome: "throws" },
        says: "is not defined",
      },
    ]
    const made = await finished(five({ proof }))
    // The stand-in ran it as TypeScript, which is all that is wrong.
    expect(made.ok ? [] : made.problems).toEqual([
      '2027-w02-rust: card "q1": a typescript run doesn\'t prove rust',
    ])
  })

  it("takes a sentence the page says, however it is marked up", async () => {
    expect(
      (await finished(five(docs("Changing a `ref` doesn’t re-render.")))).ok
    ).toBe(true)
    expect(quoteProblem(PAGE, "Changing a ref does re-render.")).toContain(
      "doesn't say"
    )
  })
})

describe("what a page says", () => {
  const page = (inner: string, quote: string): string | null =>
    quoteProblem(`<main>${inner}</main>`, quote)
  const REFS = "Refs cause a re-render."

  it("is a whole sentence, or several of one paragraph, marked up or not", () => {
    const two =
      "<p>First, a word. Refs <em>cause</em> a <a href=x>re-render</a>. Then more.</p>"
    expect(page(two, REFS)).toBeNull()
    expect(page(two, "Refs cause a re-render")).toBeNull()
    expect(page(two, "Refs cause a re-render. Then more.")).toBeNull()
  })

  it("is never part of one, which may say the opposite", () => {
    const why = page(
      "<p>It is not true that refs cause a re-render.</p>",
      "refs cause a re-render."
    )
    expect(why).toContain("part of a sentence")
    expect(why).toContain("It is not true that refs cause a re-render.")
    expect(page("<p>Refs cause a re-render, never.</p>", REFS)).not.toBeNull()
    expect(
      page("<p>Don't assume that, e.g. Refs cause a re-render.</p>", REFS)
    ).toContain("part of a sentence")
    expect(page("<p>Refs cause a re-render?</p>", REFS)).not.toBeNull()
    expect(
      page("<p>Never think <del>that</del> Refs cause a re-render.</p>", REFS)
    ).not.toBeNull()
  })

  it("is read as a browser reads it, however odd the markup", () => {
    for (const odd of [
      '<p title="a > b">Refs cause a re-render.</p>',
      "<p>Refs <!-- > never --> cause a re-render.</p>",
      "<p>Refs cause a re&#45;render.<p>And no end tag.",
      "<P>Refs <Code>cause</Code> a re-render.</P>",
      "<object>Refs cause a re-render.</object>",
      "<svg><text>Refs cause a re-render.</text></svg>",
    ])
      expect(page(odd, REFS)).toBeNull()
    for (const unseen of [
      "<script>Refs cause a re-render.</script>",
      "<!-- Refs cause a re-render. -->",
      "<scr<script></script>ipt>Refs cause a re-render, never.",
      '<p title="Refs cause a re-render.">No.</p>',
      "<template><p>Refs cause a re-render.</p></template>",
      // Written out, not read from the list the code skips.
      ...["title", "desc", "metadata"].map(
        (tag) => `<p><svg><${tag}>${REFS}</${tag}></svg></p>`
      ),
      ...["annotation", "annotation-xml"].map(
        (tag) =>
          `<math><semantics><mi>x</mi><${tag}>${REFS}</${tag}></semantics></math>`
      ),
      `<ruby>x<rp>${REFS}</rp></ruby>`,
      ...[
        "audio",
        "canvas",
        "datalist",
        "iframe",
        "meter",
        "noembed",
        "noframes",
        "noscript",
        "progress",
        "style",
        "title",
        "video",
      ].map((tag) => `<p><${tag}>${REFS}</${tag}></p>`),
    ])
      expect(page(unseen, REFS)).not.toBeNull()
  })

  it("doesn't run from one element into the next", () => {
    expect(page("<p>Refs cause</p><p>a re-render.</p>", REFS)).not.toBeNull()
    expect(
      page("<li>Refs cause</li><li>a re-render.</li>", REFS)
    ).not.toBeNull()
  })
})

describe("one failure", () => {
  const two = (): Bundle => {
    const bundle = prepareQuickfire({ now: week(2), ...mailbox([]) })
    return {
      ...bundle,
      sets: bundle.sets.filter(({ topic }) =>
        ["rust", "nextjs"].includes(topic)
      ),
    }
  }
  const next = {
    id: "2027-w02-nextjs",
    cards: [1, 2, 3, 4, 5].map((n) =>
      card(
        n,
        docs("Changing a ref doesn't re-render.", "https://nextjs.org/docs")
      )
    ),
  }
  const RUST = [
    "quickfire-key-2027-w02-rust.json",
    "quickfire-set-2027-w02-rust.json",
  ]
  const names = ({ files }: Finished): Array<string> =>
    files.map(({ name }) => name)

  it("costs no other subject when a set isn't written", async () => {
    const both = await finished(five(), two(), { sets: [next] })
    expect([both.problems, names(both)]).toEqual([
      [],
      [
        ...RUST,
        "quickfire-key-2027-w02-nextjs.json",
        "quickfire-set-2027-w02-nextjs.json",
      ],
    ])
    const unwritten = await finished(five(), two())
    expect(names(unwritten)).toEqual(RUST)
    expect(unwritten.problems).toEqual(["2027-w02-nextjs: not written"])
  })

  const deep = "<div>".repeat(12_000)
  const FAILS: Array<[string, "docs" | "run", Partial<Proving>]> = [
    [
      "its page refused",
      "docs",
      { page: () => Promise.resolve({ ok: false, why: "no" }) },
    ],
    [
      "its page thrown",
      "docs",
      { page: () => Promise.reject(new Error("no")) },
    ],
    [
      "its page nested past reading",
      "docs",
      { page: (at) => Promise.resolve({ ok: true, html: deep, at }) },
    ],
    [
      "its page at no address",
      "docs",
      { page: () => Promise.resolve({ ok: true, html: PAGE, at: "" }) },
    ],
    ["its run thrown", "run", { run: () => Promise.reject(new Error("no")) }],
    [
      "its run stopped",
      "run",
      {
        run: () =>
          Promise.resolve({
            run: {
              outcome: "stopped",
              toolchain: "1.100.1",
              compileStderr: "",
              why: "time",
              stdout: "",
              stderr: "",
            },
          }),
      },
    ],
  ]
  const cases = SUBJECTS.flatMap((subject) =>
    FAILS.filter(
      ([, kind]) => kind === "docs" || PROOFS[subject].runs !== null
    ).map(([name, kind, fails]) => ({ subject, name, kind, fails }))
  )

  it.each(cases)(
    "QP2: costs $subject its own set and no other: $name",
    async ({ subject, kind, fails }) => {
      const made = await fourSets(
        subject,
        kind === "run" ? {} : quoting(subject, REF, "fails"),
        {
          run: fails.run ?? PROVING.run,
          page: (url) =>
            (url.endsWith("/fails") ? fails.page : undefined)?.(url) ??
            PROVING.page(url),
        }
      )
      expect(made.problems).toEqual([
        expect.stringContaining(`2027-w02-${subject}, card 1: `),
      ])
      expect(names(made)).toEqual(
        SUBJECTS.filter((topic) => topic !== subject).flatMap((topic) => [
          keyFileName(`2027-w02-${topic}`),
          setFileName(`2027-w02-${topic}`),
        ])
      )
    }
  )

  it("of an essay holds back no set", async () => {
    const bundle = prepareQuickfire({
      now: week(2),
      ...mailbox([{ made: put(week(1), ["moves"]), picks: ["wrong"] }]),
    })
    expect(bundle.essays).toHaveLength(1)
    const made = await finished(five({ concept: undefined }), {
      ...bundle,
      sets: [rustIn(bundle)],
    })
    expect(names(made)).toEqual(RUST)
    expect(made.problems).toEqual(["2027-w01's essay: not written"])
  })
})

describe("a file the mailbox would refuse", () => {
  const carried: Array<[string, string]> = [
    ["a data: address", "data:image/png;base64,iVBOR"],
    ["a Drive link", "See drive.google.com/x"],
    ["no space", "x".repeat(300)],
  ]
  it.each(carried)("is refused before its key goes in: %s", async (_, text) => {
    const made = await finished(
      five({
        choices: [
          { text: "yes", right: true, why: text },
          { text: "no", right: false, why: "It does." },
        ],
      })
    )
    expect(made.ok ? "" : made.problems.join("\n")).toContain(
      "the mailbox would refuse it"
    )
  })

  it("is refused when only its set has it, which its key doesn't", async () => {
    const made = await finished(
      five({ question: "Is data:image/png;base64,iVBOR a picture?" })
    )
    expect(made.ok ? "" : made.problems.join("\n")).toMatch(
      /^quickfire-set-2027-w02-rust\.json: the mailbox would refuse it/
    )
  })

  it("is known by the mailbox's own rules", () => {
    const mailbox = readFileSync(
      new URL(
        "../../../../../../../apps/mailbox/src/shape-checks.ts",
        import.meta.url
      ),
      "utf8"
    ).replace(/=\s+\//g, "= /")
    for (const [name, rule] of Object.entries(CARRIED_RULES))
      expect(mailbox).toContain(`const ${name} = ${String(rule)}`)
  })
})

describe("a card that doesn't fill its slot", () => {
  const missed = rustOwed([{ made: put(week(1), ["moves"]), picks: ["wrong"] }])
  const cases: Array<[string, object, string, Bundle?]> = [
    ["a new fact with no concept", { concept: undefined }, "names its concept"],
    [
      "the same new fact twice",
      { concept: { id: "case-2", name: "Case 2" } },
      "asked already",
    ],
    [
      "a public card's fact",
      { concept: { id: "public", name: "Another" } },
      "asked already",
    ],
    [
      "a question that speaks of its answer",
      { question: "The right answer is null: is it?" },
      "speaks of the right answer",
    ],
    [
      "code no phone's width holds",
      { code: { language: "rust", text: "/".repeat(41) } },
      "2027-w02-rust, card 1: code",
    ],
    [
      "a public card's words",
      { question: "is this one  public?" },
      "same words",
    ],
    ["a company", { question: "Does Quillmoss print?" }, "names Quillmoss"],
    [
      "a missed card asked in the same words",
      { question: "Is it moves, in 2027-w01?", concept: undefined },
      "same words",
      missed,
    ],
    [
      "a missed fact given another concept",
      {},
      "leave its concept out",
      missed,
    ],
  ]
  it.each(cases)("refuses %s", async (_, over, problem, bundle) => {
    const made = await finished(five(over), bundle)
    expect(made.ok ? "" : made.problems.join("\n")).toContain(problem)
  })

  it("asks a missed fact another way, under the concept it had", async () => {
    const made = await finished(five({ concept: undefined }), missed)
    if (!made.ok) throw new Error(made.problems.join("\n"))
    expect(JSON.stringify(made.files[0]?.body)).toContain('"id":"moves"')
  })

  it("refuses a set short of its cards", async () => {
    expect((await finished([card(1)])).ok).toBe(false)
  })
})

describe("the pages a run reads", () => {
  const URL_ONE = "https://react.dev/reference/react/useRef"
  /** Answers each ask with the next of `answers`, the last one again; and the asks made. */
  const site = (
    ...answers: ReadonlyArray<() => Response>
  ): { asked: Array<string>; page: Proving["page"] } => {
    const asked: Array<string> = []
    const page = pageReader(
      (url) => {
        asked.push(url)
        const answer = answers[Math.min(asked.length, answers.length) - 1]
        return answer === undefined
          ? Promise.reject(new Error("no answer"))
          : Promise.resolve(answer())
      },
      () => Promise.resolve()
    )
    return { asked, page }
  }
  const good = (): Response => new Response(PAGE)
  const check = (status: number) => (): Response =>
    new Response("<title>Security Checkpoint</title>", {
      status,
      headers: { "x-vercel-mitigated": "challenge" },
    })

  it("asks for each once, whichever heading a quote links", async () => {
    const { asked, page } = site(good)
    const [first, second] = await Promise.all([
      page(`${URL_ONE}#caveats`),
      page(`${URL_ONE}#usage`),
    ])
    expect(first).toMatchObject({ ok: true, html: PAGE })
    expect(second).toBe(first)
    expect(asked).toEqual([URL_ONE])
  })

  it("never takes a check for bots as the page, whatever its status", async () => {
    for (const status of [403, 200])
      expect(await site(check(status)).page(URL_ONE)).toEqual({
        ok: false,
        why: "the site answered with a check for bots",
      })
    expect((await site(check(403), good).page(URL_ONE)).ok).toBe(true)
  })

  it("says such a page can't be read, never that the quote is wrong", async () => {
    const { page } = site(check(403))
    const made = await finished(
      five(docs("Changing a ref doesn't re-render.")),
      undefined,
      { proving: { ...PROVING, page } }
    )
    const said = made.problems.join("\n")
    expect(said).toContain("can't be read now")
    expect(said).not.toContain("doesn't say")
  })

  it("says an address with no page is the card's to correct, asked once", async () => {
    const { asked, page } = site(() => new Response("", { status: 404 }))
    const made = await finished(
      five(docs("Changing a ref doesn't re-render.")),
      undefined,
      { proving: { ...PROVING, page } }
    )
    expect(made.problems.join("\n")).toContain(
      "doesn't exist: it answered 404; correct the address"
    )
    expect(asked).toHaveLength(1)
    const busy = await site(() => new Response("", { status: 503 })).page(
      URL_ONE
    )
    expect(busy).toEqual({ ok: false, why: "it answered 503" })
  })
})
