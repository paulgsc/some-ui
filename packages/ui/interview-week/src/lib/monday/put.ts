/**
 * What a routine puts in the mailbox, in order and whole (IW4, #2935; #4474).
 *
 * A Quickfire set's key goes in a folder of its own, which home can't read
 * (C3028), and right before its set (`inPutOrder`); a set whose key didn't go stays
 * back, since its answers would be nowhere. A key with no set is worse: a key
 * never changes, so that subject would have no cards all week. So a put that got
 * no answer, or the mailbox's own failure, is tried again: the same bytes
 * twice are one file.
 */
import { KEY_FILE, setFileName } from "@interview-week/lib/quickfire/routine"

/** How long to leave the mailbox before each try, in milliseconds. */
const TRIES = [0, 2_000, 10_000, 30_000] as const

type Answer = { readonly status: number; readonly text: string }

const folderOf = (name: string): string =>
  KEY_FILE.test(name) ? "quickfire-key" : "brief"

/** One file put, its answer the last try's. */
async function putOnce(
  ask: () => Promise<Answer>,
  wait: (ms: number) => Promise<unknown>
): Promise<{ readonly ok: boolean; readonly said: string }> {
  let said = ""
  for (const ms of TRIES) {
    await wait(ms)
    try {
      const { status, text } = await ask()
      if (status === 201 || status === 200)
        return { ok: true, said: String(status) }
      said = `${status} ${text.trim()}`
      if (status < 500) return { ok: false, said }
    } catch (error) {
      said = `no answer: ${error instanceof Error ? error.message : String(error)}`
    }
  }
  return { ok: false, said }
}

/** `files` with each key right before its own set, so a run that dies between two puts leaves one key alone at most. */
function inPutOrder<F extends { readonly name: string }>(
  files: ReadonlyArray<F>
): Array<F> {
  const keys = files.filter(({ name }) => KEY_FILE.test(name))
  const pairs = keys.flatMap((key) => {
    const set = setFileName(KEY_FILE.exec(key.name)?.[1] ?? "")
    return [key, ...files.filter(({ name }) => name === set)]
  })
  return [...pairs, ...files.filter((file) => !pairs.includes(file))]
}

/** Puts `files`; a line for each, and whether any didn't go. */
export async function putFiles(
  files: ReadonlyArray<{ readonly name: string; readonly body: unknown }>,
  put: (folder: string, name: string, body: unknown) => Promise<Answer>,
  wait: (ms: number) => Promise<unknown>
): Promise<{
  readonly lines: ReadonlyArray<string>
  readonly failed: boolean
}> {
  const lines: Array<string> = []
  const keyless = new Set<string>()
  let failed = false
  for (const { name, body } of inPutOrder(files)) {
    if (keyless.has(name)) {
      lines.push(`${name}: not put, as its key wasn't`)
      continue
    }
    const { ok, said } = await putOnce(
      () => put(folderOf(name), name, body),
      wait
    )
    lines.push(`${name}: ${said}`)
    if (ok) continue
    failed = true
    const set = KEY_FILE.exec(name)?.[1]
    if (set !== undefined) keyless.add(setFileName(set))
  }
  return { lines, failed }
}
