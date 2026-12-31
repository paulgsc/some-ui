import { readFileSync } from "node:fs"
import {
  essayWeekOf,
  quickfireEssay,
} from "@interview-week/lib/quickfire/essay"
import { offer } from "@interview-week/lib/quickfire/key"
import {
  essayOwed,
  indexSets,
  TAUGHT_MOST,
} from "@interview-week/lib/quickfire/owed"
import type { EssayOwed, SetRecord } from "@interview-week/lib/quickfire/owed"
import type { QuickfireWords } from "@interview-week/lib/quickfire/words"
import { QUIZ_MOST } from "@some-ui/burn-ins/contract"
import {
  cardsScenes,
  estimatedCardsMs,
  estimatedMs,
  QUICKFIRE_MOST_MS,
} from "@some-ui/video-render"
import type { CutList } from "@some-ui/video-render"
import { describe, expect, it } from "vitest"

const NOW = new Date("2027-01-12T12:00:00-08:00")

const text = (name: string): string =>
  readFileSync(new URL(name, import.meta.url), "utf8")

type Card = Record<string, unknown> & { proof: Array<object> }
type Written = { topic: string; cards: Array<Card> }
const SAMPLE: Array<Written> = JSON.parse(text("../sample.json"))
const WORDS: QuickfireWords = JSON.parse(text("../sample-words.json"))
/** The sample essay, kept as a showcase the video packages draw. */
const SHOWCASE: CutList = JSON.parse(
  text(
    "../../../../../../video-render/src/sample/videos/quickfire/cut-list.json"
  )
)

const offered = (
  written: unknown,
  round = 1
): Extract<ReturnType<typeof offer>, { ok: true }> => {
  const made = offer(written, NOW, "claude-routine", round)
  if (!made.ok) throw new Error(made.problems.join("\n"))
  return made
}

const topicOf = (topic: string): Written | undefined =>
  SAMPLE.find((set) => set.topic === topic)
const RUST = offered(topicOf("rust"))
const TYPESCRIPT = offered(topicOf("typescript"))
type Made = typeof TYPESCRIPT

const AT = "2027-01-13T09:00:00-08:00"
type RecordCard = SetRecord["cards"][number]

/** Home's record of a set of two cards, closed. */
const record = (
  cards: ReadonlyArray<Partial<RecordCard>>,
  set = TYPESCRIPT.set
): SetRecord => ({
  set: set.id,
  opens: set.opens,
  due: set.due,
  closed: true,
  cards: set.cards.map(({ id }, i) => ({
    card: id,
    pick: null,
    picks: [],
    takes: [],
    ...cards[i],
  })),
})

type Transcript = Parameters<typeof essayOwed>[0]["transcripts"][number]

const heard = (note: string, said: string, verdict?: string): Transcript => ({
  name: `transcript-${note}-1.json`,
  body: {
    schema: "some-ui.voice-transcript/1",
    note,
    text: said,
    ...(verdict === undefined ? {} : { verdict: { kind: verdict } }),
  },
})

type SetHeld = Parameters<typeof essayOwed>[0]["sets"][number]

/** A set as the essay is asked for it, home's record closed unless `held` says. */
const held = (
  made: Made,
  cards: ReadonlyArray<Partial<RecordCard>> = [],
  over: Partial<SetRecord> = {}
): SetHeld => ({
  set: made.set,
  key: made.key,
  record: { ...record(cards, made.set), ...over },
})

const owedOf = (
  sets: ReadonlyArray<SetHeld>,
  transcripts: ReadonlyArray<Transcript> = []
): ReturnType<typeof essayOwed> =>
  essayOwed({ week: "2027-w02", sets, transcripts })

const ready = (...args: Parameters<typeof owedOf>): EssayOwed => {
  const owed = owedOf(...args)
  if (!owed.ok) throw new Error(owed.why)
  if (owed.essay === null) throw new Error("nothing was picked or said")
  return owed.essay
}

const essayOf = (
  owed: EssayOwed,
  words: unknown
): ReturnType<typeof quickfireEssay> =>
  quickfireEssay({
    owed,
    words,
    commit: "86ed76f",
    date: "2027-01-18",
    resumeEmployers: [],
  })

const made = (owed: EssayOwed, words: unknown): CutList => {
  const essay = essayOf(owed, words)
  if (!essay.ok) throw new Error(essay.problems.join("\n"))
  return essay.body
}

const problemsOf = (owed: EssayOwed, words: unknown): string => {
  const essay = essayOf(owed, words)
  return essay.ok ? "" : essay.problems.join("\n")
}

/** Everything a shot shows and says. */
const shotText = (cut: CutList, id: string): string =>
  JSON.stringify(cut.shots.find((s) => s.id === id))

const D = { choice: "D", at: "2027-01-13T08:00:00-08:00" }
const WRONG = { pick: D, takes: [{ take: "t1", recordedAt: AT }] }
const SAID = heard("t1", "I think it waits for each one, in order.")
/** The sample's week: a wrong pick with its reason on TypeScript's first card, and nothing else. */
const WEEK = [held(TYPESCRIPT, [WRONG]), held(RUST)]
/** One pick, on a set's first card, and nothing said: the least a week owes an essay for. */
const PICKED: ReadonlyArray<Partial<RecordCard>> = [
  { pick: { choice: "A", at: AT } },
]
/** The same with nothing said, and TypeScript's cards left alone. */
const SILENT = [held(TYPESCRIPT), held(RUST, PICKED)]
const FIRST = "typescript-q1"

/** The words with no reply, for a week with no reason said. */
const QUIET: QuickfireWords = {
  ...WORDS,
  sets: WORDS.sets.map(({ set, cards }) => ({
    set,
    cards: cards.map(({ reply: _reply, ...card }) => card),
  })),
}

