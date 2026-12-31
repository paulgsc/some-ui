/**
 * Quickfire's essay (QF4, paulgsc/some-ui#4473; C3045): a closed week's sets
 * as one cards essay (`@some-ui/video-render`'s `cards-essay.ts`), the video
 * home renders with the owner's own takes. One essay a week, each language a
 * chapter of it, so one can be rewatched alone (C3046).
 *
 * For each card of a language (C3047):
 *
 * 1. **The question**, its code and its choices, on a quiz card that marks
 *    nothing, so whoever watches can pick too.
 * 2. **Why, in the owner's voice:** a spoken card that plays their take
 *    whole. Left out when there is none home could hear.
 * 3. **The answer:** the same quiz card answered. What is right and why, why
 *    each other choice isn't, and what settled it.
 *
 * **When the takes run long** (C3048), the longest is left out, whole, until
 * the week fits its length, one of a card picked wrong last: the teaching
 * never gives way, no take is ever cut, and the card says it was left out.
 *
 * **When a week has more cards than an essay teaches** (C3048), as one of
 * several rounds does (#4696), a fixed order picks them (C3049): one of each language, then those picked wrong, then
 * those with a reason to play, then those with no pick, then those picked
 * right. The essay says how many are left, its description names each with
 * its answer, and `untaught` lists them, a wrong one marked to be asked
 * again, and one whose reason was said marked so, since it isn't played.
 *
 * The answer is told here and nowhere else, so only a week home lists as
 * `closed` makes an essay, and only one with a pick or a reason in it (C3072).
 * A card with no pick, or no reason said, is taught the same, and nothing
 * says it was left (C2553); no essay keeps a score.
 *
 * Code writes the cut list: the order, the cards, who picked what, the
 * proof's line and every joining word. The model writes only what is said of
 * each card (`./words`), since a key's text is written to be read, and a
 * symbol has to be said as words. `./owed` says what a week is owed.
 *
 * It reads the keys, so nothing the package exports may import it
 * (`__tests__/apart.test.ts`). The routine's tools call `essayOwed`
 * (`./owed`) before the model writes, and `quickfireEssay` after.
 */
import { issueLines } from "@interview-week/lib/issues"
import {
  LEFT_OUT_MS,
  pickedWrong,
  roundOfOwed,
  TAKE_AROUND_MS,
  TEACHING_MOST_MS,
  TOPIC_NAMES,
} from "@interview-week/lib/quickfire/owed"
import type {
  CardOwed,
  EssayOwed,
  SetOwed,
  Untaught,
} from "@interview-week/lib/quickfire/owed"
import {
  inOrder,
  QuickfireWordsSchema,
  wordsProblems,
} from "@interview-week/lib/quickfire/words"
import type {
  CardWords,
  QuickfireWords,
} from "@interview-week/lib/quickfire/words"
import { QUIZ_MOST } from "@some-ui/burn-ins/contract"
import { assertNever } from "@some-ui/core-utils"
import {
  CUT_LIST_SCHEMA,
  DESCRIPTION_MOST_BYTES,
  estimatedCardsMs,
  parseCardsEssay,
  parseCutList,
  QUICKFIRE_KEY,
  QUICKFIRE_MOST_MS,
} from "@some-ui/video-render"
import type { CutList, Parsed } from "@some-ui/video-render"

type Answer = CardOwed["answer"]
type Proof = Extract<Answer, { kind: "knowledge" }>["proof"][number]

/** The series a quickfire essay is drawn in: the first version with the quiz card. */
const SERIES = { id: "cheat-sheet", version: 8 } as const

/** `detail` after `head` where the card has room for both, else `head` alone. */
const within = (head: string, detail: string): string => {
  const whole = `${head}${detail.replace(/\s+/g, " ")}`
  return whole.length <= QUIZ_MOST.proof ? whole : head
}

/** Whether a program ran and printed nothing, so what it shows is that it was accepted. */
const isQuiet = (run: Extract<Proof, { kind: "run" }>["run"]): boolean =>
  run.outcome === "prints" && run.stdout.trim() === ""

