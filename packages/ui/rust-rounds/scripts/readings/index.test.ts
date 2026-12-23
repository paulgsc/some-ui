// @vitest-environment node
/**
 * Publishing a week's readings (RR40, #4156), against a repository of this
 * test's own. The family: nothing there yet, the week's file there already,
 * the same chapters again, another run's push since the clone was made, a
 * file there that isn't readings, a guard that refuses, or a commit that
 * can't be made, and the same try again once it's put right, a clone of
 * something else, one with work of its own, and a source the licences
 * there don't name.
 */
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import type { ReadingsFile } from "@rust-rounds/lib/formats/chapter"
import {
  ReadingsFileSchema,
  readingsFile,
  readingsPath,
} from "@rust-rounds/lib/formats/chapter"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { publish } from "."

const WEEK = "2027-w02"
const LICENCES = "rust-readings/LICENSES.md"

const file = (...ids: Array<string>): ReadingsFile =>
  readingsFile(
    WEEK,
    ids.map((id) => ({
      id,
      what: "What",
      passage: [{ kind: "text", text: "Words.", depth: 0 }],
      credit: "Whose.",
      url: "https://doc.rust-lang.org/std/",
      plain: ["Plainly."],
    }))
  )

let root = ""
let bare = ""
let clones = 0

const git = (cwd: string, ...args: Array<string>): string => {
  const ran = spawnSync("git", args, { cwd, encoding: "utf8" })
  if (ran.status !== 0) throw new Error(ran.stderr)
  return ran.stdout
}

/** A fresh clone, in a folder of its own. */
const clone = (): string => {
  const name = `clone-${String((clones += 1))}`
  git(root, "clone", "-q", bare, name)
  return join(root, name)
}

const write = (dir: string, path: string, text: string): void => {
  mkdirSync(dirname(join(dir, path)), { recursive: true })
  writeFileSync(join(dir, path), text)
}

/** Commits `text` at `path` on `main`, as another run would. */
const elsewhere = (path: string, text: string): void => {
  const other = clone()
  write(other, path, text)
  git(other, "add", "-A")
  git(other, "commit", "-q", "-m", "elsewhere")
  git(other, "push", "-q", "origin", "HEAD:main")
}

const published = (): Array<string> =>
  ReadingsFileSchema.parse(
    JSON.parse(git(bare, "show", `main:${readingsPath(WEEK)}`))
  ).chapters.map(({ id }) => id)

