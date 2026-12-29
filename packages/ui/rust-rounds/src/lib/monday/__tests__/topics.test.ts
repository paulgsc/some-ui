import type { Week } from "@rust-rounds/lib/formats/week"
import { WeekSchema } from "@rust-rounds/lib/formats/week"
import { TYPESCRIPT_RUNS } from "@rust-rounds/lib/monday/sample/typescript"
import {
  AREAS,
  chooseTopics,
  referencesOf,
  SEEDS_MOST,
} from "@rust-rounds/lib/monday/topics"
import type { Seed } from "@rust-rounds/lib/monday/topics"
import { QUILLMOSS_WEEK } from "@rust-rounds/lib/sample-week"
import type { DueConcept } from "@some-ui/video-render/decay"
import { describe, expect, it } from "vitest"

const seed = (at: string): Seed => ({
  week: "2026-w46",
  at,
  text: "error",
  said: null,
})

const touching = (id: string, ...concepts: Array<string>): Week => ({
  ...QUILLMOSS_WEEK,
  id,
  tickets: QUILLMOSS_WEEK.tickets.map((ticket, i) => ({
    ...ticket,
    concepts:
      concepts[i] === undefined
        ? ticket.concepts
        : [{ id: concepts[i], name: concepts[i] }],
  })),
})

