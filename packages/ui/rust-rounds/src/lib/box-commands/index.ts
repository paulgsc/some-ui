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

/** What one command is for; its words are the week's (`WEEK_WORDS.flow.commands`). */
export type BoxCommandFor =
  | "openCode"
  | "goToCode"
  | "openStarter"
  | "runStarter"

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
 * Sets `rr_w` to a checkout of `ref`'s commit, making it the first time:
 * the repository cloned once into `rr/<repo>` (no blobs until read), the
 * commit fetched by its id, and a detached worktree `rr/<repo>@<commit>`
 * added. Its status is the checkout's: nonzero when it couldn't be made.
 * A checkout deleted by hand is pruned from the clone's list before the
 * add, so it is made again rather than refused as already registered.
 * The clone is trusted only by its own `.git`, so a folder of that name
 * that isn't one (or a `$HOME` that is a repository) is never acted on.
 */
function pinned(ref: Pick<CodeRef, "repo" | "commit">): string {
  const url = `https://github.com/${CODE_REPOS[ref.repo]}`
  const short = ref.commit.slice(0, 12)
  return [
    `rr_c="${CACHE}/${ref.repo}"; rr_w="$rr_c@${short}"; `,
    `[ -d "$rr_w" ] || { { [ -d "$rr_c/.git" ] || git clone -q --filter=blob:none --no-checkout ${url} "$rr_c"; } && `,
    `git -C "$rr_c" fetch -q origin ${ref.commit} && git -C "$rr_c" worktree prune && git -C "$rr_c" worktree add -q --detach "$rr_w" ${ref.commit}; }`,
  ].join("")
}

/** A heredoc's end word that no line of `text` is. */
function endWord(text: string): string {
  const lines = new Set(text.split("\n"))
  let word = "RR_MAIN"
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
  const end = endWord(text)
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
    default: {
      return assertNever(target)
    }
  }
}
