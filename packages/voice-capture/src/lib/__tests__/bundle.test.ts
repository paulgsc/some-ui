/**
 * The bundle machine over a spec of its own, for what it adds to a new
 * idea's bundle, whose tests are Studio's (`@some-ui/soundbites`'
 * `lib/idea/__tests__/bundle.test.ts`): a card reached from the screen
 * before the cards, a spec that offers no typing, a need of the spec's own
 * that holds Send, the record Send keeps, and a draft already sent opening
 * on what was sent; and a spec that resends until it closes (RR22).
 */
import type {
  BundleAnswer,
  BundleDraft,
  BundleEvent,
  BundleSpec,
  BundleState,
} from "@voice-capture/lib/bundle"
import { bundleMachine } from "@voice-capture/lib/bundle"
import type { TakeEnded } from "@voice-capture/lib/take-kit"
import type { PatternTake } from "@voice-capture/lib/take-pattern"
import { describe, expect, it } from "vitest"

const AT = "2026-11-09T09:00:00.000Z"
const DUE = "2026-11-16T07:59:00.000Z"
const AFTER = "2026-11-16T08:00:00.000Z"

type Ticket = "QM-1" | "QM-2"

type Sent = {
  readonly id: string
  readonly answers: ReadonlyArray<BundleAnswer<Ticket>>
  readonly passed: ReadonlyArray<Ticket>
  readonly at: string
}

type Kind = {
  readonly item: Ticket
  readonly draft: BundleDraft<Ticket>
  readonly record: Sent
  readonly edit: { readonly type: "none" }
  readonly context: null
  readonly need: "closed"
}

const SPEC: BundleSpec<Kind> = {
  items: ["QM-1", "QM-2"],
  answersOf: (draft, item) => `${draft}:${item}`,
  required: () => false,
  typing: false,
  typedMax: 0,
  withAnswers: (_draft, answers) => answers,
  // A week's draft is named by the week, whatever id the runtime offers.
  fresh: (_id, at) => ({ id: "w46", at, typed: {}, later: [] }),
  edit: (draft) => draft,
  missing: (_draft, at) => (at > DUE ? "closed" : null),
  resumesOnCards: () => false,
  record: (draft, answers, passed, at) => ({
    id: draft.id,
    answers,
    passed,
    at,
  }),
  idOf: (record) => record.id,
  named: (record) =>
    record.answers.flatMap((answer) =>
      answer.take === null ? [] : [answer.take.id]
    ),
  resends: false,
  closed: () => false,
}

const MACHINE = bundleMachine(SPEC)

function run(
  events: ReadonlyArray<BundleEvent<Kind>>,
  start: BundleState<Kind> = MACHINE.initial(null, "next", AT)
): {
  state: BundleState<Kind>
  effects: ReadonlyArray<unknown>
} {
  let state = start
  const effects: Array<unknown> = []
  for (const event of events) {
    const next = MACHINE.stepBundle(state, event)
    state = next.state
    effects.push(...next.effects)
  }
  return { state, effects }
}

const take = (id: string, item: Ticket): PatternTake => ({
  id,
  answers: `w46:${item}`,
  durationMs: 4_000,
  recordedAt: AT,
  standing: "current",
  kept: { place: "phone" },
  waits: true,
})

const opened = (
  takes: ReadonlyArray<PatternTake> = [],
  kept: ReadonlyArray<Sent> = []
): BundleEvent<Kind> => ({
  type: "opened",
  draft: null,
  kept,
  takes,
  context: null,
  id: "fresh",
  at: AT,
})

const ended = (over: Partial<TakeEnded>): TakeEnded => ({
  seq: 1,
  answers: "w46:QM-1",
  ending: "kept",
  id: "t1",
  reason: null,
  unheard: false,
  left: false,
  ...over,
})