describe("publishing a week's readings", () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "rust-readings-"))
    bare = join(root, "paulgsc", "testing.git")
    for (const who of ["AUTHOR", "COMMITTER"]) {
      vi.stubEnv(`GIT_${who}_NAME`, "A test")
      vi.stubEnv(`GIT_${who}_EMAIL`, "test@example.com")
    }
    mkdirSync(bare, { recursive: true })
    git(bare, "init", "-q", "--bare", "-b", "main")
    elsewhere("scripts/guard.py", "raise SystemExit(0)\n")
    elsewhere(LICENCES, "[std](https://doc.rust-lang.org/std/)\n")
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    rmSync(root, { recursive: true, force: true })
  })

  it("adds the week's file, then a folded-in ticket's chapters to it, once", async () => {
    const dir = clone()
    expect(await publish(file("a-1"), dir)).toMatchObject({ ok: true })
    expect(await publish(file("b-1"), dir)).toMatchObject({ ok: true })
    expect(published()).toEqual(["a-1", "b-1"])
    const at = git(bare, "rev-parse", "main")
    expect(await publish(file("b-1"), dir)).toMatchObject({
      ok: true,
      said: expect.stringMatching(/published already/),
    })
    expect(git(bare, "rev-parse", "main")).toBe(at)
  })

  it("keeps what another run published since the clone was made", async () => {
    const dir = clone()
    elsewhere(readingsPath(WEEK), JSON.stringify(file("a-1")))
    expect(await publish(file("b-1"), dir)).toMatchObject({ ok: true })
    expect(published()).toEqual(["a-1", "b-1"])
  })

  it("says why, and pushes nothing, when it can't", async () => {
    const dir = clone()
    git(dir, "remote", "set-url", "origin", join(root, "paulgsc", "some-ui"))
    expect(await publish(file("a-1"), dir)).toMatchObject({
      ok: false,
      why: expect.stringMatching(/isn't a clone of paulgsc\/testing/),
    })
    git(dir, "remote", "set-url", "origin", bare)
    git(dir, "remote", "set-url", "--push", "origin", join(root, "other"))
    expect(await publish(file("a-1"), dir)).toMatchObject({
      ok: false,
      why: expect.stringMatching(/isn't a clone of paulgsc\/testing/),
    })
    git(dir, "remote", "set-url", "--push", "origin", bare)
    elsewhere(readingsPath(WEEK), "{}")
    expect(await publish(file("a-1"), dir)).toMatchObject({
      ok: false,
      why: expect.stringMatching(/isn't a week's readings/),
    })
    elsewhere("scripts/guard.py", "raise SystemExit('too big')\n")
    elsewhere(readingsPath(WEEK), JSON.stringify(file("z-1")))
    expect(await publish(file("a-1"), dir)).toMatchObject({
      ok: false,
      why: "too big",
    })
    expect(published()).toEqual(["z-1"])
  })

  it("publishes nothing until the licences there name every source quoted", async () => {
    const dir = clone()
    const refused = {
      ok: false,
      why: expect.stringMatching(
        /LICENSES\.md there doesn't name The Rust standard library's documentation/
      ),
    }
    // A page of it is mentioned, but it has no row of its own.
    elsewhere(
      LICENCES,
      "[book](https://doc.rust-lang.org/book/) https://doc.rust-lang.org/std/vec\n"
    )
    expect(await publish(file("a-1"), dir)).toMatchObject(refused)
    const other = clone()
    git(other, "rm", "-q", LICENCES)
    git(other, "commit", "-q", "-m", "gone")
    git(other, "push", "-q", "origin", "HEAD:main")
    expect(await publish(file("a-1"), dir)).toMatchObject(refused)
    elsewhere(LICENCES, "[std](https://doc.rust-lang.org/std/)\n")
    const { chapters, ...week } = file("a-1", "b-1")
    const two = chapters.map((chapter) =>
      chapter.id === "a-1"
        ? chapter
        : { ...chapter, url: "https://doc.rust-lang.org/book/ch04-01.html" }
    )
    expect(await publish({ ...week, chapters: two }, dir)).toMatchObject({
      ok: false,
      why: expect.stringMatching(/name The Rust Programming Language: /),
    })
    expect(await publish(file("a-1"), dir)).toMatchObject({ ok: true })
  })

  it("publishes on the next try once what stopped it is put right", async () => {
    const dir = clone()
    elsewhere("scripts/guard.py", "raise SystemExit('too big')\n")
    expect(await publish(file("a-1"), dir)).toMatchObject({ why: "too big" })
    elsewhere("scripts/guard.py", "raise SystemExit(0)\n")
    vi.stubEnv("GIT_AUTHOR_NAME", "")
    expect(await publish(file("a-1"), dir)).toMatchObject({
      ok: false,
      why: expect.stringMatching(/ident/),
    })
    vi.stubEnv("GIT_AUTHOR_NAME", "A test")
    expect(await publish(file("a-1"), dir)).toMatchObject({ ok: true })
    expect(published()).toEqual(["a-1"])
  })

  it("leaves the clone's own commits and files as they were", async () => {
    const dir = clone()
    write(dir, "notes", "mine")
    git(dir, "add", "notes")
    git(dir, "commit", "-q", "-m", "mine")
    write(dir, "more", "mine")
    const before = git(dir, "rev-parse", "main")
    expect(await publish(file("a-1"), dir)).toMatchObject({ ok: true })
    expect(git(dir, "rev-parse", "main")).toBe(before)
    expect(git(dir, "status", "--porcelain")).toBe("?? more\n")
    expect(git(dir, "worktree", "list").trim().split("\n")).toHaveLength(1)
    expect(git(bare, "ls-tree", "--name-only", "main")).not.toMatch(/notes/)
  })
})
