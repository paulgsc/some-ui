/**
 * A `file_host` timeout gets no further attempts (retrying multiplies the
 * `client.ts` deadline); every other `file_host` failure still gets 3. And
 * which reads need a network (OFW1; `./offline.test.tsx` runs it offline).
 */

import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { queryClient } from "@/providers/tanstack-query"
import { describe, expect, it } from "vitest"

import { FileHostUnreachableError } from "@/lib/file-host-config"

function retryFn(): (failureCount: number, error: Error) => boolean {
  const { retry } = queryClient.getDefaultOptions().queries ?? {}
  if (typeof retry !== "function") {
    throw new Error(
      "expected queries.retry to be a function - this test would otherwise silently pass against a stale `retry: 3`"
    )
  }
  return retry
}

describe("queryClient default retry policy", () => {
  it("does not retry a file_host timeout at all", () => {
    const retry = retryFn()
    const timeout = new FileHostUnreachableError(
      "sessions",
      new DOMException(
        "file_host did not answer sessions within the deadline",
        "TimeoutError"
      )
    )

    expect(retry(0, timeout)).toBe(false)
    expect(retry(1, timeout)).toBe(false)
    expect(retry(2, timeout)).toBe(false)
  })

  it("still retries a non-timeout file_host failure up to 3 times", () => {
    const retry = retryFn()
    const connectionRefused = new FileHostUnreachableError(
      "sessions",
      new TypeError("Failed to fetch")
    )

    expect(retry(0, connectionRefused)).toBe(true)
    expect(retry(1, connectionRefused)).toBe(true)
    expect(retry(2, connectionRefused)).toBe(true)
    expect(retry(3, connectionRefused)).toBe(false)
  })

  it("still retries a plain, non-file_host error up to 3 times (unrelated failures keep their existing behavior)", () => {
    const retry = retryFn()
    const somethingElse = new Error("unrelated")

    expect(retry(0, somethingElse)).toBe(true)
    expect(retry(2, somethingElse)).toBe(true)
    expect(retry(3, somethingElse)).toBe(false)
  })
})

/**
 * Every file of the app's and its UI packages' with a read: one the phone answers itself, or one that says for
 * itself whether it waits for a network ("online") or fails and says so
 * ("always"). One of the phone's own has how many it makes, so a read added to
 * it, as to a new file, is in neither until someone says which.
 */
const OWN: Readonly<Record<string, number>> = {
  "apps/www/src/components/composer/scene-editor/use-scene-library.ts": 1,
  "apps/www/src/components/settings/device-voice-field.tsx": 1,
  "apps/www/src/lib/tenant/queries.ts": 5,
  // Only `skipToken`, for no game.
  "apps/www/src/routes/_dashboard/_apk/journal/takes/$kind.tsx": 1,
  "packages/ui/topik/src/lib/topik/adapter/server/query-bridge.ts": 2,
  "packages/ui/topik/src/lib/topik/adapter/server/topik-metadata-queries/index.ts": 3,
  "packages/ui/topik/src/lib/topik/adapter/server/topik-queries/index.ts": 2,
  "packages/ui/topik/src/lib/topik/adapter/server/tree-feed-queries/index.ts": 2,
}

/**
 * Every file of the app's and its UI packages' with a write, and how many. Each
 * goes to the phone's own store, but for the copy of an older session, which
 * home alone has whole (`lib/study-sessions/older`): offline it fails and says
 * so. Another that needs a network is named in OFW1's Tolerance as it is
 * counted here.
 */
const WRITES: Readonly<Record<string, number>> = {
  "apps/www/src/lib/study-sessions/index.ts": 1,
  "apps/www/src/lib/tenant/hooks.ts": 8,
}

const REPO = fileURLToPath(new URL("../../../../../", import.meta.url))
const sources = (dir: string): ReadonlyArray<string> =>
  readdirSync(`${REPO}${dir}`, { recursive: true, encoding: "utf8" })
    .filter(
      (file) =>
        /\.tsx?$/.test(file) &&
        !/(^|\/)(__tests__|test-support|node_modules|dist)\//.test(file) &&
        !file.includes(".test.")
    )
    .map((file) => `${dir}/${file}`)

/** How often each file of the app's and its packages' says each of `words`, its comments left out. */
function counted(
  ...words: ReadonlyArray<RegExp>
): ReadonlyArray<{ file: string; counts: ReadonlyArray<number> }> {
  const packages = readdirSync(`${REPO}packages/ui`).map(
    (name) => `packages/ui/${name}`
  )
  return ["apps/www/src", ...packages].flatMap(sources).map((file) => {
    const source = readFileSync(`${REPO}${file}`, "utf8").replace(
      /^\s*(\*|\/\/).*$/gm,
      ""
    )
    return {
      file,
      counts: words.map((word) => source.match(word)?.length ?? 0),
    }
  })
}

it("OFW1: each file with a read is the phone's own, or says whether it waits for a network", () => {
  const reads = counted(
    /\bqueryFn(:|,|\()/g,
    /\bnetworkMode: "(online|always)"/g
  ).flatMap(({ file, counts: [count = 0, said = 0] }) =>
    count === 0 ? [] : [{ file, count, said }]
  )
  expect(
    Object.fromEntries(
      reads
        .filter(({ said }) => said === 0)
        .map(({ file, count }) => [file, count])
    )
  ).toEqual(OWN)
  expect(reads.filter(({ count, said }) => said > 0 && said !== count)).toEqual(
    []
  )
})

it("OFW1: each write is one that was looked at", () => {
  expect(
    Object.fromEntries(
      counted(/\bmutationFn(:|,|\()/g).flatMap(
        ({ file, counts: [count = 0] }) => (count === 0 ? [] : [[file, count]])
      )
    )
  ).toEqual(WRITES)
})