describe("a closed week's essay", () => {
  it("asks, plays the owner's reason, then teaches, language by language, and is the showcase", () => {
    const owed = ready(WEEK, [SAID])
    const essay = essayOf(owed, WORDS)
    expect(essay.ok && [essay.name, essay.leftOut]).toEqual([
      "cards-essay-quickfire-2027-w02-2027-01-18.json",
      [],
    ])
    const cut = made(owed, WORDS)
    expect(cut.shots.map(({ id }) => id)).toEqual([
      "intro",
      "rust-q1",
      "rust-q1-answer",
      "rust-q2",
      "rust-q2-answer",
      "typescript-q1",
      "typescript-q1-why",
      "typescript-q1-answer",
      "typescript-q2",
      "typescript-q2-answer",
      "close",
    ])
    expect(shotText(cut, `${FIRST}-why`)).toContain('"take":"t1"')
    expect(cut).toEqual(SHOWCASE)
  })

  it("opens a chapter for each language, and only there", () => {
    const cut = made(ready(WEEK, [SAID]), WORDS)
    expect(
      cut.shots.flatMap(({ spoken }) =>
        spoken?.role === "scene" && spoken.chapter !== undefined
          ? [spoken.chapter]
          : []
      )
    ).toEqual(["Chapter 1. Rust.", "Chapter 2. TypeScript."])
  })

  it("is refused as home's renderer would refuse it", () => {
    // A cut list in itself, under a key that is no cards essay's.
    const week = "2027-W02"
    expect(
      problemsOf({ ...ready(WEEK, [SAID]), week }, { ...WORDS, week })
    ).toContain("isn't <slug>-<YYYY-MM-DD>")
  })

  it("names every week's essay within the 110 characters the mailbox and home take", () => {
    const owed = ready(WEEK, [SAID])
    for (const week of ["2027-w01", "2027-w53", "2099-w53"])
      for (const date of ["2027-01-01", "2099-12-31"]) {
        const essay = quickfireEssay({
          owed: { ...owed, week },
          words: { ...WORDS, week },
          commit: "86ed76f",
          date,
          resumeEmployers: [],
        })
        const name = essay.ok ? essay.name : essay.problems.join("\n")
        // A name read back as a week's is `QUICKFIRE_KEY`'s, whose every part
        // has one width, so no week or day makes a longer one.
        expect(essayWeekOf(name)).toBe(week)
        const key = name.slice("cards-essay-".length, -".json".length)
        expect(key).toHaveLength("quickfire-2027-w02-2027-01-18".length)
        expect(key.length).toBeLessThanOrEqual(110)
      }
  })

  it("names the week each essay's file is of", () => {
    expect(essayWeekOf("cards-essay-quickfire-2027-w02-2027-01-18.json")).toBe(
      "2027-w02"
    )
    expect(essayWeekOf("cards-essay-nixos-upgrade-2026-11-14.json")).toBeNull()
    expect(essayWeekOf("interview-essay-2027-w02.json")).toBeNull()
  })

  it("marks nothing of the answer or the pick on a card while it asks", () => {
    const cut = made(ready(WEEK, [SAID]), WORDS)
    for (const { set, cards } of WORDS.sets)
      for (const card of cards) {
        const asked = shotText(cut, `${set.slice(9)}-${card.card}`)
        expect(asked).toContain("Card ")
        expect(asked).not.toMatch(/"(?:right|picked|note|proof)"/)
        for (const { why, note } of card.choices) {
          expect(asked).not.toContain(why)
          expect(asked).not.toContain(note)
        }
      }
  })

  it("tells what is right, why, why each other choice isn't, and the proof", () => {
    const cut = made(ready(WEEK, [SAID]), WORDS)
    for (const [offer, words] of [
      [RUST, WORDS.sets[0]],
      [TYPESCRIPT, WORDS.sets[1]],
    ] as const)
      words?.cards.forEach((card, i) => {
        const id = `${offer.set.topic}-${card.card}-answer`
        const told = cut.shots.find((s) => s.id === id)
        const narration =
          told?.spoken?.role === "scene" ? told.spoken.narration : ""
        const right = offer.key.answers[i]?.right ?? "none"
        expect(narration).toContain(`The answer is ${right}:`)
        for (const { why } of card.choices) expect(narration).toContain(why)
        expect(narration).toContain(card.proof)
        expect(told?.burnIns[0]?.params).toMatchObject({ right })
      })
    expect(shotText(cut, `${FIRST}-answer`)).toContain(
      "Run with node 22.24.0: done, 100, 200, 300"
    )
    expect(shotText(cut, "typescript-q2-answer")).toContain("refused, TS2339")
  })

  it("teaches a card left alone as any other, and says nothing of it", () => {
    const cut = made(ready(SILENT), QUIET)
    expect(cut.shots.some((s) => s.spoken?.role === "spoken")).toBe(false)
    expect(shotText(cut, `${FIRST}-answer`)).not.toMatch(/picked|you said/i)
  })

  it("says a pick with no reason in words, and asks for a reason with no pick", () => {
    const picked = [held(TYPESCRIPT, [{ pick: D }]), held(RUST)]
    expect(shotText(made(ready(picked), QUIET), `${FIRST}-answer`)).toContain(
      "You picked D."
    )
    const spoken = [held(TYPESCRIPT, [{ takes: WRONG.takes }]), held(RUST)]
    expect(
      shotText(made(ready(spoken, [SAID]), WORDS), `${FIRST}-why`)
    ).toContain("What do you say?")
  })

  it("never puts a pick changed since to a reason said before it", () => {
    const later = { choice: "D", at: "2027-01-15T09:00:00-08:00" }
    const owed = ready(
      [held(TYPESCRIPT, [{ ...WRONG, pick: later }]), held(RUST)],
      [SAID]
    )
    expect(owed.sets[1]?.cards[0]?.reason).toMatchObject({ beforePick: true })
    const cut = made(owed, WORDS)
    expect(shotText(cut, `${FIRST}-why`)).toContain("What do you say?")
    expect(shotText(cut, `${FIRST}-answer`)).toContain(
      "After that, you picked D."
    )
    const garbled = ready(
      [held(TYPESCRIPT, [{ ...WRONG, pick: later }]), held(RUST)],
      [heard("t1", "mm", "garbled")]
    )
    expect(shotText(made(garbled, QUIET), `${FIRST}-answer`)).toContain(
      "couldn't be made out. After that, you picked D."
    )
    expect(
      shotText(made(ready(WEEK, [SAID]), WORDS), `${FIRST}-why`)
    ).toContain("You picked D. Why?")
  })

  it("holds a reason to the pick it was said for when the same choice is tapped again", () => {
    const again = { choice: "D", at: "2027-01-15T09:00:00-08:00" }
    const kinds = (picks: SetRecord["cards"][number]["picks"]): unknown =>
      ready([held(TYPESCRIPT, [{ ...WRONG, pick: again, picks }])], [SAID])
        .sets[0]?.cards[0]?.reason
    expect(kinds([D, again])).toMatchObject({ beforePick: false })
    const between = { choice: "A", at: "2027-01-14T09:00:00-08:00" }
    expect(kinds([again, D, between])).toMatchObject({ beforePick: true })
  })

  it("says a newer reason couldn't be made out beside the one it plays", () => {
    const A = { choice: "A", at: "2027-01-14T08:00:00-08:00" }
    const takes = [
      { take: "t1", recordedAt: AT },
      { take: "t2", recordedAt: "2027-01-14T09:00:00-08:00" },
    ]
    const heardOf = (pick: typeof A, picks: Array<typeof A>): EssayOwed =>
      ready(
        [held(TYPESCRIPT, [{ pick, picks, takes }]), held(RUST)],
        [SAID, heard("t2", "mm", "garbled")]
      )
    const told = (owed: EssayOwed): string =>
      shotText(made(owed, WORDS), `${FIRST}-answer`)
    // D for t1, then A for t2: the pick that stands has no reason heard.
    const changed = heardOf(A, [D, A])
    expect(changed.unheard).toEqual(["t2"])
    expect(shotText(made(changed, WORDS), `${FIRST}-why`)).toContain('"t1"')
    expect(told(changed)).toContain(
      "After that, you picked A. You said why again, and that recording couldn't be made out. The answer is C"
    )
    // Said again before the pick was changed.
    const after = { choice: "A", at: "2027-01-15T08:00:00-08:00" }
    expect(told(heardOf(after, [D, after]))).toContain(
      "You said why again, and that recording couldn't be made out. After that, you picked A."
    )
    // Said again for the same pick.
    expect(told(heardOf(D, [D]))).toContain("You said why again")
    expect(ready(WEEK, [SAID]).unheard).toEqual([])
    expect(ready(WEEK, [heard("t1", "mm", "garbled")]).unheard).toEqual(["t1"])
  })

  it("goes by when each reason was said, whatever its time zone, and names the newest it couldn't make out", () => {
    // Read as text, 17:30Z would be the newest and 10:00-08:00 before it.
    const takes = [
      { take: "t3", recordedAt: "2027-01-14T10:00:00-08:00" },
      { take: "t1", recordedAt: "2027-01-14T09:00:00-08:00" },
      { take: "t2", recordedAt: "2027-01-14T17:30:00Z" },
    ]
    const heardOf = (...garbled: ReadonlyArray<string>): EssayOwed =>
      ready(
        [held(TYPESCRIPT, [{ pick: D, picks: [D], takes }]), held(RUST)],
        takes.map(({ take }) =>
          garbled.includes(take)
            ? heard(take, "mm", "garbled")
            : heard(take, "It waits.")
        )
      )
    const both = heardOf("t2", "t3")
    expect(both.unheard).toEqual(["t3"])
    expect(both.sets[1]?.cards[0]?.reason).toMatchObject({
      take: "t1",
      later: { take: "t3" },
    })
    // One before the take it plays was said over, so it is no news.
    expect(heardOf("t2").unheard).toEqual([])
    expect(heardOf("t2").sets[1]?.cards[0]?.reason).toMatchObject({
      take: "t3",
      later: null,
    })
  })

  it("clears up the wrong pick before the other choices", () => {
    const told = shotText(made(ready(WEEK, [SAID]), WORDS), `${FIRST}-answer`)
    expect(told.indexOf("Why not D")).toBeGreaterThan(-1)
    expect(told.indexOf("Why not D")).toBeLessThan(told.indexOf("Why not A"))
  })
})