/** What settled a card, as its foot shows it. */
function proofLine(proof: Proof): string {
  if (proof.kind === "docs")
    return within(
      `From ${new URL(proof.url).host}`,
      `, version ${proof.version}`
    )
  const { react, run } = proof
  const made =
    "language" in run
      ? react === undefined
        ? run.outcome === "compile-error" || isQuiet(run)
          ? `tsc ${run.toolchain}`
          : `node ${run.node}`
        : `React ${react}`
      : `rustc ${run.toolchain}`
  switch (run.outcome) {
    case "compile-error": {
      return within(
        `Run with ${made}: refused`,
        run.code === null ? "" : `, ${run.code}`
      )
    }
    case "prints": {
      return isQuiet(run)
        ? `Run with ${made}: accepted`
        : within(
            `Run with ${made}`,
            `: ${run.stdout.trim().split("\n").join(", ")}`
          )
    }
    case "panics":
    case "throws": {
      return `Run with ${made}: it ${run.outcome}`
    }
    case "stopped": {
      return `Run with ${made}: it was stopped`
    }
    default: {
      return assertNever(run)
    }
  }
}

const proofOf = (answer: Answer): string => {
  if (answer.kind === "decision")
    return `From the recorded call ${answer.proof.call}`
  // A version too long for the card leaves the line without its details.
  const [first, ...rest] = answer.proof.map((proof) => {
    const line = proofLine(proof)
    return line.length <= QUIZ_MOST.proof
      ? line
      : proof.kind === "docs"
        ? "From the official documentation"
        : "Run with its own tools"
  })
  return rest.reduce((line, next) => within(line, ` · ${next}`), first ?? "")
}

/** `text` ending as a sentence does. */
const sentence = (text: string): string =>
  /[.!?]$/.test(text) ? text : `${text}.`

type Card = { readonly kind: "quiz" | "flow"; readonly params: object }

const flowCard = (
  title: string,
  steps: ReadonlyArray<{ readonly label: string; readonly note: string }>
): Card => ({ kind: "flow", params: { kicker: "QUICKFIRE", title, steps } })

/** What the opening shows: how every card goes, in fixed words that fit. */
const shapeCard = (title: string): Card =>
  flowCard(title, [
    { label: "Pick one", note: "Each card asks, and says nothing yet." },
    { label: "Say why", note: "The reason, in the owner's own voice." },
    { label: "The answer", note: "What is right, why, and why not the rest." },
  ])

/** What the close shows: how to use the essay again. */
const againCard = flowCard("Coming back to it", [
  { label: "One language", note: "Each is a chapter of its own." },
  { label: "Pause and pick", note: "Before the answer is marked." },
  { label: "Say why", note: "Aloud, then hear if it holds." },
])

const shot = (id: string, spoken: object, card?: Card): object => ({
  id,
  picture: { kind: "card" },
  // Its take sets how long it holds.
  durationMs: 10_000,
  ...(card === undefined ? {} : { burnIns: [card] }),
  spoken,
})

/** A card's place: its set, its number among the `of` taught of its language, and the chapter it opens, if it is the first of them. */
type Place = {
  readonly set: SetOwed
  readonly n: number
  readonly of: number
  readonly chapter: number | null
}

/** Said of a newer take home couldn't make out, by its place beside the pick. */
const LATER_SAID =
  "You said why again, and that recording couldn't be made out."

/** What Kokoro asks before the owner's take: about the pick, when the take speaks for it. */
const whyAsked = (pick: string | null, beforePick: boolean): string =>
  pick === null || beforePick ? "What do you say?" : `You picked ${pick}. Why?`

/**
 * A card's scenes: asked, the owner's reason when there is one to play, and
 * answered. A take in `leftOut` is said to be, not played.
 */
