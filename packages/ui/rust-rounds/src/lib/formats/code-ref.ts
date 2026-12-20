/**
 * A reference to real code as a Rust Rounds week holds it (RR32,
 * paulgsc/some-ui#4054): a repository the owner keeps, a full commit, a path
 * in it and its first and last line, at most `CODE_REF_LINES_MOST`. The
 * shape and its readers (name, GitHub link, reading the lines at the commit)
 * are `@some-ui/core-utils`' `CodeRef`, shared with an essay's claim
 * sources; this is its schema.
 */
import type { CodeRef } from "@some-ui/core-utils"
import {
  CODE_REF_LINES_MOST,
  CODE_REPO_NAMES,
  FULL_COMMIT,
  isRepoPath,
} from "@some-ui/core-utils"
import { z } from "zod"

export const CodeRepoSchema = z.enum(CODE_REPO_NAMES)

export const CodeRefSchema = z.strictObject({
  repo: CodeRepoSchema,
  commit: z
    .string()
    .regex(FULL_COMMIT, "a commit's 40 hex digits, never a branch that moves"),
  path: z.string().refine(isRepoPath, "it isn't a path inside the repository"),
  lines: z
    .tuple([z.int().positive(), z.int().positive()])
    .refine(
      ([first, last]) => first <= last,
      "its first line is after its last"
    )
    .refine(
      ([first, last]) => last - first < CODE_REF_LINES_MOST,
      `a reference holds at most ${CODE_REF_LINES_MOST} lines`
    ),
}) satisfies z.ZodType<CodeRef>
