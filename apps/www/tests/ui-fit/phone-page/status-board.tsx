/**
 * "How it's running" (#2165) as the phone draws it, for
 * `../status-board-fit.spec.ts`: the app's own board, on this page's unpaired
 * link and empty records, with a render home gave up on and a failure whose
 * line has no space to break at. Its rows are card links (C647), so it is
 * under a router of its own.
 */
import type { JSX } from "react"
import { useState } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

import { keepFailure } from "@/lib/failure-log"
import type { RendersOutcome } from "@/lib/renders"
import { rendersQuery } from "@/lib/renders"
import { StatusBoard } from "@/components/settings/status-board"

import { routed } from "./my-data"

const RENDERS: RendersOutcome = {
  kind: "read",
  board: {
    now: null,
    waiting: [],
    failed: [
      {
        feed: "suspender-ledger-promo",
        key: "0.3.1",
        at: Date.parse("2026-11-02T09:00:00.000Z"),
        by: "recorder",
        exit: 137,
      },
    ],
    done: [],
    coming: [],
  },
}

/** What this page's board reads: home's renders, and one failure logged. */
function seeded(): QueryClient {
  keepFailure(
    {
      port: "home.renders",
      error: {
        kind: "unreachable",
        retryable: true,
        summary: "Home didn't answer.",
        cause: new Error(
          `https://home.example/renders?after=${"0123456789abcdef".repeat(6)}`
        ),
      },
    },
    new Date("2026-11-02T09:00:00.000Z")
  )
  const client = new QueryClient()
  client.setQueryData(rendersQuery.queryKey, RENDERS)
  return client
}

const Board = (): JSX.Element => {
  const [client] = useState(seeded)
  return (
    <QueryClientProvider client={client}>
      <StatusBoard />
    </QueryClientProvider>
  )
}

export const STATUS_BOARD_FIXTURES = {
  "status-board": routed(Board, "/settings/status"),
}
