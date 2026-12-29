import type { EventStore } from "@/server/store"
import {
  coordinator,
  DEMO_NOW,
  envelope,
  project,
  violation,
} from "@/shared/domain"
import type { Event, Envelope } from "@/shared/domain"

function json(
  value: unknown,
  status = 200,
  started = performance.now()
): Response {
  return Response.json(value, {
    status,
    headers: {
      "cache-control": "no-store",
      "server-timing": `api;dur=${(performance.now() - started).toFixed(1)}`,
      "x-content-type-options": "nosniff",
    },
  })
}

function duplicate(events: Array<Event>, input: Envelope): Event | undefined {
  return events.find((e) => e.commandId === input.commandId)
}
function replay(
  events: Array<Event>,
  input: Envelope,
  started: number
): Response | null {
  const existing = duplicate(events, input)
  if (!existing) return null
  return JSON.stringify(existing.command) === JSON.stringify(input.command)
    ? json({ workbench: project(events), receipt: existing }, 200, started)
    : json(
        { error: "Command ID was already used for different contents." },
        409,
        started
      )
}

export async function handleApi(
  request: Request,
  store: EventStore
): Promise<Response> {
  const start = performance.now()
  const path = new URL(request.url).pathname
  try {
    if (request.method === "GET" && path === "/api/health") {
      await store.read()
      return json({ status: "ready", demo: true }, 200, start)
    }
    if (request.method === "GET" && path === "/api/workbench")
      return json({ workbench: project(await store.read()) }, 200, start)
    if (request.method === "GET" && path === "/api/events")
      return json({ events: await store.read() }, 200, start)
    if (request.method !== "POST" || path !== "/api/commands")
      return json({ error: "Route not found." }, 404, start)
    // Only bounded synthetic JSON is accepted, with no external clinical-system connection.
    if (!request.headers.get("content-type")?.includes("application/json"))
      return json({ error: "Send JSON." }, 415, start)
    const raw = await request.text()
    if (raw.length > 8192)
      return json({ error: "Request is too large." }, 413, start)
    let candidate: unknown
    try {
      candidate = JSON.parse(raw)
    } catch {
      return json({ error: "Invalid JSON." }, 400, start)
    }
    const parsed = envelope.safeParse(candidate)
    if (!parsed.success)
      return json(
        {
          error: "Invalid command.",
          details: parsed.error.issues.map((i) => i.message),
        },
        400,
        start
      )
    const input = parsed.data
    const events = await store.read()
    const prior = replay(events, input, start)
    if (prior) return prior
    const state = project(events)
    if (state.revision !== input.expectedRevision)
      return json(
        {
          error: "Worklist changed. Refresh and review before retrying.",
          workbench: state,
        },
        409,
        start
      )
    const problem = violation(state, input.command)
    if (problem) return json({ error: problem }, 422, start)
    const event: Event = {
      revision: state.revision + 1,
      commandId: input.commandId,
      command: input.command,
      actor:
        input.command.kind === "escalation.acknowledge"
          ? "Clinician (demo)"
          : coordinator,
      at: DEMO_NOW,
      recordedAt: new Date().toISOString(),
    }
    try {
      // One immutable insert is the commit boundary. Concurrent writers contend on
      // revision; the contact, task transition and audit receipt cannot split.
      await store.append(event)
    } catch {
      const current = await store.read()
      const repeated = replay(current, input, start)
      if (repeated) return repeated
      if (project(current).revision !== state.revision)
        return json(
          {
            error: "Worklist changed. Refresh and review before retrying.",
            workbench: project(current),
          },
          409,
          start
        )
      return json(
        {
          error:
            "The write was not confirmed. Keep your input and retry the same command.",
        },
        503,
        start
      )
    }
    return json(
      { workbench: project([...events, event]), receipt: event },
      201,
      start
    )
  } catch {
    return json(
      { error: "The workbench is unavailable. No success has been confirmed." },
      503,
      start
    )
  }
}