describe("what an essay waits for", () => {
  const why = (...args: Parameters<typeof owedOf>): string => {
    const owed = owedOf(...args)
    return owed.ok ? "" : owed.why
  }

  it("is owed none when nothing was picked or said in it, and one pick or reason is enough (C3072)", () => {
    const none = { ok: true, essay: null }
    expect(owedOf([held(TYPESCRIPT), held(RUST)])).toEqual(none)
    expect(owedOf([held(RUST, PICKED), held(TYPESCRIPT)])).toMatchObject({
      essay: { week: "2027-w02" },
    })
    const said = [held(RUST, [{}, { takes: WRONG.takes }]), held(TYPESCRIPT)]
    expect(owedOf(said, [SAID])).toMatchObject({ essay: { unheard: [] } })
    // Said, and home couldn't make it out: they were there all the same.
    expect(owedOf(said, [heard("t1", "mm", "garbled")])).toMatchObject({
      essay: { unheard: ["t1"] },
    })
    expect(why(said)).toContain("the words of every take")
    // A tap on the microphone and nothing said.
    expect(owedOf(said, [heard("t1", "", "nothing_said")])).toEqual(none)
  })

  it("isn't settled while a set of it is open or not listed, though nothing was picked yet", () => {
    expect(
      why([held(TYPESCRIPT, [], { closed: false }), held(RUST)])
    ).toContain("still open")
    expect(why([held(TYPESCRIPT), { ...held(RUST), record: null }])).toContain(
      "doesn't list it"
    )
  })

  it("never writes one while any set is open, since it tells the answers", () => {
    expect(
      why([held(TYPESCRIPT, [WRONG], { closed: false }), held(RUST)], [SAID])
    ).toContain("still open")
  })

  it("waits for the words of every take, and names those it has none for", () => {
    const owed = owedOf(WEEK)
    expect(owed.ok ? [] : owed.takes).toEqual(["t1"])
  })

  it("plays the newest take home could hear", () => {
    const takes = [
      { take: "t1", recordedAt: "2027-01-13T09:00:00-08:00" },
      // Later, though its text sorts earlier.
      { take: "t2", recordedAt: "2027-01-13T17:30:00Z" },
      { take: "t3", recordedAt: "2027-01-14T09:00:00-08:00" },
    ]
    const owed = ready(
      [held(TYPESCRIPT, [{ ...WRONG, takes }])],
      [
        SAID,
        heard("t2", "It drops the promise."),
        heard("t3", "mm hm", "garbled"),
      ]
    )
    expect(owed.sets[0]?.cards[0]?.reason).toMatchObject({
      kind: "take",
      take: "t2",
      transcript: "It drops the promise.",
    })
  })

  it("says a reason home couldn't make out, and plays none of it", () => {
    const cut = made(ready(WEEK, [heard("t1", "mm", "garbled")]), QUIET)
    expect(shotText(cut, `${FIRST}-answer`)).toContain("couldn't be made out")
    expect(JSON.stringify(cut)).not.toContain('"t1"')
    const silent = ready(WEEK, [heard("t1", "", "nothing_said")])
    expect(silent.sets[1]?.cards[0]?.reason).toEqual({ kind: "none" })
  })

  it("refuses what doesn't belong together", () => {
    expect(why([])).toContain("no set")
    expect(why([held(RUST), held(RUST)])).toContain("twice")
    const picked = { pick: { choice: "F", at: AT } }
    expect(why([held(RUST, [picked])])).toContain("doesn't have")
    expect(why([held(RUST, [], { set: "2027-w02-react" })])).toContain("record")
    expect(why([held(RUST, [], { cards: [] })])).toContain("no q1")
    const unlisted = why([{ ...held(RUST), record: null }])
    expect(unlisted).toContain("2027-w02-rust: home's index doesn't list it")
    expect(unlisted).toContain("may still be open")
    expect(unlisted).toContain("can't read")
    expect(why([{ ...held(RUST), key: TYPESCRIPT.key }])).toContain("its key")
    const other = essayOwed({
      week: "2027-w03",
      sets: [held(RUST)],
      transcripts: [],
    })
    expect(other.ok ? "" : other.why).toContain("isn't 2027-w03's")
  })
})

