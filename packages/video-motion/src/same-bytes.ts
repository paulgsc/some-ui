/**
 * Makes a file one or more times and holds every run to the first's bytes
 * (VR1), saying each step as it goes (#2793): each run is a step of how
 * many, and a later run's time left is estimated from the run before. The
 * sums go to `say` (the command's own lines); the steps go to `progress`,
 * which the command writes to stderr, so nothing here changes what is made.
 */
import type { Progress } from "@some-ui/core-utils"
import { Refused } from "@some-ui/video-render/node"

export type SameBytesPorts = {
  readonly sha256: (file: string) => Promise<string | null>
  readonly say: (line: string) => void
  readonly progress: Progress
  readonly now: () => number
}

/**
 * Makes `what` `times` times with `make`, which returns where it wrote it,
 * saying each one's sum and how long it took; refused, past the first,
 * unless every sum matches it.
 */
export async function sameBytes(
  what: string,
  times: number,
  ports: SameBytesPorts,
  make: (run: number) => Promise<string>,
  differ?: (first: string, other: string) => Promise<string>
): Promise<void> {
  const made: Array<{ file: string; sha: string }> = []
  let before: number | undefined
  for (let run = 0; run < times; run++) {
    ports.progress.step({
      name: times > 1 ? `${what} run` : what,
      ...(times > 1 ? { of: { index: run + 1, total: times } } : {}),
      ...(before === undefined ? {} : { expectedMs: before }),
    })
    const started = ports.now()
    const file = await make(run)
    const sha = await ports.sha256(file)
    if (sha === null) throw new Refused(`${file} could not be read`)
    before = ports.now() - started
    ports.say(
      `${what} run ${String(run + 1)}: ${sha} in ${(before / 1000).toFixed(1)} s`
    )
    made.push({ file, sha })
  }
  const [first] = made
  const other = made.find((m) => m.sha !== first?.sha)
  if (first && other) {
    let where = ""
    if (differ) {
      ports.progress.step({ name: `${what}: finding the frames that differ` })
      where = `: ${await differ(first.file, other.file).catch((error: unknown) => `the frames could not be compared (${String(error)})`)}`
    }
    throw new Refused(`${what} is not the same bytes every run${where}`)
  }
  if (times > 1) ports.say(`${what}: the same bytes ${String(times)} times`)
}
