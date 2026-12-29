import { useEffect, useState } from "react"
import { readWorkbench, writeCommand } from "@/client/api"
import { applyEvent, coordinator, DEMO_NOW } from "@/shared/domain"
import type { Command, Envelope, Workbench } from "@/shared/domain"

export type Status =
  | { kind: "Loading" }
  | { kind: "Ready"; message: string }
  | { kind: "Saving"; message: string }
  | { kind: "Error"; message: string }
  | { kind: "Unconfirmed"; message: string; input: Envelope }
type WorkbenchModel = {
  state: Workbench | null
  committed: Workbench | null
  status: Status
  submit: (command: Command) => Promise<boolean>
  retry: () => Promise<boolean>
  refresh: () => Promise<void>
  readMs: number | null
  writeMs: number | null
  busy: boolean
}
export function useWorkbench(): WorkbenchModel {
  const [committed, setCommitted] = useState<Workbench | null>(null)
  const [optimistic, setOptimistic] = useState<Workbench | null>(null)
  const [status, setStatus] = useState<Status>({ kind: "Loading" })
  const [readMs, setReadMs] = useState<number | null>(null)
  const [writeMs, setWriteMs] = useState<number | null>(null)
  const load = (): Promise<void> =>
    readWorkbench()
      .then((result) => {
        if (!result.ok || !result.workbench)
          throw new Error(result.error ?? "No worklist was returned.")
        setCommitted(result.workbench)
        setReadMs(result.ms)
        setStatus({ kind: "Ready", message: "Worklist loaded." })
      })
      .catch(() => {
        setStatus({
          kind: "Error",
          message: "Unable to load the worklist. Try again.",
        })
      })
  useEffect(() => {
    // Initial read is synchronization with the remote event store, not derived state.
    void load()
  }, [])
  const refresh = async (): Promise<void> => {
    setStatus({ kind: "Loading" })
    await load()
  }
  const send = async (input: Envelope): Promise<boolean> => {
    if (!committed) return false
    setOptimistic(
      applyEvent(committed, {
        revision: input.expectedRevision + 1,
        commandId: input.commandId,
        actor: coordinator,
        at: DEMO_NOW,
        recordedAt: new Date().toISOString(),
        command: input.command,
      })
    )
    setStatus({ kind: "Saving", message: "Saving… awaiting durable receipt." })
    try {
      const result = await writeCommand(input)
      setOptimistic(null)
      if (result.workbench) setCommitted(result.workbench)
      if (result.ok && result.workbench && result.receipt) {
        setWriteMs(result.ms)
        setStatus({
          kind: "Ready",
          message: `Saved · receipt #${result.receipt.revision}`,
        })
        return true
      }
      if (result.status >= 500) {
        setStatus({
          kind: "Unconfirmed",
          message: result.error ?? "No write receipt. Retry the same action.",
          input,
        })
        return false
      }
      setStatus({
        kind: "Error",
        message: result.error ?? "Change was rejected.",
      })
      return false
    } catch {
      setOptimistic(null)
      setStatus({
        kind: "Unconfirmed",
        message: "No write receipt. Your input is retained; retry this action.",
        input,
      })
      return false
    }
  }
  const submit = async (command: Command): Promise<boolean> => {
    if (
      !committed ||
      status.kind === "Saving" ||
      status.kind === "Unconfirmed" ||
      status.kind === "Loading"
    )
      return false
    return send({
      expectedRevision: committed.revision,
      commandId: crypto.randomUUID(),
      command,
    })
  }
  const retry = async (): Promise<boolean> =>
    status.kind === "Unconfirmed" ? send(status.input) : false
  return {
    state: optimistic ?? committed,
    committed,
    status,
    submit,
    retry,
    refresh,
    readMs,
    writeMs,
    busy:
      status.kind === "Saving" ||
      status.kind === "Unconfirmed" ||
      status.kind === "Loading",
  }
}
