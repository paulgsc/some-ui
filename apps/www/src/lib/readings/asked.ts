/**
 * What the owner said in Quickfire and what came of it (paulgsc/some-ui#4697):
 * the readings they asked for there, which home keeps and this page opens, the
 * ones that can't be made, and what still waits for the night's run
 * (paulgsc/server `GET /readings/asked` and `GET /readings/asked/:note`).
 */
import type { ReadingAnswer } from "@some-ui/interview-week/reading"
import { ReadingAnswerSchema } from "@some-ui/interview-week/reading"
import { z } from "zod"

import type { FileHostTransport } from "@/lib/file-host-config/client"
import {
  createFileHostTransport,
  FileHostResponseError,
  requestJSON,
} from "@/lib/file-host-config/client"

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

const ListView = z.object({ asked: z.array(AskedSchema) })

const answeredWith = (error: unknown, ...statuses: Array<number>): boolean =>
  error instanceof FileHostResponseError && statuses.includes(error.status)

const home = (): FileHostTransport => {
  const transport = createFileHostTransport("account")
  if (transport === null) throw new Error("no home to ask")
  return transport
}

/** Everything said, the last first; null for a home from before it kept this. */
export async function readAsked(): Promise<ReadonlyArray<Asked> | null> {
  try {
    return ListView.parse(await requestJSON<unknown>(home(), "/readings/asked"))
      .asked
  } catch (error) {
    // Such a home has the path as a reading's name, which can only be put.
    if (answeredWith(error, 404, 405)) return null
    throw error
  }
}

export type Written = Extract<ReadingAnswer, { outcome: "written" }>

/** The reading `note` names; null when home has none, `unreadable` when this version can't read it. */
export async function readReading(
  note: string
): Promise<Written | "unreadable" | null> {
  try {
    const answer = ReadingAnswerSchema.safeParse(
      await requestJSON<unknown>(
        home(),
        `/readings/asked/${encodeURIComponent(note)}`
      )
    )
    if (!answer.success) return "unreadable"
    return answer.data.outcome === "written" ? answer.data : null
  } catch (error) {
    if (answeredWith(error, 404)) return null
    throw error
  }
}
