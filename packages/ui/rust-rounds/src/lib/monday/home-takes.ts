/**
 * Whether the home that will take next week leaves a TypeScript program out
 * of rust-runner's queue (RR41, #4475). One from before that hands it to
 * rustc and keeps the refusal for good, so no week holds one until the home
 * running now has that half. Home's phones note in the mailbox
 * (`index-phones-…`, #4345) says the commit it runs, and the server's clone
 * what its code there reads. Anything that can't be told counts as not yet.
 */
import { TYPESCRIPT_FROM } from "@rust-rounds/lib/formats/week-id"
import type { ReadFile } from "@some-ui/core-utils"
import { CODE_REPOS } from "@some-ui/core-utils"
import { z } from "zod"

/** Home's phones notes in the mailbox's `index`. */
export const PHONES_INDEX = /^index-phones-\d{8}T\d{9}Z\.json$/

const PhonesSchema = z.object({
  routine: z.literal("phones"),
  home: z.string().regex(/^[0-9a-f]{40}$/),
})

/** The commit home says it runs, or null when its note doesn't say. */
export function homeCommit(note: unknown): string | null {
  const parsed = PhonesSchema.safeParse(note)
  return parsed.success ? parsed.data.home : null
}

/** Where home reads what a week's programs are written in. */
const READER = "crates/db/rust_round/src/week.rs"

export type HomeTakes =
  | { readonly takes: true }
  | { readonly takes: false; readonly why: string }

/** Whether the home at `commit` takes a TypeScript program, by its own code. */
export function homeTakes(commit: string | null, read: ReadFile): HomeTakes {
  if (commit === null)
    return { takes: false, why: "the mailbox doesn't say what home runs" }
  const code = read(CODE_REPOS.server, commit, READER)
  if (code.kind !== "file")
    return {
      takes: false,
      why: `home runs ${commit}, whose ${READER} can't be read here`,
    }
  return code.text.includes('"typescript" =>')
    ? { takes: true }
    : {
        takes: false,
        why: `home runs ${commit}, which would give TypeScript to rustc`,
      }
}

/** Whether `week` holds TypeScript: its date is `TYPESCRIPT_FROM` or later, and home takes it. */
export const holdsTypeScript = (week: string, home: boolean): boolean =>
  home && week >= TYPESCRIPT_FROM