describe("the bundle machine, over a spec of its own", () => {
  it("opens a card from the screen before the cards", () => {
    const { state } = run([
      { type: "entered", at: AT },
      opened(),
      { type: "go", index: 1, at: AT },
    ])
    expect(state.screen).toBe("cards")
    expect(state.index).toBe(1)
  })

  it.each([{ ending: "full" }, { ending: "blocked", reason: "full" }] as const)(
    "says there was no room, before it was said or after ($ending) (FP1)",
    (over) => {
      const { state } = run([
        { type: "entered", at: AT },
        opened(),
        { type: "ended", ended: ended({ ...over, id: null }) },
      ])
      expect(MACHINE.cardView(state, "QM-1", false)).toEqual({
        kind: "failed",
        full: true,
      })
    }
  )

  it.each(["full", "failed"] as const)(
    "says nothing on the card of a take held to be tried again (%s), which the app's notice says (VC6)",
    (ending) => {
      const before = run([{ type: "entered", at: AT }, opened()]).state
      const { state } = run(
        [
          { type: "ended", ended: ended({ ending: "failed", id: null }) },
          { type: "ended", ended: ended({ ending, id: null, held: true }) },
        ],
        before
      )
      expect(MACHINE.cardView(state, "QM-1", false)).toEqual(
        MACHINE.cardView(before, "QM-1", false)
      )
    }
  )

  it("offers no typing when the spec offers none", () => {
    const failed = run([
      { type: "entered", at: AT },
      opened(),
      { type: "ended", ended: ended({ ending: "failed", id: null }) },
    ]).state
    expect(MACHINE.cardView(failed, "QM-1", false)).toEqual({
      kind: "failed",
      full: false,
    })
    expect(
      run([{ type: "typeInstead", item: "QM-1", at: AT }], failed).state
    ).toBe(failed)
    // A take kept with no voice heard in it stays the card's take.
    const unheard = run(
      [
        { type: "ended", ended: ended({ unheard: true }) },
        { type: "takes", takes: [take("t1", "QM-1")] },
      ],
      failed
    ).state
    expect(MACHINE.cardView(unheard, "QM-1", false)).toEqual({ kind: "take" })
  })

  it("holds Send on the spec's own need, read when Send is tapped", () => {
    const review = run([
      { type: "entered", at: AT },
      opened([take("t1", "QM-1")]),
      { type: "start", at: AT },
      { type: "review", at: AT },
    ]).state
    expect(MACHINE.missing(review)).toBeNull()
    const late = run([{ type: "send", at: AFTER }], review)
    expect(late.effects).toEqual([])
    expect(MACHINE.missing(late.state)).toBe("closed")
  })

  it("sends each answer's take, and the items with none passed over", () => {
    const review = run([
      { type: "entered", at: AT },
      opened([take("t1", "QM-1")]),
      { type: "start", at: AT },
      { type: "review", at: AT },
    ]).state
    const { effects } = run([{ type: "send", at: AT }], review)
    expect(effects).toEqual([
      {
        type: "send",
        record: {
          id: "w46",
          answers: [{ item: "QM-1", take: { id: "t1", at: AT }, typed: null }],
          passed: ["QM-2"],
          at: AT,
        },
        takes: ["t1"],
      },
    ])
  })

  it("opens a draft already sent on what was sent, never as a second draft", () => {
    const sent: Sent = { id: "w46", answers: [], passed: ["QM-1"], at: AT }
    const { state } = run([{ type: "entered", at: AT }, opened([], [sent])])
    expect(state.screen).toBe("sent")
    expect(state.sent).toBe(sent)
    expect(run([{ type: "review", at: AT }], state).state.screen).toBe("sent")
  })

  it("starts no second draft named as the record just sent", () => {
    const sent: Sent = { id: "w46", answers: [], passed: ["QM-1"], at: AT }
    const { state } = run([{ type: "entered", at: AT }, opened([], [sent])])
    expect(run([{ type: "another", id: "other", at: AT }], state).state).toBe(
      state
    )
  })

  it("keeps the state as it was when a step changes nothing", () => {
    const { state } = run([{ type: "entered", at: AT }, opened()])
    const before = "2026-11-10T09:00:00.000Z"
    expect(run([{ type: "swipe", to: "next", at: before }], state).state).toBe(
      state
    )
  })
})

/** The same week, open until its deadline after a Send (RR22). */
const AGAIN = bundleMachine<Kind>({
  ...SPEC,
  resends: true,
  closed: (_draft, at) => at > DUE,
})

