/**
 * What the owner said in Quickfire and what came of each, as home lists it
 * (paulgsc/server `GET /readings/asked`, paulgsc/some-ui#4697): the shape,
 * read once here for every page that shows it.
 */
import { z } from "zod"

export const ASKED_PATH = "/readings/asked"

const answered = { at: z.string() }

const CameSchema = z.discriminatedUnion("outcome", [
  z.object({
    ...answered,
    outcome: z.literal("written"),
    page: z.object({ title: z.string(), covers: z.string() }),
  }),
  z.object({
    ...answered,
    outcome: z.literal("refused"),
    about: z.string(),
    why: z.string(),
  }),
  z.object({ ...answered, outcome: z.literal("none") }),
])

const AskedSchema = z.object({
  /** The voice note's id, which names its reading. */
  note: z.string(),
  saidAt: z.string(),
  answer: z.union([
    /** It waits. */
    z.null(),
    CameSchema,
    /** One this version can't read, which spoils no other. */
    z.unknown().transform(() => ({ outcome: "unknown" as const })),
  ]),
})
export type Asked = z.infer<typeof AskedSchema>

export const AskedListSchema = z.object({ asked: z.array(AskedSchema) })