describe("the model's words", () => {
  const owed = ready(WEEK, [SAID])
  type Words = QuickfireWords["sets"][number]["cards"][number]
  const changed = (
    change: (card: Words, words: QuickfireWords) => void
  ): string => {
    const words = structuredClone(WORDS)
    change(words.sets[1]!.cards[0]!, words)
    return problemsOf(owed, words)
  }

  it("are refused for a set, a card or a choice left out, or out of order", () => {
    expect(changed((_, w) => w.sets.reverse())).toContain("write each set once")
    expect(changed((_, w) => w.sets[1]!.cards.pop())).toContain("q1, q2")
    expect(changed((c) => c.choices.reverse())).toContain("A, B, C, D")
  })

  it("reply to a reason that was said, and only then", () => {
    expect(changed((c) => delete c.reply)).toContain("reply to it")
    expect(
      changed((_, w) => (w.sets[0]!.cards[0]!.reply = "Quite."))
    ).toContain("leave it out")
  })

  it.each([
    "You got 1 right.",
    "You got both right.",
    "You got two of the three right.",
    "You got everything right.",
    "You got a few wrong.",
    "You got three out of four.",
    "You missed three.",
    "Three of your picks were right.",
    "Every pick was right.",
    "All of them were right.",
    "Only one was wrong.",
    "Nine correct, three wrong.",
    "You were right on every card.",
    "Your score is good.",
  ])("never keep a score: %s", (text) => {
    expect(changed((_, w) => (w.close = text))).toContain("keeps a score")
    expect(changed((_, w) => (w.opening = text))).toContain("keeps a score")
  })

  it.each([
    "You didn't answer two.",
    "You left the second card empty.",
    "One question went unanswered.",
    "One was left unanswered.",
    "Of the twelve, one went unanswered.",
    "Only two are unanswered.",
    "You left one unanswered.",
    "Come back to the one you left unanswered.",
    "One of them went unanswered.",
    "One is still unanswered.",
    "One remains unanswered.",
    "Two have gone unanswered.",
    "Come back to the one that went unanswered.",
    "The one left unanswered is worth a look.",
    "You skipped one.",
    "The second card had no pick.",
    "Two cards were left blank.",
    "Two cards weren't answered.",
    "There was no pick on the second card.",
    "You didn't say why on the second card.",
  ])("never remark on a card left alone: %s", (text) => {
    expect(changed((_, w) => (w.close = text))).toContain("left alone")
    expect(changed((_, w) => (w.opening = text))).toContain("left alone")
  })

  it.each([
    "Each arm takes one out of two values.",
    "You got one thing right: the await does pause.",
    "You picked the one that looks right, and most people do.",
    "You missed one step: for each never looks at the promise.",
    "You didn't say what happens to the promise, and that is the point.",
    "There is no answer to wait for: for each returns nothing.",
    "After the move, the vector is left empty.",
    "With no reason to render again, React skips the child.",
    "One of these borrows is wrong, so the compiler stops.",
    "None of the others is right.",
  ])("may teach: %s", (text) => {
    expect(changed((c) => (c.reply = text))).toBe("")
    expect(changed((c) => (c.choices[0]!.why = text))).toBe("")
  })

  it.each([
    "Pick one before the answer is shown.",
    "Pick one of these and say why the other three are wrong.",
    "Come back to which names are still good after a move.",
    "If you never pick a key, React uses the index.",
    "When you never say what type a value has, TypeScript infers one.",
    "This week is about a promise that is left unanswered.",
    "Rust gives no answer for the old name after a move.",
    "Once you've got a borrow, a move is wrong until it ends.",
    "If you missed one idea this week, make it ownership.",
    "Start with the ones you got wrong.",
    "One promise is left unanswered.",
  ])("may open and close with: %s", (text) => {
    expect(changed((_, w) => (w.opening = text))).toBe("")
    expect(changed((_, w) => (w.close = text))).toBe("")
  })

  it.each([
    "The answer is C. Which?",
    "The answer’s C.",
    "C is right. Which?",
    "The right one is C.",
    "The correct choice is C.",
    "The right one here is C.",
    "The answer here is C.",
  ])("may not tell the answer while asking: %s", (ask) => {
    expect(changed((c) => (c.ask = ask))).toContain("tells one")
    expect(changed((_, w) => (w.opening = ask))).toContain("tells one")
  })

  it.each([
    "Which answer is right?",
    "What answer is printed?",
    "What do you think the answer is?",
    "If the answer is a number, what is its type?",
    "A trait is a set of methods. Which type has it?",
  ])("may ask: %s", (ask) => {
    expect(changed((c) => (c.ask = ask))).toBe("")
  })

  it("answer the week they were asked for", () => {
    expect(changed((_, w) => (w.week = "2027-w03"))).toContain("2027-w02's")
  })

  it("name no company, and tell no answer before it is told", () => {
    expect(changed((_, w) => (w.opening = "As asked at Stripe."))).toContain(
      "names Stripe"
    )
    expect(changed((c) => (c.ask = "The answer is C. Which?"))).toContain(
      "tells one"
    )
    expect(
      changed((c) => (c.choices[2]!.said = "done, the right answer: C"))
    ).toContain("tells one")
  })

  it("fit the card's notes, and its quiz card holds whatever a set may ask", () => {
    expect(
      changed((c) => (c.choices[0]!.note = "x".repeat(QUIZ_MOST.note + 1)))
    ).toContain("note")
    const card = SAMPLE[1]!.cards[0]!
    const refuses = (change: object): boolean =>
      !offer(
        { topic: "typescript", cards: [{ ...card, ...change }] },
        NOW,
        "claude-routine"
      ).ok
    const choice = (says: string): object => ({
      choices: [
        { text: says, right: true, why: "It is." },
        { text: "No", right: false, why: "It isn't." },
      ],
    })
    expect(refuses({ question: "q".repeat(QUIZ_MOST.title + 1) })).toBe(true)
    expect(refuses(choice("c".repeat(QUIZ_MOST.choice + 1)))).toBe(true)
    const code = (program: string): object => ({
      code: { language: "typescript", text: program },
      proof: [{ ...card.proof[0], program }],
    })
    expect(refuses(code("a".repeat(QUIZ_MOST.codeColumns)))).toBe(false)
    expect(refuses(code("a".repeat(QUIZ_MOST.codeColumns + 1)))).toBe(true)
    expect(
      refuses(
        code(
          Array(QUIZ_MOST.codeLines + 1)
            .fill("a")
            .join("\n")
        )
      )
    ).toBe(true)
    expect(refuses(code('log("→")'))).toBe(true)
  })
})

