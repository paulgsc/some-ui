/**
 * The interview week's `finish` (IW4, #2935): builds next week from the
 * bundle's choices and the model's words, and answers the file to put or
 * every problem, so the model fixes exactly those in its values.
 */
import type {
  Bundle,
  CardSlot,
  QuestionSlot,
  StepSlot,
  Work,
  WorkEntry,
} from "@interview-week/lib/monday/bundle"
import {
  READ_WORDS_PER_MINUTE,
  SCRIPT_WORDS,
  weekFileName,
} from "@interview-week/lib/monday/bundle"
import {
  EMPLOYERS,
  employersIn,
  PLATFORMS,
} from "@interview-week/lib/monday/employers"
import { ValuesSchema } from "@interview-week/lib/monday/values"
import type { StepValues, WeekValues } from "@interview-week/lib/monday/values"
import type {
  Card,
  InterviewWeek,
  Ready,
  WorkSource,
} from "@interview-week/lib/week"
import {
  cardBounds,
  GROUND,
  INTERVIEW_SESSION_SCHEMA,
  INTERVIEW_WEEK_SCHEMA,
  OPENING_CARD,
  readWeek,
  workSourceKey,
} from "@interview-week/lib/week"
import {
  interviewOpenFit,
  interviewQuestionFit,
  openingProblems,
} from "@some-ui/video-render"

/** Which routine wrote the week. */
const BY = "claude-routine"

/**
 * Each text's bounds in words: short enough to say or read on a phone, long
 * enough to say something. A script's are `SCRIPT_WORDS`.
 */
const WORDS = {
  name: { min: 1, max: 4 },
  about: { min: 8, max: 60 },
  title: { min: 1, max: 8 },
  prompt: { min: 4, max: 50 },
  guideline: { min: 4, max: 40 },
  guidelines: { min: 2, max: 5 },
  /** A script's line: one breath. */
  line: { min: 1, max: 30 },
  /** A ready answer's part: a sentence or a few (IW8). */
  part: { min: 6, max: 80 },
  /** The label over a part, like "The options". */
  label: { min: 1, max: 5 },
  /** A note on why a part works, or why a poor answer is poor. */
  note: { min: 4, max: 40 },
  poor: { min: 15, max: 120 },
  /** A cue: a few words to lean on (rung 3). */
  cue: { min: 1, max: 6 },
} as const

/**
 * The most a week's file may weigh as the routine writes it: home refuses a
 * week over 64 KiB (paulgsc/server `interview.rs`, `WEEK_CEILING`).
 */
const WEEK_BYTES_MOST = 64 * 1024

/**
 * How fast an answer is said, for its length against the question's target
 * (IW8): 140 words a minute, a little slower than a read.
 */
export const SAY_WORDS_PER_MINUTE = 140

/**
 * A ready answer's length against its question's target: at least 60% of
 * it, so the answer says enough, and at most all of it, so reading it aloud
 * never runs past (#2931: running past the target is a fault). Another
 * good answer, a different shape, runs from 40% to all of it.
 */
const ANSWER_SHARE = { min: 0.6, max: 1 } as const
const ANOTHER_SHARE = { min: 0.4, max: 1 } as const

/** The words of `text`, as a reader counts them. */
const wordCount = (text: string): number =>
  text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length

function within(
  problems: Array<string>,
  at: string,
  text: string,
  bounds: { readonly min: number; readonly max: number }
): void {
  const n = wordCount(text)
  if (n < bounds.min || n > bounds.max) {
    problems.push(`${at}: ${n} words; write ${bounds.min} to ${bounds.max}`)
  }
}

export type Finished =
  | { ok: true; files: Array<{ name: string; body: InterviewWeek }> }
  | { ok: false; problems: Array<string> }

/** A card's target: its script's words at the read pace, within its bounds (`cardBounds`). */
const cardSeconds = (card: Pick<Card, "source">, script: string): number => {
  const { min, max } = cardBounds(card)
  const seconds = Math.round((wordCount(script) / READ_WORDS_PER_MINUTE) * 60)
  return Math.min(Math.max(seconds, min), max)
}

/** The words a session's company, role, questions and cards are written in. */
type SessionWords = Pick<WeekValues, "company" | "role" | "questions" | "cards">

/**
 * A session's words: each within its bounds, every ready answer against its
 * target and the body of work, and, with `employers`, no real employer named
 * (the week's faux rule, C279). A real step's session names its real company,
 * so it is checked with none (C2120).
 */
