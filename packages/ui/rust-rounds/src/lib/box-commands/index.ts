/**
 * Commands for the owner's box (RR37, paulgsc/some-ui#4059, C2611): what
 * a step of a week offers to paste on the home box's shell, each whole,
 * written from what the step already holds. Nothing is installed on the
 * box: git, Vim, rustc, npx and node do the work as they are.
 *
 * One family, `BoxTarget`, a case per thing a step can hand the box, and
 * each case's commands a member of `BoxCommandFor`, so a new case is one
 * more member every `switch` must meet, never a module of its own (RR36's
 * checklist items wait on a writer and a reader, C2762):
 *
 * - **code:** real code a ticket reads (a `CodeRef`): open it in Vim at its
 *   first line, or go to it, in a checkout of that commit (`pinned`).
 * - **starter:** an academy exercise's `main.rs` or `main.ts`: open it in
 *   Vim, or run it as it was proved (rustc as home does; the routine's
 *   major version of tsc and its rules, then node), in a desk folder of its own.
 * - **whatIf** (RR38): code that never lands. Make the local branch
 *   `academy/<week>/<name>` at its base with its patch applied, in a checkout of
 *   its own, and go there, or run its command there. Never pushed: the
 *   branch lives in rr's clone on the box alone. Its command is the
 *   routine's, run before the week was put, and shown whole in the bubble
 *   before it is copied.
 * - **checkouts** (#4117, C2762): the checkouts `code` made for other weeks,
 *   cleared. One that isn't as it was made stays, and so do desk folders and
 *   what-if branches, which are the owner's work.
 *
 * Where things go on the box: code under `${XDG_CACHE_HOME:-~/.cache}/rr`
 * (the owner's 2026-12-20 answer, as the coordinator read it: `rr` keeps its
 * own clones), and desk folders, which the week's page opens too, under
 * `${XDG_DATA_HOME:-~/.local/share}/rr/desk` (C3132). A repository is cloned
 * once, blobs fetched as read; each commit gets a checkout of its own, made
 * once and reused after, which a moving `main` never changes. A desk folder's
 * program is written only when there is none, so a command pasted again never
 * overwrites what the owner did there.
 *
 * The shell's variables are named `rr_*`, so a paste doesn't clobber the
 * owner's own. Every value from the week is quoted (`shellQuoted`) or held
 * to a pattern its schema checks (a repository's name, a full commit, a
 * week's id, a ticket's key).
 */
import type { Week } from "@rust-rounds/lib/formats/week"
import type { CodeRef } from "@some-ui/core-utils"
import { assertNever, CODE_REPOS } from "@some-ui/core-utils"
import type { Language } from "@some-ui/program-proof"
import { LANGUAGE_FACTS, TSC_FLAGS, TSC_MAJOR } from "@some-ui/program-proof"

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
      readonly language: Language
      /** The whole program. */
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
  | {
      readonly kind: "checkouts"
      /** The code whose checkouts stay: what the week reads (`codeRead`). */
      readonly keep: ReadonlyArray<Pinned>
    }

/** A repository at a commit: what a checkout is of. */
type Pinned = Pick<CodeRef, "repo" | "commit">

/** What one command is for; its words are the week's (`WEEK_WORDS.flow.commands`). */
export type BoxCommandFor =
  | "openCode"
  | "goToCode"
  | "openStarter"
  | "runStarter"
  | "openTypeScriptStarter"
  | "runTypeScriptStarter"
  | "switchWhatIf"
  | "runWhatIf"
  | "clearCheckouts"

/** One command, whole, to paste on the box. */
export type BoxCommand = {
  readonly for: BoxCommandFor
  readonly command: string
}

/** Where `rr` keeps its things on the box, as the shell expands it. */
const CACHE = "${XDG_CACHE_HOME:-$HOME/.cache}/rr"

/** Where an exercise's desk folder is kept: the owner's work, so never a cache. */
const DESK = "${XDG_DATA_HOME:-$HOME/.local/share}/rr/desk"

/**
 * Sets `rr_d` to the desk folder `folder`, bringing over one that an older
 * command left in the cache (`rr_o`): renamed, which an open editor follows,
 * or across disks copied, put in place in one step and only then removed
 * there, so the work is always whole in one of the two. Its
 * status is the move's, so nothing opens a fresh program when that fails. It is never put in or over a folder already there: it goes beside, as
 * `-from-cache`, and stays where it is when that is taken too. One that is a
 * link, or holds a Vim's swap file (its unsaved text is found by its place),
 * isn't moved: it is used there, unless the new one exists. The week's page
 * keeps the same rules (paulgsc/dotfiles, `desk_folder`).
 */