describe("chooseTopics", () => {
  it("names each area once", () => {
    expect(new Set(AREAS.map((a) => a.id)).size).toBe(AREAS.length)
  })

  it("takes the areas no week touched first, in the table's order", () => {
    const { topics } = chooseTopics({
      typescript: false,
      weeks: [QUILLMOSS_WEEK],
      focus: [],
      seeds: [],
      due: [],
    })
    expect(topics.map((t) => t.id)).toEqual([
      "moves-out-of-collections",
      "aliasing-and-mutation",
    ])
  })

  it("then the area touched longest ago", () => {
    const untouched = AREAS.filter((a) => a.language === "rust").map(
      (a) => a.id
    )
    const weeks = [
      touching(
        "2026-w40",
        untouched[0] ?? "",
        untouched[1] ?? "",
        untouched[2] ?? ""
      ),
      // Every other area, touched later.
      ...untouched
        .slice(3)
        .map((id, i) => touching(`2026-w${41 + i}`, id, id, id)),
    ]
    const { topics } = chooseTopics({
      typescript: false,
      weeks,
      focus: [],
      seeds: [],
      due: [],
    })
    expect(topics.map((t) => t.id)).toEqual(untouched.slice(0, 2))
  })

  it("puts what the decay record marks due before any area", () => {
    const { topics } = chooseTopics({
      typescript: false,
      weeks: [],
      focus: [],
      seeds: [],
      due: [
        {
          id: "send-and-sync",
          name: "Send and Sync",
          why: "decayed",
          last: "2026-w44",
        },
      ],
    })
    expect(topics.map((t) => [t.id, t.why, t.reference])).toEqual([
      ["send-and-sync", "due", "rustonomicon"],
      ["borrows-into-a-reused-buffer", "area", "ownership-inventory"],
    ])
  })

  /** The topics of the first week with TypeScript (RR41). */
  const from = (
    given: Partial<Parameters<typeof chooseTopics>[0]>
  ): Array<[string, string | null, string]> =>
    chooseTopics({
      typescript: true,
      weeks: [],
      focus: [],
      seeds: [],
      due: [],
      ...given,
    }).topics.map(({ id, language, why }) => [id, language, why])
  const due = (id: string): DueConcept => ({
    id,
    name: id,
    why: "decayed",
    last: "2026-w50",
  })
  /** A week whose first ticket, on `concept`, is written in TypeScript. */
  const weekInTypeScript = (concept: string): Week => {
    const [first, ...rest] = touching("2026-w50", concept).tickets
    if (first === undefined) throw new Error("the sample has a ticket")
    const written = {
      ...first,
      language: "typescript",
      expect: { outcome: "throws" },
      ran: TYPESCRIPT_RUNS["TB-104"],
    }
    return WeekSchema.parse({
      ...QUILLMOSS_WEEK,
      id: "2026-w50",
      tickets: [written, ...rest],
    })
  }
  const RUST = ["borrows-into-a-reused-buffer", "rust", "area"]
  const TYPESCRIPT = ["ts-discriminated-unions", "typescript", "area"]

  it("gives every week one topic in each language, where there is room", () => {
    expect(from({})).toEqual([RUST, TYPESCRIPT])
    expect(from({ due: [due("drop-order"), due("send-and-sync")] })).toEqual([
      ["drop-order", "rust", "due"],
      TYPESCRIPT,
    ])
    expect(from({ due: [due("drop-order"), due("ts-promise-order")] })).toEqual(
      [
        ["drop-order", "rust", "due"],
        ["ts-promise-order", "typescript", "due"],
      ]
    )
    // A second TypeScript one waits for the Rust one due after it.
    expect(
      from({
        due: ["ts-promise-order", "ts-total-tables", "drop-order"].map(due),
      })
    ).toEqual([
      ["ts-promise-order", "typescript", "due"],
      ["drop-order", "rust", "due"],
    ])
    expect(from({ due: [due("ts-promise-order")] })).toEqual([
      ["ts-promise-order", "typescript", "due"],
      RUST,
    ])
  })

  it("takes no TypeScript topic, however long due, in a week that holds none", () => {
    expect(from({ typescript: false, due: [due("ts-promise-order")] })).toEqual(
      [RUST, ["moves-out-of-collections", "rust", "area"]]
    )
    // One no area names is known by the ticket that touched it.
    expect(
      from({
        typescript: false,
        weeks: [weekInTypeScript("mine")],
        due: [due("mine"), due("drop-order")],
      }).map(([id]) => id)
    ).toEqual(["drop-order", "moves-out-of-collections"])
  })

  it("judges each language a week holds by a reference of its own", () => {
    const both = [{}, { language: "typescript" as const }]
    expect(referencesOf(["rustonomicon"], both)).toEqual([
      "rustonomicon",
      "typescript-handbook",
    ])
    expect(referencesOf(["ecmascript"], both)).toEqual([
      "rust-reference",
      "ecmascript",
    ])
    expect(referencesOf([], [{}])).toEqual(["rust-reference"])
  })

  it("keeps the one place three seeds leave for TypeScript", () => {
    const seeds = ["2026-11-10", "2026-11-11", "2026-11-12"].map((day) =>
      seed(`${day}T09:00:00Z`)
    )
    expect(from({ seeds, due: [due("drop-order")] })).toEqual([TYPESCRIPT])
  })

  it("reads a concept outside the areas by the ticket that last touched it", () => {
    const week = weekInTypeScript("mine")
    expect(from({ weeks: [week], due: [due("mine")] })[0]).toEqual([
      "mine",
      "typescript",
      "due",
    ])
  })

  it(`seeds at most ${SEEDS_MOST} pasted errors, oldest first, leaving one topic`, () => {
    const seeds = [
      "2026-11-13T09:00:00Z",
      "2026-11-10T09:00:00Z",
      "2026-11-12T09:00:00-08:00",
      "2026-11-11T09:00:00Z",
    ].map(seed)
    const choice = chooseTopics({
      typescript: false,
      weeks: [],
      focus: [],
      seeds,
      due: [],
    })
    expect(choice.seeds.map((s) => s.at)).toEqual([
      "2026-11-10T09:00:00Z",
      "2026-11-11T09:00:00Z",
      "2026-11-12T09:00:00-08:00",
    ])
    expect(choice.notSeeded.map((s) => s.at)).toEqual(["2026-11-13T09:00:00Z"])
    expect(choice.topics).toHaveLength(1)
  })
})
