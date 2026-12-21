/**
 * Real code, pinned (RR32, #4054): naming and linking a code reference, and
 * reading its lines at its commit. The family: what a reference names (one
 * line or a range, either repository) against what the reader finds (no
 * clone, no commit, no file, fewer lines, blank lines, the lines themselves),
 * and the path rule an essay's sources share.
 */
import type { CodeRef, ReadFile } from "@core-utils/lib/source-excerpt"
import {
  codeRefLink,
  codeRepoLink,
  codeRefName,
  excerptAt,
  fileLines,
  isRepoPath,
  lineCountOf,
} from "@core-utils/lib/source-excerpt"
import { describe, expect, it } from "vitest"

const AT = "0123456789abcdef0123456789abcdef01234567"
const FILE = ["fn a() {}", "", "fn b() {", "    a();", "}", ""].join("\n")

const ref = (over: Partial<CodeRef> = {}): CodeRef => ({
  repo: "server",
  commit: AT,
  path: "apps/servers/file_host/src/handlers/clock.rs",
  lines: [3, 5],
  ...over,
})

/** A clone of the server holding `FILE` at `AT`; no clone of some-ui. */
const read: ReadFile = (repo, commit, path) => {
  if (repo !== "paulgsc/server") return { kind: "no-clone" }
  if (commit !== AT) return { kind: "no-commit" }
  return path === ref().path ? { kind: "file", text: FILE } : { kind: "absent" }
}

describe("the path rule and a file's lines", () => {
  it.each([
    ["src/main.rs", true],
    ["Makefile", true],
    ["", false],
    ["/etc/passwd", false],
    ["../x", false],
    ["a/./b", false],
    ["a//b", false],
    ["a/", false],
  ])("reads %j as a path inside a repository: %s", (path, inside) => {
    expect(isRepoPath(path)).toBe(inside)
  })

  it("counts a final newline as ending the last line, not starting one", () => {
    expect(fileLines("a\nb\n")).toEqual(["a", "b"])
    expect(fileLines("a\r\nb")).toEqual(["a", "b"])
    expect(fileLines("")).toEqual([])
  })
})

describe("naming and linking", () => {
  it("names one line or a range", () => {
    expect(codeRefName(ref())).toBe(
      "server apps/servers/file_host/src/handlers/clock.rs:3-5"
    )
    expect(codeRefName(ref({ lines: [4, 4] }))).toBe(
      "server apps/servers/file_host/src/handlers/clock.rs:4"
    )
    expect(lineCountOf(ref())).toBe(3)
  })

  it("links GitHub at its own commit, never a branch", () => {
    expect(codeRefLink(ref())).toBe(
      `https://github.com/paulgsc/server/blob/${AT}/apps/servers/file_host/src/handlers/clock.rs#L3-L5`
    )
    expect(codeRefLink(ref({ repo: "some-ui", lines: [7, 7] }))).toBe(
      `https://github.com/paulgsc/some-ui/blob/${AT}/apps/servers/file_host/src/handlers/clock.rs#L7`
    )
    expect(codeRepoLink(ref())).toBe(
      `https://github.com/paulgsc/server/tree/${AT}`
    )
  })
})

describe("excerptAt", () => {
  it("reads the lines it names, joined by newlines", () => {
    expect(excerptAt(ref(), read)).toEqual({
      ok: true,
      text: "fn b() {\n    a();\n}",
    })
  })

  it("reads up to the file's last line, a final newline not one", () => {
    expect(excerptAt(ref({ lines: [5, 5] }), read).ok).toBe(true)
    expect(excerptAt(ref({ lines: [5, 6] }), read)).toEqual({
      ok: false,
      why: `it has 5 lines at ${AT}, and the reference reads up to line 6`,
    })
  })

  it.each([
    ["no clone of its repository", ref({ repo: "some-ui" }), /no clone/],
    ["a clone without its commit", ref({ commit: "f".repeat(40) }), /hold/],
    ["no such file", ref({ path: "src/main.rs" }), /no such file/],
    ["blank lines", ref({ lines: [2, 2] }), /blank/],
  ])("refuses %s", (_, given, why) => {
    const excerpt = excerptAt(given, read)
    expect(excerpt.ok).toBe(false)
    if (!excerpt.ok) expect(excerpt.why).toMatch(why)
  })
})