function checkWords(
  root: string,
  values: SessionWords,
  problems: Array<string>,
  employers: ReadonlyArray<string> | null,
  slots: ReadonlyArray<QuestionSlot>,
  work: Work
): void {
  const sources = new Map(work.sources.map((s) => [s.key, s]))
  within(problems, `${root}.company.name`, values.company.name, WORDS.name)
  within(problems, `${root}.company.about`, values.company.about, WORDS.about)
  within(problems, `${root}.role.title`, values.role.title, WORDS.title)
  within(problems, `${root}.role.about`, values.role.about, WORDS.about)
  const employer: Array<[string, string]> = [
    [`${root}.company.name`, values.company.name],
    [`${root}.company.about`, values.company.about],
    [`${root}.role.title`, values.role.title],
    [`${root}.role.about`, values.role.about],
  ]
  values.questions.forEach((q, i) => {
    const at = `${root}.questions[${i}] ("${q.id}")`
    within(problems, `${at}.prompt`, q.prompt, WORDS.prompt)
    const n = q.guidelines.length
    if (n < WORDS.guidelines.min || n > WORDS.guidelines.max) {
      problems.push(
        `${at}.guidelines: ${n}; write ${WORDS.guidelines.min} to ${WORDS.guidelines.max}`
      )
    }
    q.guidelines.forEach((g, j) =>
      within(problems, `${at}.guidelines[${j}]`, g, WORDS.guideline)
    )
    // The essay restates the prompt and guidelines as written (EF2), and
    // only now can they be shortened.
    problems.push(...interviewQuestionFit({ ...q, id: at }))
    employer.push([`${at}.prompt`, q.prompt])
    q.guidelines.forEach((g, j) => employer.push([`${at}.guidelines[${j}]`, g]))
    const slot = slots.find((s) => s.id === q.id)
    if (slot !== undefined) {
      checkReady(
        at,
        q.ready,
        slot.targetSeconds,
        sources,
        work.commit,
        problems,
        employer
      )
    }
  })
  if (employers !== null) {
    for (const [at, text] of employer) {
      for (const name of employersIn(text, [...employers, ...PLATFORMS])) {
        problems.push(
          `${at}: names ${name}, a real employer; the interview is for an invented one`
        )
      }
    }
  }
  values.cards.forEach((card, i) => {
    const at = `${root}.cards[${i}] ("${card.id}").script`
    if (card.id === OPENING_CARD)
      problems.push(...openingProblems(card.script, at))
    else within(problems, at, card.script, SCRIPT_WORDS)
    card.script.split("\n").forEach((line, j) => {
      if (wordCount(line) > WORDS.line.max) {
        problems.push(
          `${at}, line ${j + 1}: ${wordCount(line)} words; break a line where a breath belongs, at most ${WORDS.line.max} words`
        )
      }
    })
    for (const name of employersIn(card.script, employers ?? [])) {
      problems.push(`${at}: names ${name}, a real employer`)
    }
  })
}

/** The week's own checks: the essay restates its company and role (EF2), and its company is new. */
function checkWeekCompany(
  values: WeekValues,
  next: NonNullable<Bundle["next"]>,
  problems: Array<string>
): void {
  problems.push(...interviewOpenFit(values))
  if (
    next.earlierCompanies.some(
      (c) => c.toLowerCase() === values.company.name.trim().toLowerCase()
    )
  ) {
    problems.push(
      `week.company.name: "${values.company.name}" was an earlier week's; invent a new one`
    )
  }
}

/**
 * A question's ready answer (IW8): each text's words, its length against the
 * target, and every source in the week's body of work at its commit. A claim
 * with no source is the schema's to refuse (`ReadySchema`).
 */
