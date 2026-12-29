/**
 * A program's proof, whatever its language: what each language's `expect`
 * and run are, and whether a run did what was said.
 */
import { assertNever } from "@some-ui/core-utils"

import type { Language } from "./language"
import type { RustcRun, RustExpect } from "./rust"
import type { TypeScriptExpect, TypeScriptRun } from "./typescript"

/** What a program is said to do, by its language. */
export type Expects = {
  readonly rust: RustExpect
  readonly typescript: TypeScriptExpect
}

/** What a program did, by its language. */
export type Runs = {
  readonly rust: RustcRun
  readonly typescript: TypeScriptRun
}

export type ProgramExpect = Expects[Language]
export type ProgramRun = Runs[Language]

/**
 * Whether the run did what `expect` says: the same outcome, the same error
 * code, the same stdout (trailing whitespace aside). A run that was stopped
 * matches nothing.
 */
export function expectMatches(expect: ProgramExpect, run: ProgramRun): boolean {
  switch (expect.outcome) {
    case "compile-error": {
      return run.outcome === "compile-error" && run.code === expect.code
    }
    case "prints": {
      return (
        run.outcome === "prints" &&
        run.stdout.trimEnd() === expect.stdout.trimEnd()
      )
    }
    case "panics":
    case "throws": {
      return run.outcome === expect.outcome
    }
    default: {
      return assertNever(expect)
    }
  }
}