/** Words for whatever `owed` teaches. */
const plain = (owed: EssayOwed): QuickfireWords => ({
  week: owed.week,
  opening: "Two languages.",
  sets: owed.sets.map(({ set, cards }) => ({
    set,
    cards: cards.map(({ card }) => ({
      card: card.id,
      ask: "Which?",
      proof: "It ran.",
      choices: card.choices.map(({ id }) => ({
        id,
        said: "this",
        why: "It is so.",
        note: "so",
      })),
    })),
  })),
  close: "Come back.",
})

describe("what an essay shows and names", () => {
  it("says what settled each card, whatever its proof", () => {
    const rust = (run: object): object => ({
      kind: "run",
      program: "x",
      run: { toolchain: "1.0", compileStderr: "", stdout: "", ...run },
    })
    const proofOf = (topic: string, proof: unknown): string => {
      const [first] = topicOf(topic)!.cards
      const { code: _code, ...card } = first!
      const offer = offered({ topic, cards: [{ ...card, proof }] })
      const owed = ready([held(offer, PICKED)])
      const cut = made(owed, plain(owed))
      return shotText(cut, `${topic}-q1-answer`)
    }
    expect(proofOf("rust", [rust({ outcome: "prints" })])).toContain(
      '"proof":"Run with rustc 1.0: accepted"'
    )
    expect(
      proofOf("rust", [rust({ outcome: "panics", stderr: "at 1" })])
    ).toContain('"proof":"Run with rustc 1.0: it panics"')
    const lengthy = proofOf("rust", [
      rust({ outcome: "prints", toolchain: "1".repeat(100) }),
    ])
    expect(lengthy).toContain('"proof":"Run with its own tools"')
    const docs = {
      kind: "docs",
      url: "https://react.dev/reference",
      version: "19.2",
      says: "It is so on this page.",
    }
    const react = {
      kind: "run",
      program: "x",
      react: "19.2",
      run: {
        language: "typescript",
        outcome: "throws",
        toolchain: "7.0",
        node: "22.1",
        stdout: "",
        stderr: "no",
      },
    }
    expect(proofOf("react", [react, docs])).toContain(
      '"proof":"Run with React 19.2: it throws · From react.dev, version 19.2"'
    )
  })

  it("teaches a recorded decision from its call", () => {
    const offer = offered({
      topic: "decisions",
      cards: [
        {
          kind: "decision",
          question: "What should a pull wait on?",
          choices: [
            { text: "The picks", right: true, why: "It ends sooner." },
            { text: "The lane", right: false, why: "It ends last." },
          ],
          concept: { id: "pull-waits", name: "What a pull waits on" },
          proof: { kind: "call", call: "C988", commit: "a".repeat(40) },
        },
      ],
    })
    const owed = ready([held(offer, PICKED)])
    expect(shotText(made(owed, plain(owed)), "decisions-q1-answer")).toContain(
      "From the recorded call C988"
    )
  })

  it("names none of the owner's own employers", () => {
    const essay = quickfireEssay({
      owed: ready(WEEK, [SAID]),
      words: { ...WORDS, opening: "As we did at Quillmoss." },
      commit: "86ed76f",
      date: "2027-01-18",
      resumeEmployers: ["Quillmoss"],
    })
    expect(essay.ok ? "" : essay.problems.join()).toContain("names Quillmoss")
  })

  it("ends on a chapter long enough to show, however short its close", () => {
    const cut = made(ready([held(RUST, PICKED)]), {
      ...QUIET,
      sets: QUIET.sets.slice(0, 1),
      close: "Go on.",
    })
    const close = cardsScenes(cut).at(-1)!
    expect(estimatedMs([close])).toBeGreaterThanOrEqual(10_000)
  })
})