function cardShots(
  { set, n, of, chapter }: Place,
  { card, answer, pick, reason }: CardOwed,
  words: CardWords,
  leftOut: ReadonlySet<string>
): Array<object> {
  const topic = TOPIC_NAMES[set.topic]
  const round = roundOfOwed(set)
  const id = `${set.topic}${round === 1 ? "" : `-${round}`}-${card.id}`
  const base = {
    kicker: `${topic} · card ${n} of ${of}`.toUpperCase(),
    title: card.question,
    ...(card.code === undefined ? {} : { code: card.code.text }),
  }
  const say = (letter: string): CardWords["choices"][number] => {
    const found = words.choices.find((c) => c.id === letter)
    if (found === undefined) throw new Error(`${id}: no words for ${letter}`)
    return found
  }
  const right = say(answer.right)
  // The one picked first, since that is the one to clear up.
  const others = words.choices
    .filter((c) => c.id !== answer.right)
    .sort((a, b) => Number(b.id === pick) - Number(a.id === pick))
  const played =
    reason.kind === "take" && !leftOut.has(reason.take) ? reason : null
  const pickAsked = played !== null && !played.beforePick
  // A reason said before the pick stands before it, never as its reason.
  const changed = reason.kind !== "none" && reason.beforePick
  const later = reason.kind === "take" ? reason.later : null
  const told = [
    ...(pick !== null && !pickAsked && !changed ? [`You picked ${pick}.`] : []),
    ...(reason.kind === "unheard"
      ? ["You said why, and the recording couldn't be made out."]
      : []),
    ...(reason.kind === "take" && played === null
      ? [
          "You said why. The recording is left out to keep this essay to its time, and home still has it.",
        ]
      : []),
    ...(later?.beforePick === true ? [LATER_SAID] : []),
    ...(pick !== null && changed ? [`After that, you picked ${pick}.`] : []),
    ...(later?.beforePick === false ? [LATER_SAID] : []),
    `The answer is ${right.id}: ${sentence(right.said)}`,
    sentence(right.why),
    ...(words.reply === undefined ? [] : [sentence(words.reply)]),
    ...others.map(
      (c) =>
        `Why not ${c.id}, ${c.said.replace(/[.!?]+$/, "")}? ${sentence(c.why)}`
    ),
    `How that's known: ${sentence(words.proof)}`,
  ]
  return [
    shot(
      id,
      {
        role: "scene",
        ...(chapter === null
          ? {}
          : { chapter: `Chapter ${chapter}. ${topic}.` }),
        narration: [
          `Card ${n}. ${sentence(words.ask)}`,
          ...words.choices.map((c) => `${c.id}: ${sentence(c.said)}`),
        ].join(" "),
      },
      { kind: "quiz", params: { ...base, choices: card.choices } }
    ),
    ...(played === null
      ? []
      : [
          shot(`${id}-why`, {
            role: "spoken",
            category: "questions",
            exchanges: [
              {
                ask: {
                  voice: "kokoro",
                  said: whyAsked(pick, played.beforePick),
                },
                answer: { voice: "owner", take: played.take },
              },
            ],
          }),
        ]),
    shot(
      `${id}-answer`,
      { role: "scene", narration: told.join(" ") },
      {
        kind: "quiz",
        params: {
          ...base,
          choices: card.choices.map((choice) => ({
            ...choice,
            note: say(choice.id).note,
          })),
          right: answer.right,
          ...(pick === null ? {} : { picked: pick }),
          proof: proofOf(answer),
        },
      }
    ),
  ]
}

/**
 * What the video's description says of the cards the essay doesn't teach:
 * on a line each, what it tests, its question and its answer, as many as it
 * holds, one picked wrong left out last, and how many more there are. `named`
 * is how many it names. YouTube
 * refuses `<` and `>`, so ‹ and › stand for them.
 */
