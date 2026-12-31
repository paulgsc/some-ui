/**
 * What the routine makes of something the owner said in Quickfire
 * (`some-ui.reading/1`, paulgsc/some-ui#4697): whether a reading was asked for
 * in it, and the reading. Home keeps the file, and its web page draws the
 * reading.
 *
 * A reading is typed blocks. Its programs carry what they did when the
 * routine ran them, and its quotes the page they are on, so what settles a
 * fact is in the reading beside it.
 *
 * A door of its own (`package.json`, `./reading`), importing nothing of the
 * package's: home's web page takes this and none of the week's formats.
 */
import { z } from "zod"

export const READING_SCHEMA = "some-ui.reading/1"

/** Half an emoji would lose the whole file to its readers, so the mailbox refuses it. */
const isWhole = (text: string): boolean => !/\p{Surrogate}/u.test(text)
const WHOLE = "it ends or starts in the middle of a character"

const text = z
  .string()
  .refine((held) => held.trim() !== "", "must not be empty")
  .refine(isWhole, WHOLE)

/** One line, as the mailbox holds it. */
export const ReadingLineSchema = text
  .max(200)
  .regex(/^[^\p{Cc}\u2028\u2029]*$/u, "it is one line")
  .refine((line) => line.trim() === line, "it has a space at an end")

/** The blocks that are words alone. */
export const WordBlockSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("heading"), text: ReadingLineSchema }),
  z.strictObject({ kind: z.literal("text"), text }),
  z.strictObject({ kind: z.literal("item"), text }),
  z.strictObject({
    kind: z.literal("definition"),
    term: ReadingLineSchema,
    text,
  }),
  /** What always holds, stated as it would be proved. */
  z.strictObject({ kind: z.literal("law"), text }),
])

const BlockSchema = z.discriminatedUnion("kind", [
  ...WordBlockSchema.options,
  z.strictObject({
    kind: z.literal("code"),
    language: z.enum(["rust", "typescript"]),
    /** The whole program. */
    text,
    outcome: z.enum(["prints", "compile-error", "panics", "throws"]),
    /** What it printed, or the error's own words. */
    output: z.string().refine(isWhole, WHOLE),
  }),
  z.strictObject({
    kind: z.literal("source"),
    url: z.url({ protocol: /^https$/ }),
    version: text,
    /** The page's own words. */
    says: text,
  }),
])
export type ReadingBlock = z.infer<typeof BlockSchema>

const PageSchema = z.strictObject({
  title: ReadingLineSchema,
  covers: ReadingLineSchema,
  blocks: z.array(BlockSchema).min(1),
})

const answering = {
  schema: z.literal(READING_SCHEMA),
  /** The voice note's id, which names the reading. */
  note: z.string(),
  ref: z.string(),
  at: z.iso.datetime({ offset: true }),
}

export const ReadingAnswerSchema = z.discriminatedUnion("outcome", [
  z.strictObject({
    ...answering,
    outcome: z.literal("written"),
    /** A few words on what was asked for, never what was said. */
    about: ReadingLineSchema,
    page: PageSchema,
  }),
  z.strictObject({
    ...answering,
    outcome: z.literal("refused"),
    about: ReadingLineSchema,
    why: ReadingLineSchema,
  }),
  z.strictObject({ ...answering, outcome: z.literal("none") }),
])
export type ReadingAnswer = z.infer<typeof ReadingAnswerSchema>