function again(
  events: ReadonlyArray<BundleEvent<Kind>>,
  start: BundleState<Kind> = AGAIN.initial(null, "next", AT)
): { state: BundleState<Kind>; effects: ReadonlyArray<unknown> } {
  let state = start
  const effects: Array<unknown> = []
  for (const event of events) {
    const next = AGAIN.stepBundle(state, event)
    state = next.state
    effects.push(...next.effects)
  }
  return { state, effects }
}

const LATER = "2026-11-10T09:00:00.000Z"

const sentOne: Sent = {
  id: "w46",
  answers: [{ item: "QM-1", take: { id: "t1", at: AT }, typed: null }],
  passed: ["QM-2"],
  at: AT,
}

/** `t1` let go home with `sentOne`; `waits` gone. */
const t1Sent: PatternTake = { ...take("t1", "QM-1"), waits: undefined }

describe("a spec that sends itself (IW20, #3305)", () => {
  const ITSELF = bundleMachine<Kind>({ ...AGAIN.spec, sendsItself: true })
  const step = (
    events: ReadonlyArray<BundleEvent<Kind>>,
    start: BundleState<Kind> = ITSELF.initial(null, "next", AT)
  ): { state: BundleState<Kind>; effects: ReadonlyArray<unknown> } => {
    let state = start
    const effects: Array<unknown> = []
    for (const event of events) {
      const next = ITSELF.stepBundle(state, event)
      state = next.state
      effects.push(...next.effects)
    }
    return { state, effects }
  }
  const t1 = take("t1", "QM-1")
  const on = (
    takes: ReadonlyArray<PatternTake>,
    kept: ReadonlyArray<Sent> = []
  ): BundleState<Kind> =>
    step([
      { type: "entered", at: AT },
      opened(takes, kept),
      { type: "go", index: 0, at: AT },
    ]).state

  it("sends a take as it is kept, and the screen stays where it is", () => {
    const { state, effects } = step([{ type: "sendWaiting", at: AT }], on([t1]))
    expect(effects).toEqual([
      { type: "send", record: sentOne, takes: ["t1"], itself: true },
    ])
    const after = step(
      [{ type: "sentKept", record: sentOne, itself: true }],
      state
    ).state
    expect(after).toEqual({ ...state, sent: sentOne, recorded: ["t1"] })
    expect(after.screen).toBe("cards")
  })

  it("has nothing to send once each take went, nor before the draft is read", () => {
    const send = { type: "sendWaiting", at: LATER } as const
    expect(step([send], on([t1Sent], [sentOne])).effects).toEqual([])
    expect(step([{ type: "entered", at: AT }, send]).effects).toEqual([
      { type: "open" },
    ])
  })

  it("closes a sheet asking to delete a take that goes, and deletes only the take now", () => {
    const asked = step(
      [{ type: "askDelete", item: "QM-1", at: AT }],
      on([t1])
    ).state
    expect(asked.confirm).not.toBeNull()
    const went = step([{ type: "sendWaiting", at: AT }], asked).state
    expect(went.confirm).toBeNull()

    const redo = { ...take("t2", "QM-1"), recordedAt: LATER }
    const { effects } = step(
      [
        { type: "takes", takes: [{ ...t1, standing: "earlier" }, redo] },
        { type: "askDelete", item: "QM-1", at: LATER },
        { type: "confirmed", at: LATER },
      ],
      on([t1])
    )
    expect(effects).toEqual([{ type: "deleteTakes", takes: ["t2"] }])
  })

  it("lets a take said over go though no record can be made", () => {
    const NEEDS = bundleMachine<Kind>({
      ...ITSELF.spec,
      required: () => true,
    })
    const { effects } = NEEDS.stepBundle(on([{ ...t1, standing: "earlier" }]), {
      type: "sendWaiting",
      at: LATER,
    })
    expect(effects).toEqual([{ type: "settle", takes: ["t1"] }])
  })

  it("never deletes the first take of an item whose first is kept (C560), by any way", () => {
    const later = { ...take("t2", "QM-1"), recordedAt: LATER }
    const said = [{ ...t1, standing: "earlier" as const }, later]
    for (const spec of [ITSELF.spec, AGAIN.spec]) {
      const FIRST = bundleMachine<Kind>({ ...spec, keepsFirst: () => true })
      const run = (
        takes: ReadonlyArray<PatternTake>,
        ...taps: ReadonlyArray<BundleEvent<Kind>>
      ): ReadonlyArray<unknown> => {
        let state = on([t1])
        const effects: Array<unknown> = []
        for (const event of [{ type: "takes", takes } as const, ...taps]) {
          const next = FIRST.stepBundle(state, event)
          state = next.state
          effects.push(...next.effects)
        }
        return effects
      }
      const all = [
        { type: "askDeleteAll", at: LATER },
        { type: "confirmed", at: LATER },
      ] as const
      const one = [
        { type: "askDelete", item: "QM-1", at: LATER },
        { type: "confirmed", at: LATER },
      ] as const
      expect(run([t1], ...one)).toEqual([])
      expect(run([t1], ...all)).toEqual([{ type: "deleteAll", takes: [] }])
      expect(run(said, ...one)).toEqual([
        { type: "deleteTakes", takes: ["t2"] },
      ])
      expect(run(said, ...all)).toEqual([{ type: "deleteAll", takes: ["t2"] }])
    }
  })

  it("names a take a build before it let go with no Send, once", () => {
    const send = { type: "sendWaiting", at: AT } as const
    const { state, effects } = step([send], on([t1Sent]))
    expect(effects).toEqual([
      { type: "send", record: sentOne, takes: ["t1"], itself: true },
    ])
    expect(
      step([{ type: "sentKept", record: sentOne, itself: true }, send], state)
        .effects
    ).toEqual([])
  })

  it("lets go again a take its record names that didn't go, with no new record", () => {
    expect(
      step([{ type: "sendWaiting", at: LATER }], on([t1], [sentOne])).effects
    ).toEqual([{ type: "settle", takes: ["t1"] }])
  })

  it("lets a take kept as the draft closed go home, in no record", () => {
    expect(
      step([{ type: "sendWaiting", at: AFTER }], on([t1])).effects
    ).toEqual([{ type: "settle", takes: ["t1"] }])
  })

  it("deletes no take said again before it went: both go", () => {
    const redo = { ...take("t2", "QM-1"), recordedAt: LATER }
    const { effects } = step(
      [
        { type: "takes", takes: [{ ...t1, standing: "earlier" }, redo] },
        { type: "sendWaiting", at: LATER },
      ],
      on([t1])
    )
    expect(effects).not.toContainEqual(
      expect.objectContaining({ type: "drop" })
    )
    expect(effects.at(-1)).toMatchObject({ type: "send", takes: ["t2", "t1"] })
  })

  it("is off for every other spec: a take waits for Send", () => {
    const open = again([{ type: "entered", at: AT }, opened([t1])]).state
    expect(again([{ type: "sendWaiting", at: AT }], open).effects).toEqual([])
  })
})

