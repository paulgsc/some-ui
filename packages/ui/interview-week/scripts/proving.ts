/** The tools a Quickfire card and a reading are proved with, as this machine has them. */
import { setTimeout } from "node:timers/promises"
import type { Proving } from "@interview-week/lib/quickfire/finish"
import { pageReader } from "@interview-week/lib/quickfire/pages"
import { prove, proveReact } from "@some-ui/program-proof/node"

/** How long a documentation page may take to answer. */
const ANSWER_MS = 30_000

export const PROVING: Proving = {
  run: async (subject, program) =>
    subject === "react"
      ? proveReact(program)
      : { run: await prove(subject, program) },
  page: pageReader(
    (url) => fetch(url, { signal: AbortSignal.timeout(ANSWER_MS) }),
    setTimeout
  ),
}