describe("the essay's length", () => {
  /** A TypeScript set of `cards` cards with `choices` choices each. */
  const set = (cards: number, choices = 4): Made => {
    const card = SAMPLE[1]!.cards[0]!
    return offered({
      topic: "typescript",
      cards: Array.from({ length: cards }, (_, i) => ({
        ...card,
        question: `Card ${i + 1}: what does this print?`,
        choices: Array.from({ length: choices }, (__, n) => ({
          text: `choice ${n}`,
          right: n === 0,
          why: "It is so.",
        })),
      })),
    })
  }

  const words = (n: number): string => Array(n).fill("words").join(" ")

  /** Each card's words, `n` of them as the budget counts: each `said` twice, the notes not at all. */
  const wordy = (owed: EssayOwed, n: number): QuickfireWords => ({
    week: owed.week,
    opening: words(50),
    sets: owed.sets.map(({ set: id, cards }) => ({
      set: id,
      cards: cards.map(({ card, reason }) => {
        const rest = n - 10 - card.choices.length * 8
        const each = Math.floor(rest / card.choices.length)
        return {
          card: card.id,
          ask: words(5),
          proof: words(5 + (rest - each * card.choices.length)),
          ...(reason.kind === "take" ? { reply: words(3) } : {}),
          choices: card.choices.map(({ id: letter }) => ({
            id: letter,
            said: words(4),
            why: words(each - (reason.kind === "take" ? 1 : 0)),
            note: "why",
          })),
        }
      }),
    })),
    close: words(50),
  })

  /** A set with a take of `ms` on every card. */
  const spoken = (offer: Made, ms: number): EssayOwed =>
    ready(
      [
        held(
          offer,
          offer.set.cards.map(({ id }) => ({
            pick: { choice: "B", at: "2027-01-13T08:00:00-08:00" },
            takes: [{ take: `take-${id}`, recordedAt: AT }],
          }))
        ),
      ],
      offer.set.cards.map(({ id }, i) => ({
        name: `transcript-take-${id}-1.json`,
        body: {
          schema: "some-ui.voice-transcript/1",
          note: `take-${id}`,
          text: "Because.",
          // Each a little longer than the last, so the longest is one card's.
          words: [{ text: "Because.", startMs: 0, endMs: ms + i, p: 0.9 }],
        },
      }))
    )

  /** The same, each reason said again before the pick was changed, where home couldn't make it out: the most code says of one it plays. */
  const saidAgain = (owed: EssayOwed): EssayOwed => ({
    ...owed,
    sets: owed.sets.map((one) => ({
      ...one,
      cards: one.cards.map((c) =>
        c.reason.kind === "take"
          ? {
              ...c,
              reason: {
                ...c.reason,
                beforePick: true,
                later: { take: `${c.reason.take}-again`, beforePick: true },
              },
            }
          : c
      ),
    })),
  })

  it.each(
    [1, 2, 4, 8, TAUGHT_MOST].flatMap((cards) =>
      [2, 4, 6].map((choices) => [cards, choices] as const)
    )
  )(
    "holds words written to the budget: %i cards of %i choices",
    (cards, choices) => {
      const reasons = spoken(set(cards, choices), 20_000)
      for (const owed of [
        ready([held(set(cards, choices), PICKED)]),
        reasons,
        saidAgain(reasons),
      ])
        expect(problemsOf(owed, wordy(owed, owed.wordsPerCard))).toBe("")
    }
  )

  it("refuses teaching that runs past its share", () => {
    const owed = ready([held(set(TAUGHT_MOST), PICKED)])
    expect(problemsOf(owed, wordy(owed, owed.wordsPerCard + 40))).toContain(
      "the teaching at most 14"
    )
    // Far too long still says how long to be, never to split the week.
    const far = problemsOf(owed, wordy(owed, owed.wordsPerCard + 200))
    expect(far).toContain("the teaching at most 14")
    expect(far).not.toContain("split")
  })

  it("counts a take by its words when home kept no times, and its trail", () => {
    // Nine words at the calm pace, and two seconds.
    expect(ready(WEEK, [SAID]).sets[1]?.cards[0]?.reason).toMatchObject({
      ms: 5_600,
    })
  })

  it("leaves no take out for nothing", () => {
    const offer = set(TAUGHT_MOST)
    const base = spoken(offer, 15_000)
    // Two wrong cards spoken for at length; everything else short.
    const longOnes = new Set(
      base.sets[0]!.cards.filter((c) => c.pick !== c.answer.right)
        .slice(0, 2)
        .map((c) => c.card.id)
    )
    expect(longOnes.size).toBe(2)
    const owed: EssayOwed = {
      ...base,
      sets: base.sets.map((one) => ({
        ...one,
        cards: one.cards.map((c) =>
          longOnes.has(c.card.id) && c.reason.kind === "take"
            ? { ...c, reason: { ...c.reason, ms: 130_000 } }
            : c
        ),
      })),
    }
    const essay = essayOf(owed, wordy(owed, owed.wordsPerCard))
    if (!essay.ok) throw new Error(essay.problems.join("\n"))
    expect(essay.leftOut).toHaveLength(1)
    expect(longOnes.has(essay.leftOut[0]!.slice("take-".length))).toBe(true)
  })

  it("plays every take the week has room for, and no more", () => {
    const owedAt = (ms: number): EssayOwed => spoken(set(3), ms)
    const essay = (ms: number): number => {
      const got = essayOf(owedAt(ms), wordy(owedAt(ms), 60))
      if (!got.ok) throw new Error(got.problems.join("\n"))
      return got.leftOut.length
    }
    // The words, a spoken card's own pauses with them; the takes have the rest.
    const words3 = estimatedCardsMs(
      made(owedAt(1_000), wordy(owedAt(1_000), 60))
    )
    const room = Math.floor((QUICKFIRE_MOST_MS - words3) / 3) - 2_000
    expect([essay(room - 100), essay(room + 100)]).toEqual([0, 1])
  })

  it("leaves out a wrong card's take only after every other", () => {
    const offer = set(TAUGHT_MOST)
    const owed = spoken(offer, 60_000)
    const cards = owed.sets[0]!.cards
    const essay = essayOf(owed, wordy(owed, owed.wordsPerCard))
    if (!essay.ok) throw new Error(essay.problems.join("\n"))
    const wrongOf = (take: string): boolean => {
      const card = cards.find(({ card: { id } }) => take === `take-${id}`)!
      return card.pick !== card.answer.right
    }
    const rights = cards.filter((c) => c.pick === c.answer.right).length
    expect(rights).toBeGreaterThan(0)
    expect(essay.leftOut.map(wrongOf)).toEqual(
      essay.leftOut.map((_, i) => i >= rights)
    )
  })

  it("says a reason was said again though the one before it is left out", () => {
    const owed = saidAgain(spoken(set(TAUGHT_MOST), 60_000))
    const essay = essayOf(owed, wordy(owed, owed.wordsPerCard))
    if (!essay.ok) throw new Error(essay.problems.join("\n"))
    expect(essay.leftOut.length).toBeGreaterThan(0)
    const out = essay.leftOut[0]!.slice("take-".length)
    expect(shotText(essay.body, `typescript-${out}-answer`)).toContain(
      "You said why again, and that recording couldn't be made out."
    )
  })

  it("leaves out the longest takes whole when they run long, says so, and still teaches", () => {
    const owed = spoken(set(TAUGHT_MOST), 60_000)
    const essay = essayOf(owed, wordy(owed, owed.wordsPerCard))
    if (!essay.ok) throw new Error(essay.problems.join("\n"))
    expect(essay.leftOut.length).toBeGreaterThan(0)
    const plays = JSON.stringify(essay.body)
    for (const { id } of set(TAUGHT_MOST).set.cards) {
      const out = essay.leftOut.includes(`take-${id}`)
      expect(plays.includes(`"take":"take-${id}"`)).toBe(!out)
      const told = shotText(essay.body, `typescript-${id}-answer`)
      expect(told.includes("left out to keep this essay to its time")).toBe(out)
      expect(told).toContain("The answer is")
    }
    // What is left fits twenty minutes, each take counted whole.
    const kept = TAUGHT_MOST - essay.leftOut.length
    expect(estimatedCardsMs(essay.body) + kept * 60_000).toBeLessThanOrEqual(
      QUICKFIRE_MOST_MS
    )
    expect(
      essayOf(spoken(set(3), 60_000), wordy(spoken(set(3), 60_000), 200))
    ).toMatchObject({ ok: true, leftOut: [] })
  })
})