const deskFolder = (folder: string): string =>
  [
    `rr_d="${DESK}/${folder}"; rr_o="${CACHE}/desk/${folder}"; `,
    `if [ -d "$rr_o" ] && [ ! "$rr_o" -ef "$rr_d" ]; then `,
    `if [ -L "$rr_o" ] || [ -n "$(find "$rr_o" -maxdepth 1 -name ".*.sw?")" ]; `,
    `then [ -d "$rr_d" ] || rr_d="$rr_o"; `,
    `else rr_t="$rr_d"; { [ ! -e "$rr_t" ] && [ ! -L "$rr_t" ]; } || rr_t="$rr_d-from-cache"; `,
    `[ -e "$rr_t" ] || [ -L "$rr_t" ] || { mkdir -p "\${rr_t%/*}" && mv -T --no-copy "$rr_o" "$rr_t" 2>/dev/null; } || { rr_p="$(mktemp -d "\${rr_t%/*}/.moving.XXXXXX")" && { `,
    `cp -a "$rr_o" "$rr_p/desk" && mv -T "$rr_p/desk" "$rr_t" && rm -rf "$rr_o"; rr_s=$?; `,
    `rm -rf "$rr_p"; [ "$rr_s" = 0 ]; }; }; fi; fi && `,
  ].join("")

/** `text` as one word to a POSIX shell, nothing in it expanded. */
export const shellQuoted = (text: string): string =>
  `'${text.replaceAll("'", `'\\''`)}'`

/**
 * Sets `rr_c` and `rr_w` (`rr/<repo>` and `rr/<repo>@<as>`), and, unless
 * `rr_w` is already there, opens a group that makes it: the repository
 * cloned once into `rr/<repo>` (no blobs until read), `commit` fetched by
 * its id, and the clone's list of checkouts pruned, so a checkout deleted
 * by hand is made again rather than refused as already registered. The
 * caller adds the checkout and closes the group. The clone is trusted only
 * by its own `.git`, so a folder of that name that isn't one (or a `$HOME`
 * that is a repository) is never acted on.
 */
function toCheckout(repo: CodeRef["repo"], commit: string, as: string): string {
  const url = `https://github.com/${CODE_REPOS[repo]}`
  return [
    `rr_c="${CACHE}/${repo}"; rr_w="$rr_c@${as}"; `,
    `[ -d "$rr_w" ] || { { [ -d "$rr_c/.git" ] || git clone -q --filter=blob:none --no-checkout ${url} "$rr_c"; } && `,
    `git -C "$rr_c" fetch -q origin ${commit} && git -C "$rr_c" worktree prune && `,
  ].join("")
}

/** What a checkout of `commit` is named by, after its repository. */
const shortOf = (commit: string): string => commit.slice(0, 12)

/**
 * Sets `rr_w` to a checkout of `ref`'s commit, detached,
 * `rr/<repo>@<first 12 of the commit>`, made the first time. Its status is
 * the checkout's: nonzero when it couldn't be made.
 */
function pinned(ref: Pinned): string {
  return `${toCheckout(ref.repo, ref.commit, shortOf(ref.commit))}git -C "$rr_c" worktree add -q --detach "$rr_w" ${ref.commit}; }`
}

/**
 * Every commit a week's tickets and tours read code at: the checkouts its
 * steps make, and so the ones to keep.
 */
export const codeRead = (week: Week): ReadonlyArray<Pinned> =>
  week.tickets.flatMap((ticket) => [
    ...(ticket.code ?? []),
    ...ticket.academy.flatMap((item) =>
      item.kind === "tour" ? item.stops.map((stop) => stop.code) : []
    ),
  ])

/**
 * Removes each `rr/<repo>@<12 of a commit>` not in `keep` that is as it was
 * made, and says what it did with each. Any other file in it, an ignored one
 * included, or any other commit it ever stood at (its own reflog goes with
 * it, and may be all that names a commit of the owner's) keeps it. So does
 * the shell standing in it. `git worktree remove` is never forced.
 */
