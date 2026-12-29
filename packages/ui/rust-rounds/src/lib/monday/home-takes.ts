/**
 * Whether the home that will take next week leaves a TypeScript program out
 * of rust-runner's queue (RR41, #4475). One from before that hands it to
 * rustc and keeps the refusal for good, so no week holds one until the home
 * running now has that half. Home's phones note in the mailbox
 * (`index-phones-…`, #4345) says the commit it runs, and the server's clone
 * what its code there reads. Anything that can't be told counts as not yet.
 */
import { TYPESCRIPT_FROM } from "@rust-rounds/lib/formats/week-id"
import type { ReadFile } from "@some-ui/core-utils"
import { CODE_REPOS } from "@some-ui/core-utils"
import { z } from "zod"

/** Home's phones notes in the mailbox's `index`. */
export const PHONES_INDEX = /^index-phones-\d{8}T\d{9}Z\.json$/

const PhonesSchema = z.object({
  routine: z.literal("phones"),
  home: z.string().regex(/^[0-9a-f]{40}$/),
})

/** The commit home says it runs, or null when its note doesn't say. */
export function homeCommit(note: unknown): string | null {
  const parsed = PhonesSchema.safeParse(note)
  return parsed.success ? parsed.data.home : null
}

/** Where home reads what a week's programs are written in. */
const READER = "crates/db/rust_round/src/week.rs"

/** Whether something may hold TypeScript, or why it can't. */
export type MayHold =
  | { readonly may: true }
  | { readonly may: false; readonly why: string }

/** Whether the home at `commit` takes a TypeScript program, by its own code. */
export function homeTakes(commit: string | null, read: ReadFile): MayHold {
  if (commit === null)
    return { may: false, why: "the mailbox doesn't say what home runs" }
  const code = read(CODE_REPOS.server, commit, READER)
  if (code.kind !== "file")
    return {
      may: false,
      why: `home runs ${commit}, whose ${READER} can't be read here`,
    }
  return code.text.includes('"typescript" =>')
    ? { may: true }
    : {
        may: false,
        why: `home runs ${commit}, which would give TypeScript to rustc`,
      }
}

/** Whether `week` holds TypeScript: from `TYPESCRIPT_FROM`, where `here` may. */
export const weekMayHold = (week: string, here: MayHold): MayHold =>
  week >= TYPESCRIPT_FROM
    ? here
    : { may: false, why: `TypeScript starts with ${TYPESCRIPT_FROM}` }

/**
 * `prepare`'s first line when `week` goes without: loud, since from its first
 * week a week of Rust alone is a fallback. None before that week.
 */
export const noTypeScript = (
  week: string | null,
  here: MayHold
): ReadonlyArray<string> =>
  week === null || week < TYPESCRIPT_FROM || here.may
    ? []
    : [`NO TYPESCRIPT IN ${week}: ${here.why}`]

/** What the server's release says home draws its essays with. */
const RELEASE = "deploy/home/release.json"
const ReleaseSchema = z.object({
  services: z.object({
    render: z.object({
      image: z.string().regex(/^pgathondu\/render:[0-9a-f]{40}(@|$)/),
    }),
  }),
})

/**
 * The some-ui commit home's render image is built from, by the server's
 * release at `head`: what home is to run, which it takes up within minutes.
 */
export function renderCommit(head: string, read: ReadFile): string | null {
  const file = read(CODE_REPOS.server, head, RELEASE)
  if (file.kind !== "file") return null
  let body: unknown
  try {
    body = JSON.parse(file.text)
  } catch {
    // Ignored: a release that isn't JSON says nothing, as one with no image does.
    return null
  }
  const parsed = ReleaseSchema.safeParse(body)
  return parsed.success
    ? (parsed.data.services.render.image.split(":")[1]?.slice(0, 40) ?? null)
    : null
}

/** Where a build that reads a TypeScript week says so. */
const FIRST_WEEK = "packages/ui/rust-rounds/src/lib/formats/week-id.ts"

/**
 * What to say when home's render image, built from some-ui's `commit`, can't
 * draw a TypeScript ticket's card (C3039). It holds no week back: home's
 * worker tries a refused essay again once its image changes, and the essay
 * is a week away.
 */
export function essayWaits(
  commit: string | null,
  read: ReadFile
): string | null {
  if (commit === null)
    return "the server's release doesn't say which render image home runs"
  const code = read(CODE_REPOS["some-ui"], commit, FIRST_WEEK)
  if (code.kind !== "file")
    return `the render image the server's release names is of some-ui ${commit}, which can't be read here`
  return code.text.includes("TYPESCRIPT_FROM")
    ? null
    : `the render image the server's release names is of some-ui ${commit}, from before TypeScript`
}