describe("an item whose every take is kept (C783)", () => {
  const KEEPS = bundleMachine<Kind>({
    ...SPEC,
    keepsEvery: (answers: string) => answers.endsWith(":QM-1"),
  })
  const step = (
    events: ReadonlyArray<BundleEvent<Kind>>,
    start: BundleState<Kind>
  ): { state: BundleState<Kind>; effects: ReadonlyArray<unknown> } => {
    let state = start
    const effects: Array<unknown> = []
    for (const event of events) {
      const next = KEEPS.stepBundle(state, event)
      state = next.state
      effects.push(...next.effects)
    }
    return { state, effects }
  }

  it("drops no take a Redo replaced, and deletes none, while the other items' go as before", () => {
    const first = take("t1", "QM-1")
    const open = step(
      [
        { type: "entered", at: AT },
        opened([first]),
        { type: "go", index: 0, at: AT },
      ],
      KEEPS.initial(null, "next", AT)
    ).state
    const redo = { ...take("t2", "QM-1"), recordedAt: LATER }
    const said = step(
      [{ type: "takes", takes: [{ ...first, standing: "earlier" }, redo] }],
      open
    )
    expect(said.effects).not.toContainEqual(
      expect.objectContaining({ type: "drop" })
    )
    const other = take("t3", "QM-2")
    const deleted = step(
      [
        {
          type: "takes",
          takes: [{ ...first, standing: "earlier" }, redo, other],
        },
        { type: "askDeleteAll", at: LATER },
        { type: "confirmed", at: LATER },
      ],
      said.state
    )
    expect(deleted.effects).toContainEqual({ type: "deleteAll", takes: ["t3"] })
  })

  it("keeps such a take of an earlier draft that its kept record doesn't name, where any other goes", () => {
    const earlier = (id: string, item: Ticket): PatternTake => ({
      ...take(id, item),
      answers: `w45:${item}`,
    })
    const w45: Sent = { id: "w45", answers: [], passed: [], at: AT }
    const opening = step(
      [
        { type: "entered", at: AT },
        opened([earlier("old1", "QM-1"), earlier("old2", "QM-2")], [w45]),
      ],
      KEEPS.initial(null, "next", AT)
    )
    expect(opening.effects).toContainEqual({ type: "drop", takes: ["old2"] })
  })
})

