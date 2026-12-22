/**
 * The what-ifs already run for a run's folder (#4117, C2763), as `finish` and
 * `fold` keep them in `<run>/what-ifs.json`: a what-if asked for again with
 * the same base, patch and command isn't run again.
 */
import { CodeRepoSchema } from "@rust-rounds/lib/formats/code-ref"
import type { whatIfsOf } from "@rust-rounds/lib/monday/finish"
import { z } from "zod"

export type AskedWhatIf = ReturnType<typeof whatIfsOf>[number]

const HeldRunSchema = z.strictObject({
  /** Its place in the values now, as `finish`'s problems count it. */
  key: z.string(),
  repo: CodeRepoSchema,
  base: z.string(),
  patch: z.string(),
  run: z.string(),
  status: z.number(),
  tail: z.string(),
})
export type HeldRun = z.infer<typeof HeldRunSchema>

/**
 * The run each of `asked` already has in `held`, the file's body, under its
 * key now. A body that isn't a list of runs holds none, so all run again.
 */
export function heldRuns(
  asked: ReadonlyArray<AskedWhatIf>,
  held: unknown
): Array<HeldRun> {
  const parsed = z.array(HeldRunSchema).safeParse(held)
  if (!parsed.success) return []
  return asked.flatMap((each) => {
    const run = parsed.data.find(
      (last) =>
        last.repo === each.repo &&
        last.base === each.base &&
        last.patch === each.patch &&
        last.run === each.run
    )
    return run === undefined ? [] : [{ ...run, key: each.key }]
  })
}
