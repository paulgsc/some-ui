/**
 * Where a long render command is, as it goes (#2793): one `Progress`
 * (`@some-ui/core-utils`) for the command this process runs, so a scene
 * drawn deep inside it says its step without every caller handing it down.
 * Its lines go to stderr, so what a command makes, and what it prints on
 * stdout (JSON, or the count lines home's render worker reads), stay the
 * same bytes. Silent until `sayingWhere` begins one, and in a test.
 */
import type { Progress, ProgressClock } from "@some-ui/core-utils"
import {
  SILENT_PROGRESS,
  startProgress,
  systemClock,
} from "@some-ui/core-utils"

let current: Progress = SILENT_PROGRESS

/** The running command's progress; silent when none is being said. */
export const commandProgress = (): Progress => current

/**
 * The flag every long command takes to say nothing of where it is. What it
 * makes, prints and refuses is the same either way.
 */
export const QUIET_OPTION = {
  quiet: { type: "boolean", default: false },
} as const

/**
 * Runs `main` as the command `label`, saying where it is until it ends: done
 * in how long, or nothing more when it throws, so a refusal's own lines are
 * the last ones said.
 */
export async function sayingWhere<T>(
  label: string,
  { quiet }: { readonly quiet: boolean },
  main: () => Promise<T>,
  ports: {
    readonly clock: ProgressClock
    readonly write: (line: string) => void
  } = {
    clock: systemClock,
    write: (line) => void process.stderr.write(`${line}\n`),
  }
): Promise<T> {
  if (quiet) return main()
  const progress = startProgress(label, ports.clock, ports.write)
  current = progress
  try {
    const made = await main()
    progress.finish()
    return made
  } finally {
    progress.stop()
    current = SILENT_PROGRESS
  }
}
