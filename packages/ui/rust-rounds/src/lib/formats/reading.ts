/**
 * A reading a ticket points at (RR39, paulgsc/some-ui#4153): a few minutes
 * of a primary source, never a whole book. One shape for every place a
 * ticket can use one (`ReadingPlace`), so a new kind of step is one more
 * member of that union and never a field of its own. A week's list is every
 * ticket's `readings`, in order: what a podcast or a video about the week
 * names is read from there.
 *
 * It opens its `chapter`, the passage with a plain explanation, which the
 * routine puts on the owner's Drive (`lib/monday/reader`); with none it opens
 * the source itself.
 */
import { TextSchema } from "@rust-rounds/lib/formats"
import { z } from "zod"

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
])
type ReadingSource = z.infer<typeof SourceSchema>

/** What a chapter says of its source: its name, where it is, and the attribution its licence asks for. */
type SourceFacts = {
  readonly name: string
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
    root: "https://doc.rust-lang.org/reference/",
    ...RUST_PROJECT,
  },
  rustonomicon: {
    name: "The Rustonomicon",
    root: "https://doc.rust-lang.org/nomicon/",
    ...RUST_PROJECT,
  },
  "async-book": {
    name: "Asynchronous Programming in Rust",
    root: "https://rust-lang.github.io/async-book/",
    by: "Aaron Turon and the Rust Project contributors",
    licence: "MIT",
    terms: "https://github.com/rust-lang/async-book/blob/HEAD/LICENSE",
  },
  std: {
    name: "The Rust standard library's documentation",
    root: "https://doc.rust-lang.org/std/",
    ...RUST_PROJECT,
  },
  "error-codes": {
    name: "The Rust error codes index",
    root: "https://doc.rust-lang.org/error_codes/",
    ...RUST_PROJECT,
  },
  "rust-book": {
    name: "The Rust Programming Language",
    root: "https://doc.rust-lang.org/book/",
    ...RUST_PROJECT,
  },
  "cargo-book": {
    name: "The Cargo Book",
    root: "https://doc.rust-lang.org/cargo/",
    ...RUST_PROJECT,
  },
  "performance-book": {
    name: "The Rust Performance Book",
    root: "https://nnethercote.github.io/perf-book/",
    by: "Nicholas Nethercote",
    licence: "MIT or Apache-2.0",
    terms: "https://github.com/nnethercote/perf-book",
  },
  "ownership-paper": {
    name: "A Grounded Conceptual Model for Ownership Types in Rust",
    root: "https://arxiv.org/abs/2309.04134",
    by: "Will Crichton, Gavin Gray and Shriram Krishnamurthi",
    licence: "CC BY 4.0",
    terms: "https://creativecommons.org/licenses/by/4.0/",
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

/** A chapter's own page on Drive. */
const CHAPTER_LINK = /^https:\/\/drive\.google\.com\/file\/d\/[\w-]+\/view$/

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
  /** Its chapter on the owner's Drive; left out when the routine couldn't put it there. */
  chapter: z
    .string()
    .regex(CHAPTER_LINK, "a chapter is a file's own page on Drive")
    .optional(),
})

const inItsSource = ({
  source,
  url,
}: {
  source: ReadingSource
  url: string
}): boolean => url.startsWith(READING_SOURCES[source].root)
const ELSEWHERE = {
  path: ["url"],
  message: "it isn't a page of the source it names",
}

export const ReadingSchema = ReadingFields.refine(inItsSource, ELSEWHERE)
export type Reading = z.infer<typeof ReadingSchema>

/**
 * A reading as the Monday routine's model writes it: the passage, copied from
 * the source, and what it says in plain words, which become its chapter.
 * Never its minutes or its chapter's link, which are code's.
 */
export const ReadingValuesSchema = ReadingFields.omit({
  minutes: true,
  chapter: true,
})
  .extend({ passage: TextSchema, plain: TextSchema })
  .refine(inItsSource, ELSEWHERE)
export type ReadingValues = z.infer<typeof ReadingValuesSchema>
