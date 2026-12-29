/**
 * "Copy for a tutor": the log as markdown, for any chat to answer with the
 * next round. Pasted into a chat with no other context, it is enough: it
 * carries the card era's tutor instructions and the formats (`CARD-TUTOR.md`,
 * kept until RR20 #2696 retires the cards; the weekly routine's are
 * `ROUTINE.md`), one worked example, the problems found in the last round,
 * the tutor notes so far, and the log with every voice note's transcript
 * inline. It names notes
 * by id and never holds audio.
 *
 * The instructions and the example are not written here, so neither can
 * drift: `CARD-TUTOR.md` is the tutor's own text, and the example is the one
 * the schemas are tested against (`lib/worked-example`).
 *
 * The `tutor` case of the hand-off family (`HandOff`, `@some-ui/core-utils`,
 * RR35): `partner` (`lib/partner-copy`) is its sibling in Rust Rounds.
 */
import CARD_TUTOR from "@rust-rounds-root/CARD-TUTOR.md?raw"
import type {
  Card,
  CardEvent,
  CardRef,
  Round,
  RoundLog,
  Session,
  TutorNotes,
} from "@rust-rounds/lib/formats"
import { resolvePrograms } from "@rust-rounds/lib/formats"
import type { Finding } from "@rust-rounds/lib/lint"
import { describeFinding } from "@rust-rounds/lib/lint"
import { INDEXING_01, INDEXING_01_NOTES } from "@rust-rounds/lib/worked-example"
import { assertNever, fenced, handOffTitle } from "@some-ui/core-utils"
import type { RustcRun } from "@some-ui/program-proof"

/**
 * Whether sittings were played that the copy's log lacks: home holds some the
 * phone doesn't (`some`), or may (`unknown`). A phone keeps the newest of what
 * home holds, and the copy carries what the phone has (C2925). `none` misses
 * one case: a sitting with no note or paste, each of its cards played again
 * since, leaves nothing in home's answer to tell it by.
 */
export type LeftOut = "none" | "some" | "unknown"

export type TutorCopyInput = {
  log: RoundLog
  leftOut: LeftOut
  /** The rounds the log's cards come from; a card from one not here is shown by its ids and what was logged. */
  rounds: ReadonlyArray<Round>
  /** The tutor notes written with the last round; null before the first. */
  notes: TutorNotes | null
  /** What home transcribed, by note id. */
  transcripts: ReadonlyMap<string, string>
  /** What the intake reported on the last round taken (`ReplyIntake`). */
  findings: ReadonlyArray<Finding>
}

const ABOUT = [
  "Exported from Rust Rounds on the owner's phone, for a tutor writing the next round.",
  "Rust Rounds shows the owner small Rust programs and what rustc really did with them. The owner answers by voice, and nothing is graded.",
  "Below are the tutor's instructions with the file formats, a worked example, the tutor notes so far, and the log, with each voice note's transcript inline.",
  "Reply with the next round and the rewritten tutor notes, as the instructions say.",
]

/** Markdown with every heading one level deeper, fenced lines left alone. */
function nested(markdown: string): string {
  let inFence = false
  return markdown
    .split("\n")
    .map((line) => {
      if (line.startsWith("```")) inFence = !inFence
      return !inFence && /^#+ /.test(line) ? `#${line}` : line
    })
    .join("\n")
}

const json = (value: unknown): string =>
  fenced(JSON.stringify(value, null, 2), "json")

const said = (
  note: string,
  transcripts: ReadonlyMap<string, string>
): string => {
  const transcript = transcripts.get(note)
  return transcript === undefined
    ? `\`${note}\` (not transcribed yet)`
    : `\`${note}\`: "${transcript}"`
}

/** rustc's text for a run, with what it printed while compiling first. */
function runText(compileStderr: string, rest: string): string {
  return compileStderr === "" ? rest : `${compileStderr}${rest}`
}

function runLines(run: RustcRun | null): Array<string> {
  if (run === null) return ["- rustc: no recorded run was held for this card."]
  const head = `- rustc ${run.toolchain}:`
  switch (run.outcome) {
    case "compile-error": {
      return [
        `${head} does not compile (${run.code ?? "no error code"}).`,
        "",
        fenced(run.stderr, "text"),
        "",
      ]
    }
    case "prints": {
      return [
        `${head} compiles, runs and prints its stdout (below, after anything rustc printed while compiling).`,
        "",
        fenced(runText(run.compileStderr, run.stdout), "text"),
        "",
      ]
    }
    case "panics": {
      return [
        `${head} compiles and panics.`,
        "",
        fenced(runText(run.compileStderr, run.stdout + run.stderr), "text"),
        "",
      ]
    }
    case "stopped": {
      return [
        `${head} compiles, and the sandbox stopped it (${run.why}).`,
        "",
        fenced(runText(run.compileStderr, run.stdout + run.stderr), "text"),
        "",
      ]
    }
    default: {
      return assertNever(run)
    }
  }
}

/** A round on this phone, with each card's program built once. */
type Known = { round: Round; programs: ReadonlyMap<string, string> }

