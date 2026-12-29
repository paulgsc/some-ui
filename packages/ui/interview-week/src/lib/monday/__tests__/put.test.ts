import { putFiles } from "@interview-week/lib/monday/put"
import { expect, it } from "vitest"

const KEY = "quickfire-key-2027-w02-rust.json"
const SET = "quickfire-set-2027-w02-rust.json"
const FILES = [KEY, SET].map((name) => ({ name, body: {} }))

/** Puts the two files to a mailbox that answers each name with `answers`, in turn, the last one again. */
async function putTo(
  answers: Record<string, ReadonlyArray<number | "lost">>
): Promise<{ failed: boolean; went: Array<string>; lines: string }> {
  const went: Array<string> = []
  const left = new Map(Object.entries(answers).map(([k, v]) => [k, [...v]]))
  const { lines, failed } = await putFiles(
    FILES,
    (folder, name) => {
      went.push(`${folder}/${name}`)
      const own = left.get(name) ?? [201]
      const status = (own.length > 1 ? own.shift() : own[0]) ?? 201
      return status === "lost"
        ? Promise.reject(new Error("socket hang up"))
        : Promise.resolve({ status, text: "" })
    },
    () => Promise.resolve()
  )
  return { failed, went, lines: lines.join("\n") }
}

it("puts a key in its own folder, before its set", async () => {
  expect(await putTo({})).toMatchObject({
    failed: false,
    went: [`quickfire-key/${KEY}`, `brief/${SET}`],
  })
})

it("tries a set again that got no answer, so its key is never left alone", async () => {
  const made = await putTo({ [SET]: ["lost", 503, 201] })
  expect(made.failed).toBe(false)
  expect(made.went).toHaveLength(4)
})

it("holds a set back whose key was refused, and doesn't ask again", async () => {
  const made = await putTo({ [KEY]: [409] })
  expect(made).toMatchObject({ failed: true, went: [`quickfire-key/${KEY}`] })
  expect(made.lines).toContain("not put, as its key wasn't")
})

it("says what never answered, and goes on to the next file", async () => {
  const made = await putTo({ [KEY]: ["lost"] })
  expect(made.failed).toBe(true)
  expect(made.lines).toContain("no answer: socket hang up")
})

it("puts each key right before its own set, so a run that dies costs one subject at most", async () => {
  const topics = ["nextjs", "react", "rust", "typescript"]
  const named = (kind: string): Array<string> =>
    topics.map((topic) => `quickfire-${kind}-2027-w02-${topic}.json`)
  const essay = "cards-essay-quickfire-2027-w01-2027-01-11.json"
  const went: Array<string> = []
  // As `finish` leaves them, by name: every key before any set.
  await putFiles(
    [essay, ...named("key"), ...named("set")].map((name) => ({
      name,
      body: {},
    })),
    (_folder, name) => {
      went.push(name)
      return Promise.resolve({ status: 201, text: "" })
    },
    () => Promise.resolve()
  )
  expect(went).toEqual([
    ...topics.flatMap((topic) => [
      `quickfire-key-2027-w02-${topic}.json`,
      `quickfire-set-2027-w02-${topic}.json`,
    ]),
    essay,
  ])
})
