/**
 * The readings still to read (RR46, #4684), and the command that opens each on
 * the owner's machine: `reading`, paulgsc/dotfiles `docs/reading.md`. The page
 * shows the command and never the reading (`components/readings`).
 *
 * A kind holds how its command is made, so a new kind doesn't compile until it
 * says one, or what it waits for (`openingOf`).
 */
import { assertNever } from "@some-ui/core-utils"

import type { DeskSeen } from "@/lib/auth/desk/runtime"

/**
 * Where a page is brought from when the machine doesn't have it: a file of one
 * of the owner's public repositories, at a commit named in full.
 */
type Source = {
  readonly repo: "dotfiles" | "some-ui" | "server"
  readonly commit: string
  readonly path: string
}

export type Reading = {
  readonly title: string
  /** One line: what it covers. */
  readonly covers: string
} & (
  | {
      /** A page of its own, on the machine as `~/readings/<name>`. */
      readonly kind: "page"
      readonly name: string
      /** Null for one already there. */
      readonly from: Source | null
    }
  /** The newest week of Rust Rounds, which the machine brings from home. */
  | { readonly kind: "rust-week" }
)

/** In the order to read them. */
export const READINGS: ReadonlyArray<Reading> = [
  {
    kind: "page",
    name: "quickfire",
    from: null,
    title: "Quickfire's wait, derived from the code",
    covers:
      "Why Quickfire's cards took so long to reach your phone, and the fixes, each with links to the code.",
  },
  {
    kind: "page",
    name: "desk",
    from: {
      repo: "dotfiles",
      commit: "8645f1d8a5d8631eaf66cb75650fcaa3ca361f1e",
      path: "readings/desk.typ",
    },
    title: "Your desk and home: what would run",
    covers:
      "What the desk program reads, writes and sends, what someone holding its key could do, how to undo it, and what is left for you to decide.",
  },
  {
    kind: "rust-week",
    title: "This week's Rust Rounds",
    covers: "The newest week's tickets, with the exercises to work.",
  },
]

export const READINGS_WORDS = {
  title: "Readings",
  intro:
    "What there is to read at your computer. Copy a line, and paste it in the shell there, inside tmux. A reading stays listed here after you read it, for now.",
  copy: (title: string): string => `the command for “${title}”`,
  copied: "Copied. Paste it in your shell.",
  asking: "Asking home whether your desk is paired.",
  unread:
    "Home didn't say whether your desk is paired, so this can't say how it opens.",
  noDesk: "This one waits until your desk is paired with home.",
} as const

/** What a card offers: a command to paste, or what it waits for. */
export type Opening =
  | { readonly kind: "command"; readonly command: string }
  | { readonly kind: "waits"; readonly says: string }

/** How `reading` opens now, by what home says of the owner's desk. */
export function openingOf(reading: Reading, desk: DeskSeen): Opening {
  switch (reading.kind) {
    case "page": {
      const { name, from } = reading
      return {
        kind: "command",
        command: from === null ? `reading ${name}` : broughtFirst(name, from),
      }
    }
    case "rust-week": {
      return weekOpening(desk)
    }
    default: {
      return assertNever(reading)
    }
  }
}

/**
 * One line that brings a page where it isn't there yet, then opens it (its
 * shape is dotfiles' own, RR46). The commit is fetched by the repository's
 * public address into the server's checkout, one `reading` keeps, where a
 * page's links find the code they open: that moves no branch and changes no
 * file of it. A page that is there is never written over, and opens whether or
 * not the commit could be fetched.
 */
function broughtFirst(name: string, { repo, commit, path }: Source): string {
  return (
    `(R=${commit}; S=~/dev/server; D=~/readings/${name}; ` +
    `git -C $S cat-file -e $R 2>/dev/null || ` +
    `git -C $S -c gc.auto=0 -c maintenance.auto=false fetch -q --no-tags --no-write-fetch-head https://github.com/paulgsc/${repo}.git $R; ` +
    `if [ -e $D/reading.typ ] || { mkdir -p $D && ` +
    `git -C $S show "$R":${path} >|$D/.new && mv $D/.new $D/reading.typ; }; ` +
    `then reading ${name}; else echo "Nothing was opened: the page couldn't be brought here."; fi)`
  )
}

/** The machine brings a week from home, which only a paired desk can ask. */
function weekOpening(desk: DeskSeen): Opening {
  switch (desk.kind) {
    case "paired": {
      return { kind: "command", command: "reading week" }
    }
    case "unpaired":
    case "none-here": {
      return { kind: "waits", says: READINGS_WORDS.noDesk }
    }
    case "reading": {
      return { kind: "waits", says: READINGS_WORDS.asking }
    }
    case "unread": {
      return { kind: "waits", says: READINGS_WORDS.unread }
    }
    default: {
      return assertNever(desk)
    }
  }
}