describe("a take a start brought back, no take said over it knowing of it (KS1)", () => {
  const back: PatternTake = { ...take("t1", "QM-1"), broughtBack: true }
  const later = { ...take("t2", "QM-1"), recordedAt: LATER }
  const { waits: _waits, ...laterSent } = later
  const dropped = (takes: ReadonlyArray<PatternTake>): ReadonlyArray<unknown> =>
    again([
      { type: "entered", at: AT },
      opened([]),
      { type: "takes", takes },
    ]).effects.filter(
      (effect) => Reflect.get(Object(effect), "type") === "drop"
    )
  const DROP = [{ type: "drop", takes: ["t1"] }]

  it.each<[string, ReadonlyArray<PatternTake>, ReadonlyArray<unknown>]>([
    ["waits while the later answer waits", [back, later], []],
    ["is cleared up once the later answer was sent", [back, laterSent], DROP],
    ["stays as the answer where none is later", [back], []],
    [
      "is a draft as any other once said again",
      [{ ...back, standing: "earlier" }, later],
      DROP,
    ],
    [
      "where one never moved aside goes at once",
      [take("t1", "QM-1"), later],
      DROP,
    ],
  ])("%s", (_, takes, effects) => {
    expect(dropped(takes)).toEqual(effects)
  })
})

