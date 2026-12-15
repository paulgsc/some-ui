/** Jobs: the phone's picks and finds, and the desktop's morning run. */
import type { Choice, Pipeline } from "@engagement/lib/registry"

/** A pick's steps (`lib/jobs/words`' `steps`). */
const PICK_STEPS: ReadonlyArray<Choice> = [
  { id: "read", name: "Read" },
  { id: "decide", name: "Decide" },
  { id: "resume", name: "Résumé" },
  { id: "apply", name: "Apply" },
  { id: "ending", name: "Ending" },
]

/**
 * A pick's steps as a flow: leaving its ending for another screen
 * is finishing it; leaving read, résumé or apply is leaving it part-way.
 * Decide is neither: passing on a pick ends it there, and the record, not
 * the event, says which happened.
 */
const PICK_FLOW = {
  finishedAt: ["ending"],
  exercisedAt: [],
  partWayAt: ["read", "resume", "apply"],
} as const

/**
 * The interview week as a flow (CLK6, C1758), read as every flow is: by
 * where a sitting leaves it for another screen, not by its steps between
 * its own pages. Leaving on saying an answer is finishing; leaving while
 * reading the answer, reading it aloud or reading a script is leaving
 * after an exercise; leaving on the way in, a list, a question or how a
 * week goes is leaving it part-way. Past weeks is none: it looks back.
 */
const INTERVIEW_FLOW = {
  finishedAt: ["say"],
  exercisedAt: ["study", "aloud", "read"],
  partWayAt: ["way-in", "questions", "question", "reads", "how"],
} as const

/**
 * The interview week's pages, each a place (WALK5's friction, C861): its way
 * in, the questions, a question and its rungs, the reads, how a week goes,
 * and past weeks (`apps/www/src/lib/interview-week/places.ts` maps a route
 * to one).
 */
const INTERVIEW_PLACES: ReadonlyArray<Choice> = [
  { id: "way-in", name: "The week" },
  { id: "questions", name: "Questions" },
  { id: "question", name: "A question" },
  { id: "study", name: "Read the answer" },
  { id: "aloud", name: "Read it aloud" },
  { id: "say", name: "Say it" },
  { id: "reads", name: "Scripts" },
  { id: "read", name: "A script" },
  { id: "how", name: "How a week goes" },
  { id: "past", name: "Past weeks" },
]

const jobs: Pipeline = {
  id: "jobs",
  name: "Jobs",
  wing: "jobs",
  domain: "jobs",
  opened: { kind: "root", affordance: "today" },
  affordances: [
    // Today itself, on screen: the wing's root, so a day it is opened counts
    // though it lists no pick (silence, #3338; C861).
    {
      id: "today",
      surface: "apk",
      name: "Today",
      routes: ["/jobs"],
      offer: null,
      emits: ["taken", "left"],
      // Opening Today is not doing anything in Jobs (#3338): opened, not touched.
      touches: false,
      places: [{ id: "today", name: "Today" }],
    },
    // Today: the one pick it opens on.
    {
      id: "todays-pick",
      surface: "apk",
      name: "Today's pick",
      routes: ["/jobs", "/jobs/pick/$day/$pickId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over", "left"],
      touches: true,
      places: PICK_STEPS,
      flow: PICK_FLOW,
    },
    // Every other pick of the digest, and earlier days' still open, behind a tap.
    {
      id: "other-pick",
      surface: "apk",
      name: "Another pick",
      routes: ["/jobs", "/jobs/pick/$day/$pickId"],
      offer: "listed",
      emits: ["offered", "taken", "passed-over", "left"],
      touches: true,
      places: PICK_STEPS,
      flow: PICK_FLOW,
    },
    // Scout: a posting I found myself, for the run's second opinion.
    {
      id: "scout",
      surface: "apk",
      name: "A posting you found",
      routes: ["/jobs/scout"],
      offer: null,
      emits: ["taken"],
      touches: true,
    },
    // Record: every pick taken, and what came of it.
    {
      id: "record",
      surface: "apk",
      name: "How each went",
      routes: ["/jobs/record"],
      offer: null,
      emits: ["taken", "left"],
      touches: true,
      places: [{ id: "record", name: "How each went" }],
    },
    // A reply that asks me a next step: its deck, and what I did about it
    // (JOBMAIL-STEP).
    {
      id: "brief",
      surface: "apk",
      name: "A next step's brief",
      routes: ["/jobs/brief/$outcomeId"],
      offer: null,
      emits: ["taken"],
      touches: true,
    },
    // Interview: the week's mock interview and reads, said aloud (IW5), with
    // its way in: the questions and how a week goes (IW15).
    {
      id: "interview-week",
      surface: "apk",
      name: "The interview week",
      routes: [
        "/jobs/interview",
        "/jobs/interview/questions",
        "/jobs/interview/how",
        "/jobs/interview/past",
        "/jobs/interview/q/$question",
        "/jobs/interview/q/$question/study",
        "/jobs/interview/q/$question/aloud",
        "/jobs/interview/q/$question/say",
        "/jobs/interview/reads",
        "/jobs/interview/reads/$card",
      ],
      offer: null,
      emits: ["taken", "left"],
      touches: true,
      places: INTERVIEW_PLACES,
      flow: INTERVIEW_FLOW,
    },
    // One way into interview practice (RD3b, C2390): the interview week's
    // `taken` and `left` carry the entry's id.
    {
      id: "practice-entry",
      surface: "apk",
      name: "A way into interview practice",
      routes: ["/jobs/interview"],
      offer: null,
      emits: ["entered"],
      touches: false,
    },
    // The desktop: one morning's run, what it picked and why.
    {
      id: "morning-run",
      surface: "web",
      name: "The morning run",
      routes: ["/job-run"],
      offer: null,
      emits: ["taken"],
      touches: true,
    },
  ],
}

export const JOBS: ReadonlyArray<Pipeline> = [jobs]