function untaughtText(untaught: ReadonlyArray<Untaught>): {
  readonly text: string
  readonly named: number
} {
  const flat = (text: string): string =>
    text.replace(/\s+/g, " ").trim().replaceAll("<", "‹").replaceAll(">", "›")
  const lines = untaught.map(
    ({ topic, concept, question, coded, answer }) =>
      `${TOPIC_NAMES[topic]}, ${flat(concept.name)}: ${flat(question)}${coded ? " (asked of a few lines of code, not shown here)" : ""} Answer: ${flat(answer)}`
  )
  // Those that stay longest: picked wrong, then in order.
  const kept = [...untaught.keys()].sort(
    (a, b) => Number(untaught[b]?.again) - Number(untaught[a]?.again)
  )
  for (let named = lines.length; ; named--) {
    const more = lines.length - named
    const naming = new Set(kept.slice(0, named))
    const text = [
      "Also asked this week, and not taught in the video:",
      ...lines.filter((_, i) => naming.has(i)),
      ...(more > 0 ? [`And ${more} more, kept at home.`] : []),
    ].join("\n")
    if (
      named === 0 ||
      new TextEncoder().encode(text).length <= DESCRIPTION_MOST_BYTES
    )
      return { text, named }
  }
}

/** What the close says of `left` cards not taught, `named` of them in the description; nothing when every card is. */
function untaughtSaid(left: number, named: number): string {
  if (left === 0) return ""
  const asked =
    left === 1
      ? "One more card was asked this week."
      : `${left} more cards were asked this week.`
  const where =
    named === 0
      ? "Home keeps what was asked, with the answers."
      : left > named
        ? `This video's description names ${named} of them, with the answers.`
        : left === 1
          ? "It is named, with its answer, in this video's description."
          : "They are named, with their answers, in this video's description."
  return `${asked} ${where} `
}

/** The last thing said, in fixed words: long enough that the close is a chapter of its own (`chaptersOf`). */
const AGAIN_SAID =
  "To go through one language again, start from its chapter. Pause on each card, pick one, and say why aloud before the answer is marked."

/** The week's cut list, for `parseCardsEssay` to read. */
function cutOf(
  owed: EssayOwed,
  words: QuickfireWords,
  stamp: { readonly commit: string; readonly date: string },
  leftOut: ReadonlySet<string>
): object {
  const [year = "", number = ""] = owed.week.split("-w")
  const when = `week ${Number(number)} of ${year}`
  const chapters = [...new Set(owed.sets.map(({ topic }) => topic))]
  const topics = inOrder(chapters.map((topic) => TOPIC_NAMES[topic]))
  const left = untaughtText(owed.untaught)
  const shots = owed.sets.flatMap((set, s) =>
    set.cards.flatMap((card, i) => {
      const wrote = words.sets[s]?.cards[i]
      if (wrote === undefined) return []
      const same = owed.sets.filter(({ topic }) => topic === set.topic)
      const before = same
        .slice(0, same.indexOf(set))
        .reduce((sum, { cards }) => sum + cards.length, 0)
      const n = before + i + 1
      const place = {
        set,
        n,
        of: same.reduce((sum, { cards }) => sum + cards.length, 0),
        chapter: n === 1 ? chapters.indexOf(set.topic) + 1 : null,
      }
      return cardShots(place, card, wrote, leftOut)
    })
  )
  return {
    schema: CUT_LIST_SCHEMA,
    title: `Quickfire, ${when}`,
    series: SERIES,
    look: "plain",
    voice: "read",
    stamp: {
      sources: [`paulgsc/some-ui@${stamp.commit}`],
      date: stamp.date,
    },
    ...(owed.untaught.length === 0 ? {} : { description: left.text }),
    shots: [
      shot(
        "intro",
        {
          role: "intro",
          said: `This is Quickfire, ${when}: ${topics}. Short questions, easy to know and easy to forget. ${sentence(words.opening)} Each one is asked, then answered, with why. Pause and pick one before the answer comes.`,
        },
        shapeCard(`Quickfire, ${when}`)
      ),
      ...shots,
      shot(
        "close",
        {
          role: "close",
          said: `${untaughtSaid(owed.untaught.length, left.named)}${sentence(words.close)} ${AGAIN_SAID}`,
        },
        againCard
      ),
    ],
  }
}

/** The week the essay file `name` in the mailbox's `brief` folder is of; null for any other file. */
export const essayWeekOf = (name: string): string | null =>
  QUICKFIRE_KEY.exec(/^cards-essay-(.+)\.json$/.exec(name)?.[1] ?? "")?.[1] ??
  null