function checkReady(
  at: string,
  ready: Ready,
  targetSeconds: number,
  work: ReadonlyMap<string, WorkEntry>,
  commit: string,
  problems: Array<string>,
  employer: Array<[string, string]>
): void {
  const sourced = (where: string, sources: ReadonlyArray<WorkSource>): void => {
    sources.forEach((source, k) => {
      const key = workSourceKey(source)
      const entry = work.get(key)
      if (entry === undefined) {
        problems.push(
          `${where}.sources[${k}]: ${key} isn't in the body of work at ${commit.slice(0, 12)}; cite one the bundle's sources list`
        )
      } else if ("path" in source && source.path !== entry.path) {
        problems.push(
          `${where}.sources[${k}]: ${key} is in ${entry.path ?? "no file"}, not ${source.path}`
        )
      }
    })
  }
  const target = (targetSeconds / 60) * SAY_WORDS_PER_MINUTE
  const share = (
    where: string,
    n: number,
    bounds: { readonly min: number; readonly max: number }
  ): void => {
    const min = Math.ceil(target * bounds.min)
    const max = Math.floor(target * bounds.max)
    if (n < min || n > max) {
      problems.push(
        `${where}: ${n} words; at ${SAY_WORDS_PER_MINUTE} a minute against a ${targetSeconds}-second target, write ${min} to ${max}`
      )
    }
  }
  ready.answer.forEach((part, k) => {
    const where = `${at}.ready.answer[${k}]`
    within(problems, `${where}.label`, part.label, WORDS.label)
    within(problems, `${where}.text`, part.text, WORDS.part)
    within(problems, `${where}.note`, part.note, WORDS.note)
    sourced(where, part.sources)
    employer.push(
      [`${where}.label`, part.label],
      [`${where}.text`, part.text],
      [`${where}.note`, part.note]
    )
  })
  share(
    `${at}.ready.answer`,
    ready.answer.reduce((n, part) => n + wordCount(part.text), 0),
    ANSWER_SHARE
  )
  share(
    `${at}.ready.another.text`,
    wordCount(ready.another.text),
    ANOTHER_SHARE
  )
  within(problems, `${at}.ready.another.note`, ready.another.note, WORDS.note)
  sourced(`${at}.ready.another`, ready.another.sources)
  within(problems, `${at}.ready.poor.text`, ready.poor.text, WORDS.poor)
  ready.poor.notes.forEach((note, k) =>
    within(problems, `${at}.ready.poor.notes[${k}]`, note, WORDS.note)
  )
  sourced(`${at}.ready.poor`, ready.poor.sources)
  ready.cues.forEach((cue, k) =>
    within(problems, `${at}.ready.cues[${k}]`, cue, WORDS.cue)
  )
  employer.push(
    [`${at}.ready.another.text`, ready.another.text],
    [`${at}.ready.another.note`, ready.another.note],
    [`${at}.ready.poor.text`, ready.poor.text],
    ...ready.poor.notes.map((note, k): [string, string] => [
      `${at}.ready.poor.notes[${k}]`,
      note,
    ]),
    ...ready.cues.map((cue, k): [string, string] => [
      `${at}.ready.cues[${k}]`,
      cue,
    ])
  )
}

/** The same ids, once each, in any order: what the bundle asks for against what the values fill. */
function checkSlots(
  at: string,
  wanted: ReadonlyArray<string>,
  given: ReadonlyArray<string>,
  problems: Array<string>
): void {
  const seen = new Set<string>()
  for (const id of given) {
    if (!wanted.includes(id))
      problems.push(`${at}: "${id}" isn't one the bundle asks for`)
    else if (seen.has(id)) problems.push(`${at}: "${id}" is written twice`)
    seen.add(id)
  }
  for (const id of wanted) {
    if (!seen.has(id)) problems.push(`${at}: write "${id}", as the bundle asks`)
  }
}

/** The questions and cards of a session, from the bundle's slots and the model's words. */
function built(
  questions: ReadonlyArray<QuestionSlot>,
  cards: ReadonlyArray<CardSlot>,
  values: SessionWords
): Pick<InterviewWeek, "questions" | "cards"> {
  const words = (id: string): SessionWords["questions"][number] | undefined =>
    values.questions.find((q) => q.id === id)
  const scripts = (id: string): string =>
    values.cards.find((c) => c.id === id)?.script ?? ""
  return {
    questions: questions.map((q) => ({
      id: q.id,
      family: q.family,
      variant: q.variant,
      prompt: words(q.id)?.prompt ?? "",
      targetSeconds: q.targetSeconds,
      guidelines: words(q.id)?.guidelines ?? [],
      ground: GROUND[q.family],
      ...(words(q.id) === undefined ? {} : { ready: words(q.id)?.ready }),
      ...(q.call === undefined
        ? {}
        : { source: { kind: "call", id: q.call.id } as const }),
    })),
    cards: cards.map((c) => ({
      id: c.id,
      source: c.source,
      situation: c.situation,
      script: scripts(c.id),
      targetSeconds: cardSeconds(c, scripts(c.id)),
    })),
  }
}

/** `session` read through its one door and weighed: the file to put, or its problems. */
function filed(
  root: string,
  session: InterviewWeek,
  problems: Array<string>
): { name: string; body: InterviewWeek } | null {
  const read = readWeek(session)
  if (!read.ok) {
    problems.push(...read.problems.map((p) => `${root}: ${p}`))
    return null
  }
  // As `jsonText` writes it: two-space indent and a trailing newline.
  const bytes = new TextEncoder().encode(
    `${JSON.stringify(read.week, null, 2)}\n`
  ).length
  if (bytes > WEEK_BYTES_MOST) {
    problems.push(
      `${root}: the session is ${bytes} bytes, and home keeps one of at most ${WEEK_BYTES_MOST}: shorten the ready answers' notes and the poor answers first`
    )
    return null
  }
  return { name: weekFileName(read.week.id), body: read.week }
}

