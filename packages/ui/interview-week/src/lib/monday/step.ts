/**
 * What a real step's session asks (#3844, C2121): policy, kept in code
 * (C771), so it moves with the story. Each kind of step gets the questions
 * its real counterpart asks, in the order it asks them, as family and
 * variant pairs from the closed list (`FAMILIES`), so the compiler holds
 * every pair. The model words each one for the real company and role.
 *
 * - **A phone screen** is a recruiter's first call: who you are, why them,
 *   why now, what you've done that the role needs, pay, and your questions.
 * - **An interview** goes deeper: what you build, a project like the role's,
 *   two times you…, a decision you made, and how you'd start.
 * - **An assessment** is talked through: what the role needs, then how you'd
 *   approach its problems, the trade-offs and how you'd check the result.
 */
import type { FAMILIES, Family } from "@interview-week/lib/week"
import type { RehearsedKind } from "@some-ui/job-desk"

/** A family and one of its variants: the compiler refuses a variant the family lacks. */
type Pair = {
  [F in Family]: readonly [F, keyof (typeof FAMILIES)[F] & string]
}[Family]

export const STEP_PLANS: Readonly<Record<RehearsedKind, ReadonlyArray<Pair>>> =
  {
    "phone-screen": [
      ["about-yourself", "walk-me-through"],
      ["why-this-role", "why-this-company"],
      ["why-this-role", "why-now"],
      ["the-role", "your-experience"],
      ["logistics", "pay"],
      ["logistics", "questions-for-them"],
    ],
    interview: [
      ["about-yourself", "what-you-build"],
      ["the-role", "a-project-like-this"],
      ["a-time-you", "ambiguity"],
      ["a-time-you", "failure"],
      ["decision", "why-this-over-that"],
      ["the-role", "how-you-would-start"],
    ],
    assessment: [
      ["the-role", "your-experience"],
      ["approach", "talk-me-through"],
      ["approach", "trade-offs"],
      ["approach", "testing-it"],
    ],
  }

/** Where a step's session's reads are given: as an interviewer asks for one. */
export const STEP_CARD_SITUATIONS = ["interview-project", "demo-opening"]