type Take = {
  readonly take: string
  readonly ms: number
  readonly wrong: boolean
}

/**
 * The takes to leave out until the rest fit `roomMs`: longest first, those of
 * cards picked wrong last. Then each that fits after all comes back, a wrong
 * card's first and the shortest first, so none is left out for nothing.
 */
function leftOutOf(takes: ReadonlyArray<Take>, roomMs: number): Array<string> {
  /** What playing a take adds over saying that it was left out. */
  const costOf = ({ ms }: Take): number => ms + TAKE_AROUND_MS - LEFT_OUT_MS
  const order = [...takes].sort(
    (a, b) => Number(a.wrong) - Number(b.wrong) || b.ms - a.ms
  )
  let ms = takes.reduce((sum, take) => sum + costOf(take) + LEFT_OUT_MS, 0)
  const out: Array<Take> = []
  for (const take of order) {
    if (ms <= roomMs) break
    ms -= costOf(take)
    out.push(take)
  }
  const back = new Set<Take>()
  for (const take of [...out].reverse()) {
    if (ms + costOf(take) > roomMs) continue
    ms += costOf(take)
    back.add(take)
  }
  return out.filter((take) => !back.has(take)).map(({ take }) => take)
}

export type QuickfireEssay =
  | {
      readonly ok: true
      /** Its name in the mailbox's `brief` folder. */
      readonly name: string
      readonly body: CutList
      /** The takes left out to keep its length, for the routine to say. */
      readonly leftOut: ReadonlyArray<string>
    }
  | { readonly ok: false; readonly problems: ReadonlyArray<string> }

/**
 * The essay of the week `owed`, from the model's `words`, or every problem.
 * `commit` is the some-ui commit the routine ran at, which every card is
 * stamped with, and `date` the day it is written.
 */
export function quickfireEssay(input: {
  readonly owed: EssayOwed
  readonly words: unknown
  readonly commit: string
  readonly date: string
  /** The owner's own employers (`resumeEmployers`), added to the closed list. */
  readonly resumeEmployers: ReadonlyArray<string>
}): QuickfireEssay {
  const { owed, commit, date } = input
  const parsed = QuickfireWordsSchema.safeParse(input.words)
  if (!parsed.success)
    return { ok: false, problems: issueLines(parsed.error, "the words") }
  const words = parsed.data
  const problems = wordsProblems(owed, words, input.resumeEmployers)
  if (problems.length > 0) return { ok: false, problems }
  const key = `quickfire-${owed.week}-${date}`
  const cut = (leftOut: ReadonlySet<string>): object =>
    cutOf(owed, words, { commit, date }, leftOut)
  const made = (leftOut: ReadonlySet<string>): Parsed<CutList> =>
    parseCardsEssay(key, cut(leftOut))
  // Measured before the essay is parsed, which would only say to split it.
  const whole = parseCutList(cut(new Set()))
  if (!whole.ok) return whole
  const takes = owed.sets.flatMap(({ cards }) =>
    cards.flatMap((card) =>
      card.reason.kind === "take"
        ? [{ ...card.reason, wrong: pickedWrong(card) }]
        : []
    )
  )
  // The estimate counts a spoken card's question and pauses, never its take.
  const teachingMs =
    estimatedCardsMs(whole.value) - takes.length * TAKE_AROUND_MS
  if (teachingMs > TEACHING_MOST_MS)
    return {
      ok: false,
      problems: [
        `the words run about ${(teachingMs / 60_000).toFixed(1)} minutes, and the teaching at most ${TEACHING_MOST_MS / 60_000}: keep to about ${owed.wordsPerCard} words a card, each choice's said counted twice, and the opening and close to a sentence or two`,
      ],
    }
  const leftOut = leftOutOf(takes, QUICKFIRE_MOST_MS - teachingMs)
  const essay = made(new Set(leftOut))
  return essay.ok
    ? { ok: true, name: `cards-essay-${key}.json`, body: essay.value, leftOut }
    : essay
}
