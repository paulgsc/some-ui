import {
  command,
  fills,
  kinds,
  outcomes,
  symptoms,
  barriers,
} from "@/shared/domain"
import type { Envelope, Event } from "@/shared/domain"
import { z } from "zod"

const workbench = z.object({
  revision: z.number(),
  cases: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      dischargedAt: z.string(),
      receivedAt: z.string(),
      diagnosis: z.string(),
      ef: z.number(),
      dryWeight: z.number(),
      physician: z.string(),
      owner: z.string().nullable(),
      appointment: z.enum(["Scheduled", "Missed", "Not scheduled"]),
      archived: z.boolean(),
    })
  ),
  tasks: z.array(
    z.object({
      id: z.string(),
      caseId: z.string(),
      kind: z.enum(kinds),
      dueAt: z.string(),
      status: z.enum(["Open", "Completed", "Snoozed"]),
      completedAt: z.string().nullable(),
    })
  ),
  contacts: z.array(
    z.object({
      id: z.string(),
      caseId: z.string(),
      taskId: z.string().nullable(),
      outcome: z.enum(outcomes),
      barrier: z.enum(barriers),
      symptoms: z.array(z.enum(symptoms)),
      note: z.string(),
      at: z.string(),
      actor: z.string(),
    })
  ),
  medication: z.array(
    z.object({
      caseId: z.string(),
      name: z.string(),
      status: z.enum(fills),
      syncedAt: z.string(),
    })
  ),
  escalations: z.array(
    z.object({
      id: z.string(),
      caseId: z.string(),
      reason: z.string(),
      routedAt: z.string(),
      acknowledgedAt: z.string().nullable(),
    })
  ),
})
const event = z.object({
  revision: z.number(),
  commandId: z.string(),
  actor: z.string(),
  at: z.string(),
  recordedAt: z.string(),
  command,
})
const reply = z.object({
  workbench: workbench.optional(),
  error: z.string().optional(),
  receipt: event.optional(),
})
type Result = z.infer<typeof reply> & {
  ok: boolean
  status: number
  ms: number
}
export const readWorkbench = async (): Promise<Result> =>
  request("/api/workbench")
export const writeCommand = async (input: Envelope): Promise<Result> =>
  request("/api/commands", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  })
async function request(path: string, init?: RequestInit): Promise<Result> {
  const start = performance.now()
  const res = await fetch(path, init)
  const result = reply.parse(await res.json())
  return {
    ...result,
    ok: res.ok,
    status: res.status,
    ms: Math.round(performance.now() - start),
  }
}
export async function readAudit(): Promise<Array<Event>> {
  const res = await fetch("/api/events")
  if (!res.ok) throw new Error("Audit could not be loaded.")
  return z.object({ events: z.array(event) }).parse(await res.json()).events
}