describe("a spec that resends, until it closes (RR22)", () => {
  it("opens a week sent on the screen before the cards, beside its last send, its draft kept", () => {
    const draft = { id: "w46", at: AT, typed: {}, later: ["QM-2" as const] }
    const second: Sent = { ...sentOne, at: LATER }
    const { state, effects } = again([
      { type: "entered", at: AT },
      {
        type: "opened",
        draft,
        kept: [sentOne, second],
        takes: [t1Sent],
        context: null,
        id: "fresh",
        at: AT,
      },
    ])
    expect(state.screen).toBe("intro")
    expect(state.sent).toBe(second)
    expect(state.draft).toEqual(draft)
    expect(effects).not.toContainEqual({ type: "keepDraft", draft: null })
  })

  it("sends again only once something changed, a take said again included", () => {
    const open = again([
      { type: "entered", at: AT },
      opened([t1Sent], [sentOne]),
      { type: "review", at: LATER },
    ]).state
    expect(AGAIN.missing(open)).toBe("unchanged")
    expect(again([{ type: "send", at: LATER }], open).effects).toEqual([])
    const redo: PatternTake = {
      ...take("t2", "QM-1"),
      recordedAt: LATER,
    }
    const said = again(
      [
        {
          type: "takes",
          takes: [{ ...t1Sent, standing: "earlier" }, redo],
        },
      ],
      open
    ).state
    expect(AGAIN.missing(said)).toBeNull()
    expect(again([{ type: "send", at: LATER }], said).effects).toEqual([
      {
        type: "send",
        record: {
          id: "w46",
          answers: [
            { item: "QM-1", take: { id: "t2", at: LATER }, typed: null },
          ],
          passed: ["QM-2"],
          at: LATER,
        },
        takes: ["t2"],
      },
    ])
  })

  it("never deletes a take that left the phone", () => {
    const open = again([
      { type: "entered", at: AT },
      opened([t1Sent], [sentOne]),
      { type: "go", index: 0, at: AT },
    ]).state
    expect(
      again([{ type: "askDelete", item: "QM-1", at: AT }], open).state
    ).toMatchObject({ confirm: null })
    const redo = { ...take("t2", "QM-1"), recordedAt: LATER }
    const both = again(
      [
        { type: "takes", takes: [{ ...t1Sent, standing: "earlier" }, redo] },
        { type: "askDelete", item: "QM-1", at: LATER },
        { type: "confirmed", at: LATER },
      ],
      open
    )
    expect(both.effects).toContainEqual({ type: "deleteTakes", takes: ["t2"] })
    const all = again(
      [
        { type: "askDeleteAll", at: LATER },
        { type: "confirmed", at: LATER },
      ],
      both.state
    )
    expect(all.effects).toContainEqual({ type: "deleteAll", takes: ["t2"] })
  })

  it("never deletes or drops a take a kept send names, though letting it go home failed", () => {
    // `t1` still waits: the Send kept the record, the release didn't hold.
    const waiting = take("t1", "QM-1")
    const open = again([
      { type: "entered", at: AT },
      opened([waiting], [sentOne]),
      { type: "go", index: 0, at: AT },
    ]).state
    expect(open.recorded).toEqual(["t1"])
    const redo = { ...take("t2", "QM-1"), recordedAt: LATER }
    const said = again(
      [{ type: "takes", takes: [{ ...waiting, standing: "earlier" }, redo] }],
      open
    )
    expect(said.effects).not.toContainEqual(
      expect.objectContaining({ type: "drop" })
    )
    const both = again(
      [
        { type: "askDelete", item: "QM-1", at: LATER },
        { type: "confirmed", at: LATER },
        { type: "askDeleteAll", at: LATER },
        { type: "confirmed", at: LATER },
      ],
      said.state
    )
    expect(both.effects).toContainEqual({ type: "deleteTakes", takes: ["t2"] })
    expect(both.effects).toContainEqual({ type: "deleteAll", takes: ["t2"] })
  })

  describe("records kept while the page is open (#4228)", () => {
    const joined: Sent = {
      ...sentOne,
      at: LATER,
      passed: [],
    }
    const stepped = (
      state: BundleState<Kind>,
      kept: ReadonlyArray<Sent> | null
    ): BundleState<Kind> => {
      const next = AGAIN.stepBundle(state, { type: "recordsKept", kept })
      expect(next.effects).toEqual([])
      return next.state
    }
    const open = (screen: BundleState<Kind>["screen"]): BundleState<Kind> => ({
      ...AGAIN.stepBundle(
        AGAIN.stepBundle(AGAIN.initial(null, "next", AT), {
          type: "entered",
          at: AT,
        }).state,
        opened([], [sentOne])
      ).state,
      screen,
    })

    it.each(["intro", "cards", "review", "sent"] as const)(
      "shows the last of its own on %s, a take under way or not, and nothing else moves",
      (screen) => {
        for (const busy of [false, true]) {
          const before = { ...open(screen), busy }
          const after = stepped(before, [
            sentOne,
            joined,
            { ...sentOne, id: "w47" },
          ])
          expect(after).toEqual({
            ...before,
            sent: joined,
            recorded: after.recorded,
          })
          expect(after.recorded).toEqual(
            expect.arrayContaining([...before.recorded])
          )
        }
      }
    )

    it("changes nothing with nothing new, nothing of its own or nothing readable, or before the page has opened", () => {
      const now = open("cards")
      expect(stepped(now, [sentOne])).toBe(now)
      expect(stepped(now, [{ ...joined, id: "w47" }])).toBe(now)
      expect(stepped(now, null)).toBe(now)
      for (const screen of ["loading", "unreadable"] as const) {
        const before = open(screen)
        expect(stepped(before, [sentOne, joined])).toBe(before)
      }
    })
  })

  describe("BD1: opening a week drops no take of another", () => {
    const names = (id: string, takes: ReadonlyArray<string>): Sent => ({
      id,
      answers: takes.map((each) => ({
        item: "QM-1",
        take: { id: each, at: AT },
        typed: null,
      })),
      passed: ["QM-2"],
      at: AT,
    })
    const other = (id: string, item: Ticket, over = {}): PatternTake => ({
      ...take(id, item),
      answers: `w45:${item}`,
      ...over,
    })
    const sends = {
      none: [],
      "one, of another take": [names("w45", ["s1"])],
      "two, each of another take": [names("w45", ["s1"]), names("w45", ["s2"])],
      "two, the later of it": [names("w45", ["s1"]), names("w45", ["u1"])],
      "two, the first of it": [names("w45", ["u1"]), names("w45", ["s2"])],
    }
    const takes = {
      "said again since": [other("u1", "QM-1")],
      "first said since": [other("u1", "QM-2")],
      "replaced since": [
        other("u1", "QM-1", { standing: "earlier" }),
        other("u2", "QM-1", { recordedAt: LATER }),
      ],
    }
    for (const [sent, kept] of Object.entries(sends)) {
      for (const [said, waiting] of Object.entries(takes)) {
        for (const mine of [[], [sentOne]]) {
          it(`sent ${sent}, a take ${said}, this week ${mine.length === 0 ? "unsent" : "sent"}`, () => {
            const { effects } = again([
              { type: "entered", at: AT },
              opened(waiting, [...kept, ...mine]),
              { type: "takes", takes: waiting },
            ])
            expect(effects).not.toContainEqual(
              expect.objectContaining({ type: "drop" })
            )
          })
        }
      }
    }

    it("a take answers an item only the other week asks", () => {
      const waiting = [other("u1", "QM-1", { answers: "w45:QM-9" })]
      const { effects } = again([
        { type: "entered", at: AT },
        opened(waiting, [names("w45", ["s1"]), sentOne]),
        { type: "takes", takes: waiting },
      ])
      expect(effects).not.toContainEqual(
        expect.objectContaining({ type: "drop" })
      )
    })

    it("still drops this week's own take once a newer one is kept for its answer", () => {
      const { effects } = again([
        { type: "entered", at: AT },
        opened(
          [
            { ...take("t2", "QM-1"), standing: "earlier" },
            { ...take("t3", "QM-1"), recordedAt: LATER },
            other("u1", "QM-1"),
          ],
          [sentOne, names("w45", ["s1"])]
        ),
      ])
      expect(effects).toContainEqual({ type: "drop", takes: ["t2"] })
    })
  })

  describe("a take another phone's newer one stands over (#4049)", () => {
    // The week's record names the other phone's take of QM-1, as a join does.
    const JOINED = bundleMachine<Kind>({
      ...SPEC,
      resends: true,
      closed: (_draft, at) => at > DUE,
      record: (draft, _answers, _passed, at) => ({
        ...sentOne,
        id: draft.id,
        at,
        answers: [
          { item: "QM-1", take: { id: "theirs", at: LATER }, typed: null },
        ],
      }),
    })
    const joined = (
      events: ReadonlyArray<BundleEvent<Kind>>,
      start: BundleState<Kind> = JOINED.initial(null, "next", AT)
    ): { state: BundleState<Kind>; effects: ReadonlyArray<unknown> } => {
      let state = start
      const effects: Array<unknown> = []
      for (const event of events) {
        const next = JOINED.stepBundle(state, event)
        state = next.state
        effects.push(...next.effects)
      }
      return { state, effects }
    }
    const mine = take("mine", "QM-1")
    const record: Sent = {
      ...sentOne,
      answers: [
        { item: "QM-1", take: { id: "theirs", at: LATER }, typed: null },
      ],
    }
    const redo = { ...take("redo", "QM-1"), recordedAt: LATER }
    const replaced: ReadonlyArray<PatternTake> = [
      { ...mine, standing: "earlier" },
      redo,
    ]
    const open = (): BundleState<Kind> =>
      joined([
        { type: "entered", at: AT },
        opened([mine], [record]),
        { type: "review", at: LATER },
      ]).state

    it("goes home with the Send, which is offered for it alone, its draft saying so first", () => {
      expect(JOINED.missing(open())).toBeNull()
      const { effects } = joined([{ type: "send", at: LATER }], open())
      expect(effects).toEqual([
        {
          type: "keepDraft",
          draft: { id: "w46", at: AT, typed: {}, later: [], owed: ["mine"] },
        },
        {
          type: "send",
          record: { ...record, at: LATER },
          takes: ["theirs", "mine"],
        },
      ])
    })

    it("is never deleted when the phone couldn't let it go, and goes at the next opening", () => {
      const sent = joined(
        [
          { type: "send", at: LATER },
          { type: "sentKept", record },
        ],
        open()
      ).state
      expect(JOINED.missing(sent)).toBe("unchanged")
      expect(
        joined([{ type: "takes", takes: replaced }], sent).effects
      ).toEqual([])
      const again = joined([
        { type: "entered", at: LATER },
        {
          type: "opened",
          draft: sent.draft,
          kept: [record],
          takes: replaced,
          context: null,
          id: "fresh",
          at: LATER,
        },
      ])
      expect(again.effects).toContainEqual({ type: "settle", takes: ["mine"] })
      expect(again.effects).not.toContainEqual(
        expect.objectContaining({ type: "drop" })
      )
    })

    it("stays owed when a later Send owes another, kept or not", () => {
      const sent = joined(
        [
          { type: "send", at: LATER },
          { type: "sentKept", record },
          { type: "takes", takes: replaced },
          { type: "back", at: LATER },
          { type: "review", at: LATER },
          { type: "send", at: LATER },
        ],
        open()
      ).state
      expect(sent.draft.owed).toEqual(["mine", "redo"])
      expect(
        joined([{ type: "sentKept", record: null }], sent).state.draft.owed
      ).toEqual(["mine"])
      expect(
        joined([{ type: "sentKept", record }], sent).state.draft.owed
      ).toEqual(["mine", "redo"])
    })

    it("stays owed, and undeleted, through Delete all", () => {
      const { state, effects } = joined(
        [
          { type: "send", at: LATER },
          { type: "sentKept", record },
          { type: "askDeleteAll", at: LATER },
          { type: "confirmed", at: LATER },
          { type: "deletedAll", deleted: true, id: "next", at: LATER },
        ],
        open()
      )
      expect(effects).toContainEqual({ type: "deleteAll", takes: [] })
      expect(state.draft.owed).toEqual(["mine"])
      expect(effects.at(-1)).toEqual({ type: "keepDraft", draft: state.draft })
    })

    it("is owed nothing when the Send couldn't be kept, and is offered again", () => {
      const { state, effects } = joined(
        [
          { type: "send", at: LATER },
          { type: "sentKept", record: null },
        ],
        open()
      )
      expect(state.draft.owed).toBeUndefined()
      expect(effects.at(-1)).toEqual({ type: "keepDraft", draft: state.draft })
      expect(JOINED.missing(state)).toBeNull()
    })
  })

  it("goes back to the week from what was just sent", () => {
    const { state } = again([
      { type: "entered", at: AT },
      opened([t1Sent], [sentOne]),
      { type: "sentKept", record: sentOne },
    ])
    expect(state.screen).toBe("sent")
    expect(again([{ type: "back", at: AT }], state).state.screen).toBe("intro")
  })

  it("once closed, records, deletes and sends nothing, and still plays", () => {
    const open = again([
      { type: "entered", at: AT },
      opened([t1Sent, take("t2", "QM-2")], [sentOne]),
      { type: "go", index: 1, at: AT },
    ]).state
    for (const tap of [
      { type: "tap", item: "QM-2", at: AFTER },
      { type: "askDelete", item: "QM-2", at: AFTER },
      { type: "askDeleteAll", at: AFTER },
      { type: "review", at: AFTER },
      { type: "send", at: AFTER },
      { type: "later", item: "QM-2", at: AFTER },
    ] as const) {
      const step = again([tap], open)
      expect(step.effects).toEqual([])
      expect(step.state).toEqual({ ...open, at: AFTER })
    }
    expect(
      again([{ type: "play", take: "t1", at: AFTER }], open).effects
    ).toEqual([{ type: "play", take: "t1" }])
  })

  it("stops a take under way at the deadline on its own button", () => {
    const busy = again([
      { type: "entered", at: AT },
      opened([t1Sent], [sentOne]),
      { type: "go", index: 0, at: AT },
      { type: "busy", busy: true },
    ]).state
    expect(
      again([{ type: "tap", item: "QM-1", at: AFTER }], busy).effects
    ).toEqual([{ type: "tap", answers: "w46:QM-1", supersedes: null }])
  })
})
