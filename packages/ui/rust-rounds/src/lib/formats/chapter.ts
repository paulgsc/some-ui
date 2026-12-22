/**
 * A week's readings as they are published (`some-ui.rust-readings/1`; RR40,
 * paulgsc/some-ui#4156): one public file a week in `paulgsc/testing`, a
 * chapter for each reading its tickets point at (`./reading`), which the
 * phone downloads and keeps (`lib/readings`). A chapter is a passage copied
 * from a public source, with its attribution, and what it says in plain
 * words: nothing of the ticket but its id, and nothing of the owner, is in it.
 *
 * Read loosely, unlike a week: a field added later is passed over, so a
 * phone from before it still opens the chapter.
 */
import { TextSchema } from "@rust-rounds/lib/formats"
import { z } from "zod"

import { WEEK_ID } from "./week-id"

const READINGS_SCHEMA = "some-ui.rust-readings/1"

/** A chapter's id in its week: its ticket's and its place there, `rr-101-1`. */
export const ChapterIdSchema = z
  .string()
  .regex(/^[a-z\d]+(?:-[a-z\d]+)*$/, "a chapter's id is like rr-101-1")

/** How far in from the page's edge a block is: a list in a list, a note. */
const depth = z.int().min(0)

/**
 * One block of a passage. Its words are the source's, code between
 * backticks as the week's own words have it.
 */
const PassageBlockSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), text: TextSchema, depth }),
  /** A list's item, with the list's own mark for it: `•`, or its number. */
  z.object({
    kind: z.literal("item"),
    mark: TextSchema,
    text: z.string(),
    depth,
  }),
  z.object({ kind: z.literal("code"), code: TextSchema, depth }),
])
export type PassageBlock = z.infer<typeof PassageBlockSchema>

const ChapterSchema = z.object({
  id: ChapterIdSchema,
  what: TextSchema,
  passage: z.array(PassageBlockSchema).min(1),
  /** Where the passage is from, by whom, and under which terms. */
  credit: TextSchema,
  /** The passage in its source, by its anchor. */
  url: z.url({ protocol: /^https$/ }),
  /** What it says in plain words, a paragraph each. */
  plain: z.array(TextSchema).min(1),
})
export type Chapter = z.infer<typeof ChapterSchema>

export const ReadingsFileSchema = z.object({
  schema: z.literal(READINGS_SCHEMA),
  week: z.string().regex(WEEK_ID),
  chapters: z.array(ChapterSchema).min(1),
})
export type ReadingsFile = z.infer<typeof ReadingsFileSchema>

/** `week`'s file of `chapters`. */
export const readingsFile = (
  week: string,
  chapters: ReadonlyArray<Chapter>
): ReadingsFile => ({
  schema: READINGS_SCHEMA,
  week,
  chapters: [...chapters],
})

/** `made`'s chapters put with the week's `published` ones, each in place of one with its id. */
export const withChapters = (
  published: ReadingsFile | null,
  made: ReadingsFile
): ReadingsFile => ({
  ...made,
  chapters: [
    ...(published?.chapters ?? []).filter(
      ({ id }) => !made.chapters.some((each) => each.id === id)
    ),
    ...made.chapters,
  ],
})

/** Where `week`'s readings are in `paulgsc/testing`. */
export const readingsPath = (week: string): string =>
  `rust-readings/${week}.json`