function cleared(keep: ReadonlyArray<Pinned>): string {
  const kept = new Set(
    keep.map(({ repo, commit }) => ` ! -name '${repo}@${shortOf(commit)}'`)
  )
  return [
    `[ ! -d "${CACHE}" ] || find "${CACHE}" -maxdepth 1 -type d -name '*@????????????'${[...kept].join("")} -exec sh -c '`,
    'for rr_w; do rr_g() { git -C "$rr_w" "$@"; }; ',
    'if rr_s="$(rr_g status --porcelain --ignored --untracked-files=all 2>/dev/null)" && [ -z "$rr_s" ] && ',
    '! { rr_g rev-parse HEAD; rr_g log -g --format=%H; } | grep -qv "^${rr_w##*@}" && ',
    'rr_p="$(pwd -P)/" && [ "${rr_p#"$(rr_g rev-parse --show-toplevel)/"}" = "$rr_p" ] && ',
    'git -C "${rr_w%@*}" worktree remove "$rr_w" 2>/dev/null; ',
    'then echo "cleared $rr_w"; ',
    'else echo "kept $rr_w: you are in it, or it is not as it was made"; fi; done\' sh {} +',
  ].join("")
}

/** A heredoc's end word, from `base`, that no line of `text` is. */
function endWord(text: string, base: string): string {
  const lines = new Set(text.split("\n"))
  let word = base
  while (lines.has(word)) word += "_"
  return word
}

/**
 * Sets `rr_d` to the exercise's desk folder, goes there, and writes its
 * program only when there is none, then `then`.
 */
function atDesk(
  target: Extract<BoxTarget, { kind: "starter" }>,
  then: string
): string {
  const folder = `${target.week}-${target.ticket}-${target.n}`
  const { file } = LANGUAGE_FACTS[target.language]
  const text = target.starter.replace(/\n+$/, "")
  const end = endWord(text, "RR_MAIN")
  return [
    `${deskFolder(folder)}mkdir -p "$rr_d" && cd "$rr_d" && { [ -e ${file} ] || cat > ${file} <<'${end}'`,
    text,
    end,
    `} && ${then}`,
  ].join("\n")
}

/** Refuses a node that can't run TypeScript by erasing its types, in words. */
const NODE_ERASES = `node -e 'if (!process.features.typescript) { console.error("This needs node 22.18 or later (on 23, 23.6 or later); this box has " + process.version); process.exit(1) }'`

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
      if (target.language === "typescript")
        return [
          {
            for: "openTypeScriptStarter",
            command: atDesk(target, "vim main.ts"),
          },
          {
            for: "runTypeScriptStarter",
            // As the routine proved it: a module, under the same rules. An
            // older node would call the file unknown, not itself too old.
            command: atDesk(
              target,
              `${NODE_ERASES} && { [ -e package.json ] || echo '{ "type": "module" }' > package.json; } && npx --yes -p typescript@${TSC_MAJOR} tsc main.ts ${TSC_FLAGS.join(" ")} && node main.ts`
            ),
          },
        ]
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
      const branch = shellQuoted(`academy/${target.week}/${target.name}`)
      // A branch of that name already there (its checkout deleted by hand)
      // is the owner's: it is checked out again, the patch applied only if
      // it isn't in yet, and it is never taken away. A new branch whose
      // patch won't apply is taken back with its checkout, so no later
      // paste finds the base unpatched and runs there. The undo answers
      // the apply alone, never a fetch or an add refused. An existing
      // branch's apply says nothing when the patch is already in.
      const undo = `{ git -C "$rr_c" worktree remove --force "$rr_w"; git -C "$rr_c" branch -q -D ${branch}; false; }`
      const made = [
        `${toCheckout(target.repo, target.base, `academy-${target.week}-${target.name}`)}{ `,
        `if git -C "$rr_c" rev-parse -q --verify refs/heads/${branch} >/dev/null; `,
        `then rr_new=; rr_e=4; git -C "$rr_c" worktree add -q "$rr_w" ${branch}; `,
        `else rr_new=1; rr_e=2; git -C "$rr_c" worktree add -q -b ${branch} "$rr_w" ${target.base}; fi && `,
        `{ git -C "$rr_w" apply <<'${end}' 2>&"$rr_e" || { [ -z "$rr_new" ] || ${undo}; }`,
        `\n${patch}\n${end}\n} 4>/dev/null; }\n}`,
      ].join("")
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
    case "checkouts": {
      return [{ for: "clearCheckouts", command: cleared(target.keep) }]
    }
    default: {
      return assertNever(target)
    }
  }
}