/** What the card showed: its program and question. */
function cardLines(
  card: Card,
  known: Known,
  transcripts: ReadonlyMap<string, string>
): Array<string> {
  if (card.kind === "refine") {
    return [
      `- Brought back ${said(card.note, transcripts)}`,
      `- Nudge: "${card.nudge}" Aim: ${card.aim}. Asked to say: "${card.say}"`,
    ]
  }
  const lines =
    card.kind === "variant"
      ? [
          `- Card ${card.of} with line ${card.hunk.line} changed to \`${card.hunk.replace}\`.`,
        ]
      : []
  const program = known.programs.get(card.id) ?? ""
  lines.push("", fenced(program, "rust"), "", `- Asked: "${card.ask}"`)
  return lines
}

function eventLines(
  event: CardEvent,
  rounds: ReadonlyMap<string, Known>,
  transcripts: ReadonlyMap<string, string>
): Array<string> {
  const known = rounds.get(event.round)
  const card = known?.round.cards.find((each) => each.id === event.card)
  const title = `#### ${event.round}, card ${event.card}`
  const lines =
    known === undefined || card === undefined
      ? [title, "", `- At ${event.at}. The card itself is not on this phone.`]
      : [
          `${title} (${card.kind})`,
          "",
          `- At ${event.at}.`,
          ...cardLines(card, known, transcripts),
        ]
  if (event.refines !== null && card?.kind !== "refine") {
    lines.push(`- Brought back ${said(event.refines, transcripts)}`)
  }
  // A card played before TALK5 may carry what was picked, or a move on
  // before rustc's result was shown: the log keeps both as they were.
  if (event.picked !== null) lines.push(`- Picked "${event.picked}".`)
  lines.push(
    event.note === null
      ? "- Said nothing."
      : `- Said ${said(event.note, transcripts)}`
  )
  if (event.skipped) lines.push("- Moved on before rustc's result was shown.")
  lines.push(...runLines(event.rustc), "")
  return lines
}

const refs = (cards: ReadonlyArray<CardRef>): string =>
  cards.length === 0
    ? "none"
    : cards.map((ref) => `${ref.round} card ${ref.card}`).join(", ")

function sessionLines(
  session: Session,
  rounds: ReadonlyMap<string, Known>,
  transcripts: ReadonlyMap<string, string>
): Array<string> {
  const lines = [`### Session ${session.id}, opened ${session.startedAt}`, ""]
  for (const event of session.cards) {
    lines.push(...eventLines(event, rounds, transcripts))
  }
  for (const paste of session.fromMyDesk) {
    lines.push(
      `#### From the owner's desk, at ${paste.at}`,
      "",
      "An error from the owner's own code:",
      "",
      fenced(paste.pasted, "text"),
      "",
      paste.note === null
        ? "- Said nothing about it."
        : `- Said ${said(paste.note, transcripts)}`,
      ""
    )
  }
  lines.push(
    `- Pinned: ${refs(session.pinned)}.`,
    `- Your guesses rustc disagreed with: ${refs(session.tutorGuessedWrong)}.`,
    ""
  )
  return lines
}

/** What the lint and the intake found in the last round taken, for the tutor to fix in the next. */
function problemLines(findings: ReadonlyArray<Finding>): Array<string> {
  if (findings.length === 0) return []
  return [
    "## Problems in the last round",
    "",
    "The app took your last round and found these. Avoid them in the next:",
    "",
    ...findings.map((finding) => `- ${describeFinding(finding)}`),
    "",
  ]
}

const LEFT_OUT: Readonly<Record<Exclude<LeftOut, "none">, string>> = {
  some: "This log is not all of it: the owner's home computer holds sittings this phone doesn't, so a card or a note missing here may still have been played or said.",
  unknown:
    "This log may not be all of it: this phone can't tell what else the owner played, so a card or a note missing here may still have been played or said.",
}

/** The whole copy, ready for the share sheet or the clipboard. */
export function copyForTutor(input: TutorCopyInput): string {
  const rounds = new Map(
    input.rounds.map((round): [string, Known] => [
      round.id,
      { round, programs: resolvePrograms(round) },
    ])
  )
  const lines = [
    `# ${handOffTitle({ purpose: "tutor" })}`,
    "",
    ...ABOUT,
    "",
    nested(CARD_TUTOR.trimEnd()),
    "",
    "## The worked example",
    "",
    "The owner's first round, and the tutor notes written with it. Match the shape; write your own programs and edges.",
    "",
    json(INDEXING_01),
    "",
    json(INDEXING_01_NOTES),
    "",
    ...problemLines(input.findings),
    "## The tutor notes so far",
    "",
    input.notes === null
      ? "None yet: start them with your round."
      : json(input.notes),
    "",
    "## The log",
    "",
  ]
  if (input.leftOut !== "none") lines.push(LEFT_OUT[input.leftOut], "")
  else if (input.log.sessions.length === 0)
    lines.push("Nothing played yet.", "")
  for (const session of input.log.sessions) {
    lines.push(...sessionLines(session, rounds, input.transcripts))
  }
  return `${lines.join("\n").trimEnd()}\n`
}