describe("a week with more cards than an essay teaches", () => {
  /** Twelve cards of `topic`, whose first choice as written is right. */
  const many = (
    topic: string,
    question: string,
    length: number,
    round = 1
  ): Made => {
    const card = topicOf(topic)!.cards[0]!
    return offered(
      {
        topic,
        cards: Array.from({ length }, (_, i) => ({
          ...card,
          question: `${question} ${i + 1}?`,
        })),
      },
      round
    )
  }
  const twelve = (topic: string, question = "What is this"): Made =>
    many(topic, question, 12)
  const right = (offer: Made, i: number): string => offer.key.answers[i]!.right
  const wrong = (offer: Made, i: number): string =>
    right(offer, i) === "A" ? "B" : "A"
  const picks = (
    offer: Made,
    of: Record<number, "wrong" | "right" | "said">
  ): SetHeld =>
    held(
      offer,
      offer.set.cards.map((_, i) => {
        const how = of[i]
        if (how === undefined) return {}
        return {
          pick: {
            choice: how === "wrong" ? wrong(offer, i) : right(offer, i),
            at: AT,
          },
          takes:
            how === "said"
              ? [{ take: `${offer.set.topic}-${i}`, recordedAt: AT }]
              : [],
        }
      })
    )
  const said = (offer: Made, i: number): Transcript =>
    heard(`${offer.set.topic}-${i}`, "Because.")
  const taught = (owed: EssayOwed): Record<string, Array<string>> =>
    Object.fromEntries(
      owed.sets.map(({ topic, cards }) => [topic, cards.map((c) => c.card.id)])
    )

  /** How a card was left, for `week`. */
  type Left =
    | "wrong"
    | "right"
    | "no pick"
    | "right, said"
    | "no pick, said"
    | "right, unheard"
    | "no pick, unheard"

  /** A set picked right throughout but where `but` says, and home's words for its takes. */
  const week = (
    topic: string,
    but: Record<number, Left>
  ): { readonly held: SetHeld; readonly heard: Array<Transcript> } => {
    const offer = twelve(topic)
    const spoken = (i: number): boolean => /said|unheard/.test(but[i] ?? "")
    return {
      held: held(
        offer,
        offer.set.cards.map((_, i) => ({
          pick: but[i]?.startsWith("no pick")
            ? null
            : {
                choice: but[i] === "wrong" ? wrong(offer, i) : right(offer, i),
                at: AT,
              },
          takes: spoken(i) ? [{ take: `${topic}-${i}`, recordedAt: AT }] : [],
        }))
      ),
      heard: offer.set.cards.flatMap((_, i) =>
        spoken(i)
          ? [
              but[i]?.endsWith("unheard")
                ? heard(`${topic}-${i}`, "mm", "garbled")
                : heard(`${topic}-${i}`, "Because."),
            ]
          : []
      ),
    }
  }
  const owedFor = (
    ...sets: ReadonlyArray<ReturnType<typeof week>>
  ): EssayOwed =>
    ready(
      sets.map((one) => one.held),
      sets.flatMap((one) => one.heard)
    )

  it("teaches one of each language, then the others by how each was left (C3049)", () => {
    const owed = owedFor(
      week("react", { 1: "wrong", 4: "wrong", 8: "wrong" }),
      week("typescript", {
        3: "no pick, said",
        7: "no pick",
        9: "no pick",
        11: "right, said",
      }),
      week("rust", { 6: "no pick" })
    )
    expect(taught(owed)).toEqual({
      // Its one with no pick, then the first four places left.
      rust: ["q1", "q2", "q3", "q4", "q7"],
      typescript: ["q4", "q8", "q10", "q12"],
      react: ["q2", "q5", "q9"],
    })
    expect(owed.untaught).toHaveLength(24)
  })

  it.each<[Left, Left]>([
    ["wrong", "right, said"],
    ["wrong", "no pick, said"],
    ["right, said", "no pick"],
    ["no pick, said", "no pick"],
    ["right, said", "no pick, unheard"],
    ["no pick", "right"],
    ["no pick", "right, unheard"],
  ])("teaches a card left %s before one left %s (C3049)", (sooner, later) => {
    // Rust, all wrong, leaves TypeScript one place; the later card is first in it.
    const rust = Object.fromEntries(
      twelve("rust").set.cards.map((_, i) => [i, "wrong" as const])
    )
    const owed = owedFor(
      week("rust", rust),
      week("typescript", { 0: later, 5: sooner })
    )
    expect(taught(owed).typescript).toEqual(["q6"])
  })

  it.each<[Left, Left]>([
    ["right, said", "no pick, said"],
    ["no pick, said", "right, said"],
  ])(
    "ranks a card left %s with one left %s, in order (C3049)",
    (one, other) => {
      const rust = Object.fromEntries(
        twelve("rust").set.cards.map((_, i) => [i, "wrong" as const])
      )
      const owed = owedFor(
        week("rust", rust),
        week("typescript", { 3: one, 5: other })
      )
      expect(taught(owed).typescript).toEqual(["q4"])
    }
  )

  it("lists each card left over with its answer, a wrong one to be asked again", () => {
    const [rust, ts] = [twelve("rust"), twelve("typescript")]
    const all = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [i, "wrong" as const])
    )
    const owed = ready([
      picks(rust, all),
      picks(ts, { 0: "wrong", 1: "wrong" }),
    ])
    // Rust's first, TypeScript's first, then the wrong in order.
    expect(taught(owed)).toEqual({
      rust: Array.from({ length: 11 }, (_, i) => `q${i + 1}`),
      typescript: ["q1"],
    })
    const [left, next, last] = owed.untaught
    const card = rust.set.cards[11]!
    expect(left).toEqual({
      set: "2027-w02-rust",
      topic: "rust",
      card: "q12",
      question: "What is this 12?",
      coded: true,
      concept: { id: "copy-or-move", name: "What copies and what moves" },
      answer: card.choices.find(({ id }) => id === right(rust, 11))?.text,
      again: true,
      spoken: false,
    })
    expect([next?.card, next?.again]).toEqual(["q2", true])
    expect([last?.card, last?.again]).toEqual(["q3", false])
  })

  it("is one essay over a week of a round a day: every language a chapter, the misses first (#4696)", () => {
    const topics = ["rust", "typescript", "react", "nextjs"]
    const sets = topics.flatMap((topic) =>
      [1, 2, 3, 4, 5, 6, 7].map((round) =>
        picks(
          many(topic, `Round ${round}`, 5, round),
          Object.fromEntries(
            [0, 1, 2, 3, 4].map((i) => [
              i,
              // Rust and TypeScript are missed every day, React once, Next.js never.
              topic === "rust" ||
              topic === "typescript" ||
              (topic === "react" && round === 5 && i === 2)
                ? "wrong"
                : "right",
            ])
          )
        )
      )
    )
    const owed = ready([...sets].reverse())
    expect(
      owed.sets.map(({ set, cards }) => `${set}: ${cards.length}`)
    ).toEqual([
      // Ties go by round, so neither takes every place.
      "2027-w02-rust: 5",
      "2027-w02-typescript: 5",
      "2027-w02-react-5: 1",
      "2027-w02-nextjs: 1",
    ])
    expect(owed.untaught).toHaveLength(140 - TAUGHT_MOST)
    const cut = made(owed, plain(owed))
    expect(new Set(cut.shots.map(({ id }) => id)).size).toBe(cut.shots.length)
    const chapters = cut.shots.flatMap(({ spoken }) =>
      spoken !== undefined && "chapter" in spoken ? [spoken.chapter] : []
    )
    expect(chapters).toEqual([
      "Chapter 1. Rust.",
      "Chapter 2. TypeScript.",
      "Chapter 3. React.",
      "Chapter 4. Next.js.",
    ])
    expect(shotText(cut, "react-5-q3")).toContain("REACT · CARD 1 OF 1")
    expect(shotText(cut, "rust-q5")).toContain("RUST · CARD 5 OF 5")
    expect(shotText(cut, "close")).toContain("128 more cards were asked")
  })

  it("numbers a language's cards over its rounds, each scene by its own name", () => {
    const owed = ready([
      picks(many("rust", "First", 2), { 0: "wrong", 1: "wrong" }),
      picks(many("rust", "Second", 2, 2), { 0: "wrong", 1: "wrong" }),
    ])
    const cut = made(owed, plain(owed))
    expect(shotText(cut, "rust-q2")).toContain("CARD 2 OF 4")
    expect(shotText(cut, "rust-2-q1")).toContain("CARD 3 OF 4")
  })

  it("names one picked wrong though the description can't hold them all", () => {
    const long = `${"long ".repeat(26)}ones`
    const all = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [i, "wrong" as const])
    )
    const owed = ready([
      ...["rust", "typescript", "react"].map((topic) =>
        held(twelve(topic, long), PICKED)
      ),
      picks(twelve("nextjs", long), all),
    ])
    const missed = owed.untaught.filter(({ again }) => again)
    expect(missed.length).toBeGreaterThan(0)
    expect(missed.every(({ topic }) => topic === "nextjs")).toBe(true)
    const lines = made(owed, plain(owed)).description?.split("\n") ?? []
    expect(lines.at(-1)).toMatch(/^And \d+ more/)
    expect(lines.filter((line) => line.startsWith("Next.js"))).toHaveLength(
      missed.length
    )
  })

  it("says how many aren't taught, and names each in the description", () => {
    const owed = ready([
      held(twelve("rust"), PICKED),
      held(twelve("typescript", "Is Array<T>  one")),
    ])
    const cut = made(owed, plain(owed))
    expect(shotText(cut, "close")).toContain(
      "12 more cards were asked this week. They are named, with their answers,"
    )
    const lines = cut.description?.split("\n") ?? []
    expect(lines).toHaveLength(13)
    expect(lines.at(-1)).toMatch(
      /^TypeScript, Async callbacks in forEach: Is Array‹T› one 12\? \(asked of a few lines of code, not shown here\) Answer: .+/
    )
    const every = made(ready(SILENT), QUIET)
    expect(every.description).toBeUndefined()
    expect(shotText(every, "close")).not.toContain("more card")
  })

  it("marks a card not taught whose reason was said", () => {
    const [rust, ts] = [twelve("rust"), twelve("typescript")]
    const wrongs = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [i, "wrong" as const])
    )
    const owed = ready(
      [picks(rust, wrongs), picks(ts, { 0: "wrong", 1: "said", 2: "said" })],
      [said(ts, 1), said(ts, 2)]
    )
    expect(
      owed.untaught.flatMap((c) => (c.spoken ? [`${c.topic} ${c.card}`] : []))
    ).toEqual(["typescript q2", "typescript q3"])
    // A take home couldn't make out is listed though its card isn't taught.
    const garbled = ready(
      [picks(rust, wrongs), picks(ts, { 0: "wrong", 1: "said" })],
      [heard("typescript-1", "mm", "garbled")]
    )
    expect(garbled.untaught.map(({ card }) => card)).toContain("q2")
    expect(garbled.unheard).toEqual(["typescript-1"])
  })

  it("says home keeps them when the description can name none", () => {
    const owed = ready([
      held(twelve("rust"), PICKED),
      held(twelve("typescript")),
    ])
    const endless = "endless ".repeat(600)
    for (const untaught of [owed.untaught, owed.untaught.slice(0, 1)]) {
      const cut = made(
        {
          ...owed,
          untaught: untaught.map((c) => ({
            ...c,
            concept: { ...c.concept, name: endless },
          })),
        },
        plain(owed)
      )
      expect(shotText(cut, "close")).toContain(
        "asked this week. Home keeps what was asked, with the answers."
      )
      expect(cut.description).toContain(`And ${untaught.length} more`)
    }
  })

  it("says how many more there are when the description can't hold them all", () => {
    const long = `${"long ".repeat(26)}ones`
    const owed = ready(
      ["rust", "typescript", "react", "nextjs"].map((topic) =>
        held(twelve(topic, long), PICKED)
      )
    )
    const cut = made(owed, plain(owed))
    const lines = cut.description?.split("\n") ?? []
    const more = Number(/^And (\d+) more/.exec(lines.at(-1) ?? "")?.[1])
    expect(more).toBeGreaterThan(0)
    const named = lines.length - 2
    expect(named + more).toBe(owed.untaught.length)
    expect(shotText(cut, "close")).toContain(
      `36 more cards were asked this week. This video's description names ${named} of them`
    )
    // It holds as many as it can: one more line of the same length wouldn't fit.
    const bytes = new TextEncoder().encode(cut.description).length
    expect(bytes + lines[1]!.length).toBeGreaterThan(4_000)
  })
})

describe("home's quickfire index", () => {
  const index = (
    sets: ReadonlyArray<unknown>,
    routine = "quickfire"
  ): unknown => ({
    schema: "some-ui.routine-index/1",
    routine,
    asOf: null,
    sets,
  })

  it("lists each set it can read, and nothing of another routine's", () => {
    const kept = record([{ ...WRONG, picks: [D] }])
    const [first, ...rest] = kept.cards
    const asHome = {
      ...kept,
      cards: [
        {
          ...first,
          kind: "knowledge",
          pick: { ...D, receivedAt: AT },
          picks: [{ ...D, receivedAt: AT }],
        },
        ...rest,
      ],
    }
    expect(indexSets(index([asHome, { set: 1 }]))).toEqual([kept])
    expect(indexSets(index([asHome], "rust"))).toEqual([])
    expect(indexSets(null)).toEqual([])
  })
})