/** The questions' and cards' ids against the slots', under `root`. */
function checkIds(
  root: string,
  slots: Pick<StepSlot, "questions" | "cards">,
  values: SessionWords,
  problems: Array<string>
): void {
  checkSlots(
    `${root}.questions`,
    slots.questions.map((q) => q.id),
    values.questions.map((q) => q.id),
    problems
  )
  checkSlots(
    `${root}.cards`,
    slots.cards.map((c) => c.id),
    values.cards.map((c) => c.id),
    problems
  )
}

/** This week, from its slots and words. */
function weekFile(
  next: NonNullable<Bundle["next"]>,
  values: WeekValues,
  work: Work,
  employers: ReadonlyArray<string>,
  problems: Array<string>
): { name: string; body: InterviewWeek } | null {
  const before = problems.length
  checkIds("week", next, values, problems)
  checkWeekCompany(values, next, problems)
  checkWords("week", values, problems, employers, next.questions, work)
  if (problems.length > before) return null
  return filed(
    "week",
    {
      schema: INTERVIEW_WEEK_SCHEMA,
      id: next.id,
      by: BY,
      opens: next.opens,
      due: next.due,
      company: values.company,
      role: values.role,
      ...built(next.questions, next.cards, values),
    },
    problems
  )
}

/**
 * A real step's session (#3844), from its slot and words: the company is
 * the deck's, as is the role's title when the deck names one.
 */
function stepFile(
  root: string,
  slot: StepSlot,
  values: StepValues,
  work: Work,
  problems: Array<string>
): { name: string; body: InterviewWeek } | null {
  const before = problems.length
  if ((slot.role === null) !== (values.role.title !== undefined)) {
    problems.push(
      slot.role === null
        ? `${root}.role.title: the deck names no role; write its title`
        : `${root}.role.title: the deck names the role "${slot.role}"; leave the title out`
    )
    return null
  }
  const role = {
    title: slot.role ?? values.role.title ?? "",
    about: values.role.about,
  }
  const words: SessionWords = {
    company: { name: slot.company, about: values.company.about },
    role,
    questions: values.questions,
    cards: values.cards,
  }
  checkIds(root, slot, words, problems)
  checkWords(root, words, problems, null, slot.questions, work)
  if (problems.length > before) return null
  return filed(
    root,
    {
      schema: INTERVIEW_SESSION_SCHEMA,
      id: slot.id,
      occasion: {
        for: "step",
        outcomeId: slot.outcomeId,
        kind: slot.kind,
        on: slot.on,
        research: values.research,
      },
      by: BY,
      opens: slot.opens,
      due: slot.due,
      company: words.company,
      role,
      ...built(slot.questions, slot.cards, words),
    },
    problems
  )
}

/**
 * This week and each step's session from `bundle` and the model's `values`,
 * checked; `employers` are the owner's own (`resumeEmployers`), added to the
 * closed list the week is held to.
 */
export function finish(input: {
  readonly bundle: Bundle
  readonly values: unknown
  readonly resumeEmployers: ReadonlyArray<string>
}): Finished {
  const parsed = ValuesSchema.safeParse(input.values)
  if (!parsed.success) {
    return {
      ok: false,
      problems: parsed.error.issues.map(
        (i) => `values.${i.path.join(".")}: ${i.message}`
      ),
    }
  }
  const { bundle } = input
  const { week, steps } = parsed.data
  const problems: Array<string> = []
  const files: Array<{ name: string; body: InterviewWeek }> = []
  const keep = (file: { name: string; body: InterviewWeek } | null): void => {
    if (file !== null) files.push(file)
  }
  const { next, work } = bundle
  if ((next === null) !== (week === null)) {
    problems.push(
      next === null
        ? "week must be null: the mailbox already holds this week"
        : `week is null, but the bundle asks for ${next.id}`
    )
  } else if (next !== null && week !== null && work !== null) {
    keep(
      weekFile(
        next,
        week,
        work,
        [...EMPLOYERS, ...input.resumeEmployers],
        problems
      )
    )
  }
  checkSlots(
    "steps",
    bundle.steps.map((s) => s.outcomeId),
    steps.map((s) => s.outcomeId),
    problems
  )
  steps.forEach((values, i) => {
    const slot = bundle.steps.find((s) => s.outcomeId === values.outcomeId)
    if (slot === undefined || work === null) return
    keep(
      stepFile(
        `steps[${i}] ("${values.outcomeId}")`,
        slot,
        values,
        work,
        problems
      )
    )
  })
  return problems.length > 0 ? { ok: false, problems } : { ok: true, files }
}
