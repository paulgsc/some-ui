/**
 * Commands for the owner's box (RR37, paulgsc/some-ui#4059, C2611): what
 * a step of a week offers to paste on the home box's shell, each whole,
 * written from what the step already holds. Nothing is installed on the
 * box: git, Vim and rustc do the work as they are.
 *
 * One family, `BoxTarget`, a case per thing a step can hand the box, and
 * each case's commands a member of `BoxCommandFor`, so a new case (RR38's
 * what-if, RR36's checklist) is one more member every `switch` must meet,
 * never a module of its own:
 *
 * - **code:** real code a ticket reads (a `CodeRef`): open it in Vim at its
 *   first line, or go to it, in a checkout of that commit (`pinned`).
 * - **starter:** an academy exercise's `main.rs`: open it in Vim, or run it
 *   with rustc as home does, in a desk folder of its own.
 * - **whatIf** (RR38): code that never lands. Make the local branch
 *   `academy/<week>/<name>` at its base with its patch applied, in a checkout of
 *   its own, and go there, or run its command there. Never pushed: the
 *   branch lives in rr's clone on the box alone. Its command is the
 *   routine's, run before the week was put, and shown whole in the bubble
 *   before it is copied.
 *
 * Where things go on the box: everything under `${XDG_CACHE_HOME:-~/.cache}/rr`
 * (the owner's 2026-12-20 answer, as the coordinator read it: `rr` keeps its
 * own clones). A repository is cloned once, blobs fetched as read; each
 * commit gets a checkout of its own, made once and reused after, which a
 * moving `main` never changes. A desk folder's `main.rs` is written only
 * when there is none, so a command pasted again never overwrites what the
 * owner did there.
 *
 * The shell's variables are named `rr_*`, so a paste doesn't clobber the
 * owner's own. Every value from the week is quoted (`shellQuoted`) or held
 * to a pattern its schema checks (a repository's name, a full commit, a
 * week's id, a ticket's key).
 */
import type { CodeRef } from "@some-ui/core-utils"
import { assertNever, CODE_REPOS } from "@some-ui/core-utils"

/** What a step hands the box. */
export type BoxTarget =
  | { readonly kind: "code"; readonly ref: CodeRef }
  | {
      readonly kind: "starter"
      /** The week, as its id: `2026-w53`. */
      readonly week: string
      /** The ticket, as its key: `QM-311`. */
      readonly ticket: string
      /** The exercise, from 1. */
      readonly n: number
      /** The whole `main.rs`. */
      readonly starter: string
    }
  | {
      readonly kind: "whatIf"
      /** The week, as its id, so a later week's what-if of the same name is its own. */
      readonly week: string
      readonly repo: CodeRef["repo"]
      /** The full commit its patch applies at. */
      readonly base: string
      /** Its name, which names its branch: lower case words joined by hyphens. */
      readonly name: string
      readonly patch: string
      /** The command that shows its answer, from the checkout's root. */
      readonly run: string
    }

/** What one command is for; its words are the week's (`WEEK_WORDS.flow.commands`). */
export type BoxCommandFor =
  | "openCode"
  | "goToCode"
  | "openStarter"
  | "runStarter"
  | "switchWhatIf"
  | "runWhatIf"

/** One command, whole, to paste on the box. */
export type BoxCommand = {
  readonly for: BoxCommandFor
  readonly command: string
}

/** Where `rr` keeps its things on the box, as the shell expands it. */
const CACHE = "${XDG_CACHE_HOME:-$HOME/.cache}/rr"

/** `text` as one word to a POSIX shell, nothing in it expanded. */
export const shellQuoted = (text: string): string =>
  `'${text.replaceAll("'", `'\\''`)}'`

/**
 * Sets `rr_w` to a checkout of `commit` in `repo`, making it the first
 * time: the repository cloned once into `rr/<repo>` (no blobs until read),
 * the commit fetched by its id, and a worktree `rr/<repo>@<as>` added,
 * detached or on a new `branch`, then `then` run in it (a what-if's patch).
 * Its status is the checkout's: nonzero when it couldn't be made. A
 * checkout deleted by hand is pruned from the clone's list before the add,
 * so it is made again rather than refused as already registered. The clone
 * is trusted only by its own `.git`, so a folder of that name that isn't
 * one (or a `$HOME` that is a repository) is never acted on.
 */
function checkout(
  repo: CodeRef["repo"],
  commit: string,
  as: string,
  { branch, then }: { branch?: string; then?: string } = {}
): string {
  const url = `https://github.com/${CODE_REPOS[repo]}`
  const add = branch === undefined ? "--detach" : `-b ${shellQuoted(branch)}`
  return [
    `rr_c="${CACHE}/${repo}"; rr_w="$rr_c@${as}"; `,
    `[ -d "$rr_w" ] || { { [ -d "$rr_c/.git" ] || git clone -q --filter=blob:none --no-checkout ${url} "$rr_c"; } && `,
    `git -C "$rr_c" fetch -q origin ${commit} && git -C "$rr_c" worktree prune && git -C "$rr_c" worktree add -q ${add} "$rr_w" ${commit}`,
    then === undefined ? "; }" : ` && ${then}\n}`,
  ].join("")
}

