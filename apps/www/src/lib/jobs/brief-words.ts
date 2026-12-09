/**
 * The brief deck's words (JOBMAIL-BRIEF), in the person's terms: what each
 * card is, what I can answer, and where the plan is. One table, so no
 * machinery reaches the screen (CLAUDE.md, "State in the person's terms").
 */
import type {
  BriefCardKind,
  NextStepReason,
  PrepPart,
  Readiness,
} from "@some-ui/job-desk"

export const BRIEF_WORDS = {
  /** On a job that waits, the way into its brief. */
  read: "Read the brief",
  /** On a job I said go to, the way into its plan. */
  plan: "Your plan",
  /** The deck's name, for a screen reader. */
  cards: "cards",
  steps: "steps",
  back: "Back to Jobs",
  title: (company: string, role: string | null): string =>
    role === null ? company : `${role} at ${company}`,
  card: {
    about: "What they are",
    highlights: "Highlights",
    lowlights: "Lowlights",
    "fit-for": "Why you fit",
    "fit-against": "Why you might not",
    verdict: "Go on, or not",
  } satisfies Record<BriefCardKind, string>,
  /** The brief's own recommendation, on its last card. */
  recommends: { go: "It says go on.", "no-go": "It says let this one pass." },
  /** Where the points came from, under each card. */
  from: "From",
  yourWork: "your résumé",
  go: "I’ll go on",
  noGo: "Not this one",
  /** After Go, how ready I feel; any one records it. */
  readyAsk: "How ready do you feel?",
  ready: {
    ready: "Ready",
    unsure: "Unsure",
    "not-ready": "Not ready",
  } satisfies Record<Readiness, string>,
  /** Records a go without saying how ready. */
  skipReady: "Rather not say",
  /** After No-go, why; any one records it. */
  whyAsk: "Why not?",
  reason: {
    interview: "I don’t expect to do well in the interview",
    assessment: "I don’t expect to do well in the test",
    role: "The role",
    company: "The company",
    pay: "The pay",
    timing: "The timing",
    other: "Something else",
  } satisfies Record<NextStepReason, string>,
  /** An optional line of my own, sent with the tap. */
  ownWords: "In your own words (optional)",
  /** What I said, kept: shown on the last card once I answered. */
  said: {
    go: (readiness: Readiness | undefined): string =>
      readiness === undefined
        ? "You said you’ll go on."
        : `You said you’ll go on, feeling ${BRIEF_WORDS_READY_LOWER[readiness]}.`,
    "no-go": (reason: NextStepReason): string =>
      `You let this one pass: ${BRIEF_WORDS_REASON_LOWER[reason]}.`,
    done: "You said you did your part.",
  },
  /** Answering again is kept too, and the newest answer stands. */
  changeMind: "Change your answer",
  /** Said over the screen once an answer is kept. */
  kept: "Kept. It’s in your record.",
  notKept: "That wasn’t kept on this phone. Try again.",
  /** Before the plan comes. */
  planComing: "Your plan is on its way. It comes here by tomorrow morning.",
  /** On a card, before the plan has come. */
  planSoon: "Your plan is on its way",
  noBrief: "No brief for this one yet. It comes here by tomorrow morning.",
  /** Today's list of jobs I said I'll go on with. */
  gettingReady: "Getting ready",
  /** Takes a job off Getting ready: I did my part (kept as done). */
  doneReady: "I’ve done this step",
  part: {
    "phone-screen": "The phone screen",
    assessment: "The assessment",
    interview: "The interview",
    offer: "The offer",
    reply: "Your reply",
  } satisfies Record<PrepPart, string>,
  minutes: (n: number): string => `About ${String(n)} minutes`,
} as const

const BRIEF_WORDS_READY_LOWER: Record<Readiness, string> = {
  ready: "ready",
  unsure: "unsure",
  "not-ready": "not ready",
}

const BRIEF_WORDS_REASON_LOWER: Record<NextStepReason, string> = {
  interview: "you don’t expect to do well in the interview",
  assessment: "you don’t expect to do well in the test",
  role: "the role",
  company: "the company",
  pay: "the pay",
  timing: "the timing",
  other: "something else",
}
