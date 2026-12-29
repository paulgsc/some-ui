/**
 * "Work it through with any model" (RR35, paulgsc/some-ui#4057): one ticket
 * of the week as markdown, for whichever chat the owner opens (Claude,
 * ChatGPT, Gemini) to work through with them. Pasted into a fresh chat it is
 * enough: the chat's part (a partner who asks and answers nothing until the
 * owner commits), the setup, the real code with a GitHub link to its lines
 * at their pinned commit, each repository at that commit, the forks with
 * their options, and the drill of the same pattern.
 *
 * - **Never the lead.** Each option is in as the phone shows it, its
 *   decision, its case and the model it rests on, so the owner and the chat
 *   speak of the same choices; which one the routine recommends is left
 *   out, and the options go in an order of their own (`forkLines`), so the
 *   chat doesn't start from it.
 * - **The owner's prediction only when they ask** (`prediction`): their
 *   pick at each fork, by option. A fork they decided for themselves says
 *   so, without the words, which are a voice take, and no take ever goes in
 *   a copy.
 *
 * The `partner` case of the hand-off family (`HandOff`,
 * `@some-ui/core-utils`); `lib/tutor-copy` is its sibling here.
 */
import type { Pick as ForkPick } from "@rust-rounds/lib/decisions"
import type { CodeExcerpt, Ticket, Week } from "@rust-rounds/lib/formats/week"
import { languageOf } from "@rust-rounds/lib/formats/week"
import { codeLanguageOf } from "@rust-rounds/lib/week-play/code"
import {
  CODE_REPOS,
  codeRefLink,
  codeRefName,
  codeRepoLink,
  fenced,
  fnv1a,
  handOffTitle,
  shuffledBySeed,
} from "@some-ui/core-utils"

export type PartnerCopyInput = {
  readonly week: Week
  readonly ticket: Ticket
  /**
   * The owner's pick at each fork, by fork from 1 (null where none), when
   * they switched their prediction on; null to leave it out.
   */
  readonly prediction: ReadonlyArray<ForkPick | null> | null
}

const PARTNER = [
  "Be my reasoning partner, not my answer key. This is an exercise from my own code, and the point is that I reason it through.",
  "",
  "- Ask me questions, one or two at a time, about what I think happens and why.",
  "- Don't tell me the answer, or which option you'd pick, until I've committed to one and said why.",
  "- Once I've committed, push on my reasoning: what would make it wrong, and what I haven't weighed.",
  "- The code is pinned to a commit, so the links show exactly the lines I'm reading. Open them if you can; the lines are below too.",
]

function codeLines(code: ReadonlyArray<CodeExcerpt>): Array<string> {
  if (code.length === 0) return []
  const lines = ["## The code", ""]
  for (const excerpt of code) {
    lines.push(
      `### ${codeRefName(excerpt)}`,
      "",
      `At ${excerpt.commit}: ${codeRefLink(excerpt)}`,
      "",
      fenced(excerpt.text, codeLanguageOf(excerpt.path)),
      ""
    )
  }
  // Each repository once, at each commit the code names.
  const pinned = new Map<string, string>()
  for (const { repo, commit } of code) {
    pinned.set(
      `${repo}@${commit}`,
      `- ${CODE_REPOS[repo]} at ${commit}: ${codeRepoLink({ repo, commit })}`
    )
  }
  lines.push(
    "## The repositories, at the commits above",
    "",
    ...pinned.values(),
    ""
  )
  return lines
}

/**
 * Each fork's options in an order of their own, the same for the same
 * ticket and fork whatever order the file lists them in: the file's order
 * is the routine's, and a chat could read
 * the recommended one from where it habitually sits. Their letters stay the
 * phone's, so the owner and the chat name the same option.
 */
function forkLines(ticket: Ticket): Array<string> {
  const lines = ["## The forks I decide", ""]
  ticket.forks.forEach((fork, index) => {
    lines.push(`${index + 1}. ${fork.question}`)
    // By letter first, so the file's order can't reach the shuffle.
    const order = shuffledBySeed(
      [...fork.options].sort((a, b) => (a.id < b.id ? -1 : 1)),
      fnv1a(`${ticket.id}:${index + 1}`)
    )
    for (const option of order) {
      lines.push(
        `   - ${option.id}: ${option.decision}`,
        `     Its case: ${option.why}`,
        `     It rests on: ${option.model.name}`
      )
    }
  })
  lines.push("")
  return lines
}

function predictionLines(
  ticket: Ticket,
  prediction: PartnerCopyInput["prediction"]
): Array<string> {
  if (prediction === null) return []
  const lines = ["## What I predicted", ""]
  ticket.forks.forEach((fork, index) => {
    const pick = prediction[index] ?? null
    const said =
      pick === null
        ? "not decided yet"
        : pick.kind === "own"
          ? "my own decision, which I said aloud; ask me for it"
          : `${pick.option}: ${
              fork.options.find(({ id }) => id === pick.option)?.decision ??
              "an option this fork no longer lists"
            }`
    lines.push(`${index + 1}. ${said}`)
  })
  lines.push("")
  return lines
}

/** The whole copy, ready for the clipboard or the share sheet. */
export function copyForPartner(input: PartnerCopyInput): string {
  const { week, ticket } = input
  const stated = [
    ...week.sla.map(({ id, what, target }) => `- ${id}: ${what}, ${target}`),
    ...ticket.figures.map(({ id, text }) => `- ${id}: ${text}`),
  ]
  const lines = [
    `# ${handOffTitle({ purpose: "partner", ticket: ticket.id })}`,
    "",
    ...PARTNER,
    "",
    "## The setup",
    "",
    week.story,
    "",
    `My role: ${week.role}`,
    "",
    `### ${ticket.id}: ${ticket.title}`,
    "",
    ticket.spec,
    "",
    ...(stated.length === 0
      ? []
      : ["What's stated, never measured:", "", ...stated, ""]),
    ...codeLines(ticket.code ?? []),
    ...forkLines(ticket),
    "## A small drill of the same pattern",
    "",
    fenced(ticket.program, languageOf(ticket)),
    "",
    ...predictionLines(ticket, input.prediction),
  ]
  return `${lines.join("\n").trimEnd()}\n`
}
