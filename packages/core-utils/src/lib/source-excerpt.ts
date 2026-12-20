/**
 * Real code, pinned (RR32, paulgsc/some-ui#4054): some lines of a file in a
 * repository at a commit. Two kinds of record name such an excerpt: an
 * essay's claim source (`@some-ui/video-render`'s `claims.ts`, whose commit
 * is its essay stamp's) and a code reference (`CodeRef`, a Rust Rounds
 * week's ticket, whose commit is its own). Both share what is here: the path
 * rule, a file's lines as an editor counts them, and the reader a caller
 * hands in. A code reference's readers (the phone's code card, a chat
 * copy's GitHub link (RR35), the home box opening the file (RR37), an
 * academy tour (RR38)) share its name and link too.
 *
 * Dependency-free, schemas left to each format, so the phone's week reads
 * it without reaching a rendering workspace (#2074).
 */

/**
 * A full commit's id: 40 hex digits, never a branch, which moves. One rule
 * for every record that pins one: a code reference, a snip's bundle
 * (`snips-bundle-<commit>`), a walk's run, a cut's screen.
 */
export const FULL_COMMIT = /^[0-9a-f]{40}$/

/** Whether `path` names a place inside a repository: relative, with no `..` and no empty part. */
export const isRepoPath = (path: string): boolean =>
  path !== "" &&
  path.split("/").every((part) => part !== "" && part !== "." && part !== "..")

/**
 * A file's text as its lines, as git and an editor count them: a file that
 * ends in a newline has no line after it.
 */
export function fileLines(text: string): Array<string> {
  const lines = text.split(/\r?\n/)
  if (lines.at(-1) === "") lines.pop()
  return lines
}

/**
 * A file in `repo` at `commit`, as a reader finds it: its text, no such file
 * there, no copy of the repository given, or a copy that doesn't hold that
 * commit (a shallow clone), which is the reader's to fix, not the record's.
 */
export type SourceFile =
  | { readonly kind: "file"; readonly text: string }
  | { readonly kind: "absent" }
  | { readonly kind: "no-clone" }
  | { readonly kind: "no-commit" }

/** Reads a file at a commit; `repo` is `owner/repo`. */
export type ReadFile = (
  repo: string,
  commit: string,
  path: string
) => SourceFile

/** The owner's repositories a code reference may name, each as GitHub names it. */
export const CODE_REPOS = {
  "some-ui": "paulgsc/some-ui",
  server: "paulgsc/server",
} as const

/** The code repositories, in a fixed order: each schema's enum is read from here. */
export const CODE_REPO_NAMES = [
  "some-ui",
  "server",
] as const satisfies ReadonlyArray<keyof typeof CODE_REPOS>

export type CodeRepo = (typeof CODE_REPO_NAMES)[number]

/**
 * The most lines one code reference holds: what reads on a phone's card in
 * a few screens, and what a week can carry several of under its ceiling.
 * Policy (C771), moved with the story.
 */
export const CODE_REF_LINES_MOST = 40

/** Where real code is: a repository, a full commit, a path in it, and first and last line, from 1. */
export type CodeRef = {
  readonly repo: CodeRepo
  readonly commit: string
  readonly path: string
  readonly lines: readonly [number, number]
}

/** How many lines `ref` names. */
export const lineCountOf = (ref: Pick<CodeRef, "lines">): number =>
  ref.lines[1] - ref.lines[0] + 1

/** `ref` as a reader names it: `server apps/…/clock.rs:12-30`. */
export function codeRefName(ref: Omit<CodeRef, "commit">): string {
  const [first, last] = ref.lines
  return `${ref.repo} ${ref.path}:${first === last ? first : `${first}-${last}`}`
}

/** `repo` on GitHub, as it was at `commit`. */
export const codeRepoLink = (ref: Pick<CodeRef, "repo" | "commit">): string =>
  `https://github.com/${CODE_REPOS[ref.repo]}/tree/${ref.commit}`

/** `ref` on GitHub, at its own commit, its lines marked. */
export function codeRefLink(ref: CodeRef): string {
  const [first, last] = ref.lines
  const lines = first === last ? `L${first}` : `L${first}-L${last}`
  return `https://github.com/${CODE_REPOS[ref.repo]}/blob/${ref.commit}/${ref.path}#${lines}`
}

/** The lines `ref` names, read through a reader, or why they can't be. */
export type Excerpt =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly why: string }

/**
 * The lines `ref` names, as one text joined by newlines, read at its commit:
 * refused when there is no clone of its repository, the clone lacks its
 * commit, the file isn't there, the lines run past its end, or they are all
 * blank (which would say nothing).
 */
export function excerptAt(ref: CodeRef, read: ReadFile): Excerpt {
  const file = read(CODE_REPOS[ref.repo], ref.commit, ref.path)
  if (file.kind === "no-clone")
    return {
      ok: false,
      why: `no clone of ${ref.repo} was given, so it can't be read`,
    }
  if (file.kind === "no-commit")
    return {
      ok: false,
      why: `the clone of ${ref.repo} given doesn't hold ${ref.commit}`,
    }
  if (file.kind === "absent")
    return { ok: false, why: `there is no such file at ${ref.commit}` }
  const lines = fileLines(file.text)
  const [first, last] = ref.lines
  if (last > lines.length)
    return {
      ok: false,
      why: `it has ${lines.length} lines at ${ref.commit}, and the reference reads up to line ${last}`,
    }
  const text = lines.slice(first - 1, last).join("\n")
  if (text.trim() === "")
    return { ok: false, why: "the lines it names are blank" }
  return { ok: true, text }
}
