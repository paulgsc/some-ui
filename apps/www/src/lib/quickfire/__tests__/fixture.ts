/** A week's sets as home would give them, for the tests and the fit page. No answer is in one. */
import type { QuickfireSet } from "@some-ui/interview-week"

import type { QuickfirePorts } from "@/lib/quickfire/runtime"

export const NOW = Date.parse("2027-01-13T18:00:00Z")

const WEEK = {
  schema: "some-ui.quickfire-set/1",
  by: "claude-routine",
  opens: "2027-01-11T00:00:00-08:00",
  due: "2027-01-17T23:59:00-08:00",
} as const

export const TYPESCRIPT: QuickfireSet = {
  ...WEEK,
  id: "2027-w02-typescript",
  topic: "typescript",
  cards: [
    {
      kind: "knowledge",
      id: "q1",
      subject: "typescript",
      level: "everyday",
      question:
        "wait(ms) resolves after ms milliseconds. Does forEach respect the await? What does this print?",
      code: {
        language: "typescript",
        text: 'const list = [300, 100, 200]\nlist.forEach(async (ms) => {\n  await wait(ms)\n  console.log(ms)\n})\nconsole.log("done")',
      },
      choices: [
        { id: "A", text: "300, 100, 200, done" },
        { id: "B", text: "done, 100, 200, 300" },
        { id: "C", text: "100, 200, 300, done" },
        { id: "D", text: "done, 300, 100, 200" },
      ],
    },
    {
      kind: "knowledge",
      id: "q2",
      subject: "typescript",
      level: "sometimes",
      question: "Which of these checks an object and keeps its own type?",
      choices: [
        { id: "A", text: "satisfies" },
        { id: "B", text: "as" },
      ],
    },
  ],
}

export const REACT: QuickfireSet = {
  ...WEEK,
  id: "2027-w02-react",
  topic: "react",
  cards: [
    {
      kind: "knowledge",
      id: "q1",
      subject: "react",
      level: "everyday",
      question: "Which hook keeps a value without rendering again?",
      choices: [
        { id: "A", text: "useState" },
        { id: "B", text: "useRef" },
      ],
    },
  ],
}

/** A phone with no home: nothing held there, and nothing heard. */
export const NO_HOME: Pick<QuickfirePorts, "home" | "hear" | "came"> = {
  home: {
    held: () => [],
    subscribe: () => () => undefined,
    watch: () => () => undefined,
    refresh: () => Promise.resolve(),
    onScreen: () => undefined,
  },
  hear: () => Promise.resolve({ kind: "unpaired" }),
  came: () => Promise.resolve({ kind: "unpaired" }),
}