/** A checkout of `ref`'s commit, detached: `rr/<repo>@<first 12 of the commit>`. */
const pinned = (ref: Pick<CodeRef, "repo" | "commit">): string =>
  checkout(ref.repo, ref.commit, ref.commit.slice(0, 12))

/** A heredoc's end word, from `base`, that no line of `text` is. */
function endWord(text: string, base: string): string {
  const lines = new Set(text.split("\n"))
  let word = base
  while (lines.has(word)) word += "_"
  return word
}

/**
 * Sets `rr_d` to the exercise's desk folder, goes there, and writes its
 * `main.rs` only when there is none, then `then`.
 */
function atDesk(
  target: Extract<BoxTarget, { kind: "starter" }>,
  then: string
): string {
  const folder = `${target.week}-${target.ticket}-${target.n}`
  const text = target.starter.replace(/\n+$/, "")
  const end = endWord(text, "RR_MAIN")
  return [
    `rr_d="${CACHE}/desk/${folder}"; mkdir -p "$rr_d" && cd "$rr_d" && { [ -e main.rs ] || cat > main.rs <<'${end}'`,
    text,
    end,
    `} && ${then}`,
  ].join("\n")
}

/** The commands `target` offers, in the order the bubble lists them. */
export function boxCommands(target: BoxTarget): ReadonlyArray<BoxCommand> {
  switch (target.kind) {
    case "code": {
      const file = `"$rr_w"/${shellQuoted(target.ref.path)}`
      return [
        {
          for: "openCode",
          command: `${pinned(target.ref)} && vim +${target.ref.lines[0]} ${file}`,
        },
        { for: "goToCode", command: `${pinned(target.ref)} && cd "$rr_w"` },
      ]
    }
    case "starter": {
      return [
        { for: "openStarter", command: atDesk(target, "vim main.rs") },
        {
          for: "runStarter",
          // As home records it (ROUTINE.md, "Before you start").
          command: atDesk(
            target,
            "rustc --edition 2024 -C opt-level=0 main.rs && ./main"
          ),
        },
      ]
    }
    case "whatIf": {
      // One final newline off: the heredoc puts it back, and a blank last
      // context line stays as written.
      const patch = target.patch.replace(/\n$/, "")
      const end = endWord(patch, "RR_PATCH")
      const branch = `academy/${target.week}/${target.name}`
      // A patch that won't apply takes its checkout and branch back, so no
      // later paste finds the base unpatched and runs there.
      const undo = `{ git -C "$rr_c" worktree remove --force "$rr_w"; git -C "$rr_c" branch -q -D ${shellQuoted(branch)}; false; }`
      const made = checkout(
        target.repo,
        target.base,
        `academy-${target.week}-${target.name}`,
        {
          branch,
          // Braced, so the undo answers the apply alone: a fetch or an add
          // refused (a branch of that name already there, with the
          // owner's commits on it) never takes their branch away.
          then: [
            `{ git -C "$rr_w" apply <<'${end}' || ${undo}`,
            patch,
            end,
            "}",
          ].join("\n"),
        }
      )
      return [
        { for: "switchWhatIf", command: `${made} && cd "$rr_w"` },
        {
          for: "runWhatIf",
          // The whole of it behind the checkout: a `run` of several
          // commands (`;`, newlines) never runs a line in the owner's own
          // folder when the checkout couldn't be made. On lines of its own,
          // so a `run` ending in a comment can't swallow the brace.
          command: `${made} && cd "$rr_w" && {\n${target.run}\n}`,
        },
      ]
    }
    default: {
      return assertNever(target)
    }
  }
}
