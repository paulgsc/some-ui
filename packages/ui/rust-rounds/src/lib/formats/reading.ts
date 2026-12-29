/**
 * A reading a ticket points at (RR39, paulgsc/some-ui#4153): a few minutes
 * of a primary source, never a whole book. One shape for every place a
 * ticket can use one (`ReadingPlace`), so a new kind of step is one more
 * member of that union and never a field of its own. A week's list is every
 * ticket's `readings`, in order: what a podcast or a video about the week
 * names is read from there.
 */
import { TextSchema } from "@rust-rounds/lib/formats"
import type { Language } from "@some-ui/program-proof"
import { z } from "zod"

import { ChapterIdSchema } from "./chapter"

const RUST_PROJECT = {
  by: "the Rust Project contributors",
  licence: "MIT or Apache-2.0",
  terms: "https://www.rust-lang.org/policies/licenses",
} as const

const SourceSchema = z.enum([
  "rust-reference",
  "rustonomicon",
  "async-book",
  "std",
  "error-codes",
  "rust-book",
  "cargo-book",
  "performance-book",
  "ownership-paper",
  "typescript-handbook",
  "node-learn",
])
type ReadingSource = z.infer<typeof SourceSchema>

type SourceFacts = {
  readonly name: string
  /** What its code is written in. */
  readonly language: Language
  readonly root: string
  readonly by: string
  readonly licence: string
  readonly terms: string
}

/**
 * Every source a reading may come from: where its pages are, and the
 * attribution its licence asks for. Only sources whose licence lets a passage
 * be quoted whole with attribution are here.
 */
export const READING_SOURCES: Record<ReadingSource, SourceFacts> = {
  "rust-reference": {
    name: "The Rust Reference",
    language: "rust",
    root: "https://doc.rust-lang.org/reference/",
    ...RUST_PROJECT,
  },
  rustonomicon: {
    name: "The Rustonomicon",
    language: "rust",
    root: "https://doc.rust-lang.org/nomicon/",
    ...RUST_PROJECT,
  },
  "async-book": {
    name: "Asynchronous Programming in Rust",
    language: "rust",
    root: "https://rust-lang.github.io/async-book/",
    by: "Aaron Turon and the Rust Project contributors",
    licence: "MIT",
    terms: "https://github.com/rust-lang/async-book/blob/HEAD/LICENSE",
  },
  std: {
    name: "The Rust standard library's documentation",
    language: "rust",
    root: "https://doc.rust-lang.org/std/",
    ...RUST_PROJECT,
  },
  "error-codes": {
    name: "The Rust error codes index",
    language: "rust",
    root: "https://doc.rust-lang.org/error_codes/",
    ...RUST_PROJECT,
  },
  "rust-book": {
    name: "The Rust Programming Language",
    language: "rust",
    root: "https://doc.rust-lang.org/book/",
    ...RUST_PROJECT,
  },
  "cargo-book": {
    name: "The Cargo Book",
    language: "rust",
    root: "https://doc.rust-lang.org/cargo/",
    ...RUST_PROJECT,
  },
  "performance-book": {
    name: "The Rust Performance Book",
    language: "rust",
    root: "https://nnethercote.github.io/perf-book/",
    by: "Nicholas Nethercote",
    licence: "MIT or Apache-2.0",
    terms: "https://github.com/nnethercote/perf-book",
  },
  "ownership-paper": {
    name: "A Grounded Conceptual Model for Ownership Types in Rust",
    language: "rust",
    root: "https://arxiv.org/abs/2309.04134",
    by: "Will Crichton, Gavin Gray and Shriram Krishnamurthi",
    licence: "CC BY 4.0",
    terms: "https://creativecommons.org/licenses/by/4.0/",
  },
  "typescript-handbook": {
    name: "The TypeScript Handbook",
    language: "typescript",
    root: "https://www.typescriptlang.org/docs/handbook/",
    by: "Microsoft and the TypeScript contributors",
    licence: "CC BY 4.0",
    terms: "https://github.com/microsoft/TypeScript-Website/blob/v2/LICENSE",
  },
  "node-learn": {
    name: "Learn Node.js",
    language: "typescript",
    root: "https://nodejs.org/learn/",
    by: "the Node.js contributors",
    licence: "MIT",
    terms: "https://github.com/nodejs/learn/blob/main/LICENSE",
  },
}

/** The most readings one ticket points at: a few, each read in one sitting. */
export const READINGS_MOST = 4

/** The longest a reading takes, in minutes (policy, C771). */
export const READING_MINUTES_MOST = 5

/** Where in its ticket a reading helps: the whole ticket, a fork, or an academy step, each from 1. */
const ReadingPlaceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("ticket") }),
  z.strictObject({ kind: z.literal("fork"), fork: z.int().min(1) }),
  z.strictObject({ kind: z.literal("academy"), item: z.int().min(1) }),
])
export type ReadingPlace = z.infer<typeof ReadingPlaceSchema>

const ReadingFields = z.strictObject({
  for: ReadingPlaceSchema,
  source: SourceSchema,
  /** What to read: the chapter's title. */
  what: TextSchema,
  /** Which part of the source, exactly: "Capture modes, the list of four". */
  part: TextSchema,
  /** Why it matters for this question; never which option it favours. */
  why: TextSchema,
  /** About how long it takes, counted by code from the chapter's words. */
  minutes: z.int().min(1).max(READING_MINUTES_MOST),
  /** The part in the source itself, by its anchor. */
  url: z.url({ protocol: /^https$/ }),
  /** Its chapter in the week's published readings (`./chapter`). */
  chapter: ChapterIdSchema,
})

const inItsSource = ({
  source,
  url,
}: {
  source: ReadingSource
  url: string
}): boolean => {
  // As it is fetched, so no `..` leads out of the source.
  const { href } = new URL(url)
  const { root } = READING_SOURCES[source]
  return (
    href.startsWith(root) &&
    (root.endsWith("/") || /^(?:$|[#?])/.test(href.slice(root.length)))
  )
}
const ELSEWHERE = {
  path: ["url"],
  message: "it isn't a page of the source it names",
}

export const ReadingSchema = ReadingFields.refine(inItsSource, ELSEWHERE)
export type Reading = z.infer<typeof ReadingSchema>

/**
 * A reading as the Monday routine's model writes it: where the passage starts
 * and ends on the source's page, by its words there, and what it says in
 * plain words, which become its chapter. Never the passage itself, its
 * minutes or its chapter's id, which are code's.
 */
export const ReadingValuesSchema = ReadingFields.omit({
  minutes: true,
  chapter: true,
})
  .extend({
    passage: z.strictObject({ from: TextSchema, to: TextSchema }),
    /** A paragraph each. */
    plain: z.array(TextSchema).min(1),
  })
  .refine(inItsSource, ELSEWHERE)
export type ReadingValues = z.infer<typeof ReadingValuesSchema>
