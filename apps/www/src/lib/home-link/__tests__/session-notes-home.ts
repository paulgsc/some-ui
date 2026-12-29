/**
 * NRB1's home and its runs, for its tests: home answers as `file_host` does
 * (paulgsc/server `session_note_repo`), a kind's notes in the order written,
 * each at its newest, a few a page, and a run is `drainHome`'s part for the
 * notes, over the page's `localStorage`.
 */
import type { HomeAnswer, HomeCall } from "@some-ui/core-utils"

import { leaveOnAnswer } from "@/lib/home-link/leave-on-answer"
import { emptyLogReport } from "@/lib/home-link/leetype-log"
import { readSent, rememberSent } from "@/lib/home-link/sent"
import {
  letGoHeldSessionNotes,
  sendSessionNotes,
  sessionNoteKey,
  sessionNotesGoing,
} from "@/lib/home-link/session-notes"
import type { ReadKind } from "@/lib/home-link/session-notes-copy"
import type { Asked } from "@/lib/home-link/while-busy"
import type { SessionRecord } from "@/lib/tenant/types"

export type Row = {
  seq: number
  kind: ReadKind
  key: string
  revision: number
  body: object
  writtenAt: string
}

const PAGE = 3

/** Home: its rows, and what it is asked. `backTo` puts it back from an older copy. */
export function homeOf(): {
  put: (kind: ReadKind, key: string, body: object) => Row
  ask: (kind: ReadKind, after: number) => Promise<Asked>
  backTo: (seq: number) => void
  asked: Array<string>
  says: { now: "all" | "nothing" | "older" }
  rows: () => ReadonlyArray<Row>
} {
  let rows: Array<Row> = []
  let clock = 0
  const asked: Array<string> = []
  const says: { now: "all" | "nothing" | "older" } = { now: "all" }
  return {
    asked,
    says,
    rows: () => rows,
    backTo: (seq): void => {
      rows = rows.filter((row) => row.seq <= seq)
    },
    put: (kind, key, body): Row => {
      const was = rows.filter((row) => row.kind === kind && row.key === key)
      const last = was.at(-1)
      if (
        last !== undefined &&
        JSON.stringify(last.body) === JSON.stringify(body)
      )
        return last
      clock += 1
      const row = {
        seq: (rows.at(-1)?.seq ?? 0) + 1,
        kind,
        key,
        revision: was.length + 1,
        body,
        writtenAt: new Date(
          Date.UTC(2026, 11, 20) + clock * 1000
        ).toISOString(),
      }
      rows.push(row)
      return row
    },
    ask: (kind, after): Promise<Asked> => {
      asked.push(`${kind} ${String(after)}`)
      if (says.now === "nothing")
        return Promise.resolve({ kind: "unreachable" })
      if (says.now === "older")
        return Promise.resolve({
          kind: "answered",
          answer: { status: 404, body: "" },
        })
      const latest = rows.filter(
        (row) =>
          row.kind === kind &&
          row.seq > after &&
          !rows.some(
            (r) =>
              r.kind === kind && r.key === row.key && r.revision > row.revision
          )
      )
      const page = latest.slice(0, PAGE)
      return Promise.resolve({
        kind: "answered",
        answer: {
          status: 200,
          body: JSON.stringify({
            entries: page.map(({ key, revision, body, writtenAt }) => ({
              key,
              revision,
              body,
              writtenAt,
            })),
            next: page.at(-1)?.seq ?? after,
            more: latest.length > PAGE,
          }),
        },
      })
    },
  }
}

const PUT = /^\/session-notes\/(stop|answers)\/(.+)$/

/**
 * One run of a phone's part, `reached` saying how much of it home hears:
 * all, none, or all with the first write's answer lost and nothing after.
 * What went, by its key.
 */
export async function runNotes({
  home,
  pairing,
  sessions,
  reached,
}: {
  home: ReturnType<typeof homeOf>
  pairing: string
  sessions: ReadonlyArray<SessionRecord>
  reached: "all" | "none" | "answer lost"
}): Promise<Array<string>> {
  const { going, onPhone } = sessionNotesGoing(pairing, localStorage, sessions)
  let sent = readSent(localStorage, pairing)
  const put: Array<string> = []
  const send: HomeCall = async (method, path, body): Promise<HomeAnswer> => {
    if (reached === "none" || (reached === "answer lost" && put.length > 0))
      return { status: 503, body: "" }
    if (method === "GET") {
      const asked = await home.ask("answers", Number(path.split("=")[1]))
      return asked.kind === "answered"
        ? asked.answer
        : { status: 503, body: "" }
    }
    const [, kind, key = ""] = PUT.exec(path) ?? []
    if (kind !== "stop" && kind !== "answers") return { status: 404, body: "" }
    put.push(`${kind}/${key}`)
    const note: object = JSON.parse(String(body))
    const { seq: _seq, kind: _kind, ...entry } = home.put(kind, key, note)
    return reached === "answer lost"
      ? { status: 503, body: "" }
      : { status: 200, body: JSON.stringify({ entry }) }
  }
  const again = new Set(
    going.filter(({ isHad }) => isHad !== true).map(sessionNoteKey)
  )
  const said: Record<string, string> = {}
  await leaveOnAnswer({
    forget: () => {
      sent = rememberSent(
        localStorage,
        sent,
        {},
        { sessionNotes: (key) => !again.has(key) }
      )
    },
    send: async (heard) => {
      await sendSessionNotes(going, send, emptyLogReport(), (key, word) => {
        heard(key, word)
        said[key] = word
      })
      rememberSent(
        localStorage,
        sent,
        { sessionNotes: said },
        { sessionNotes: onPhone }
      )
    },
    stands: () => true,
    letGo: (answers) => {
      letGoHeldSessionNotes(answers, sessions)
    },
  })
  return put
}
