/**
 * The Android app's native half, played to its page by stand-ins (C2741,
 * #2980), so the phone stage (`./stage-phone`) can open the app's own build
 * in Chromium. The page finds a native bridge as it does in the APK
 * (`window.androidBridge`, `Capacitor.PluginHeaders` and `nativePromise`,
 * read by `@capacitor/core`), and each call it makes is answered here:
 *
 * - `CapacitorSQLite`: a real SQLite database, empty at the start, in memory
 *   (`node:sqlite`), so the app's own schema and queries run.
 * - `CapacitorHttp`: the stand-in home (`apps/mobile/compat/stub-home.mjs`),
 *   whatever address the page was paired with; no other host is reached.
 * - `HomeCredential`: the pairing's record, kept while the walk runs.
 * - `NativeLog`: dropped. `LocalNotifications`: a fresh install's, with none
 *   waiting.
 * - whatever the walk's own sample answers (`plugins`), by plugin and
 *   method: each is made up, so a walk says so where its screen shows it.
 *
 * Every other plugin the app carries (`QUIET`) is there and hears its
 * listeners, and refuses each method, as a build without that method does:
 * the app withdraws the control, or says so. Such a screen isn't one to film.
 */

import { DatabaseSync } from "node:sqlite"
import { z } from "zod"

/** What a call into the native half comes back with, across the bridge. */
type NativeAnswer =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly message: string; readonly code: string }

/** The answers a walk's sample gives a plugin's methods, as they are. */
export const PluginAnswersSchema = z.record(
  z.string().min(1),
  z.record(z.string().min(1), z.unknown())
)
export type PluginAnswers = z.infer<typeof PluginAnswersSchema>

const StatementSchema = z.object({
  statement: z.string(),
  values: z.array(z.union([z.string(), z.number(), z.null()])).default([]),
})
const StatementsSchema = z.object({ statements: z.string() })
const RequestSchema = z.object({
  url: z.string(),
  method: z.string().default("GET"),
  headers: z.record(z.string(), z.string()).default({}),
  data: z.unknown().optional(),
  responseType: z.string().optional(),
})
const RecordSchema = z.object({ record: z.string() })

/** The app's plugins a walk gets no answers from unless its sample gives them. */
const QUIET = [
  "PushNotifications",
  "TextToSpeech",
  "Filesystem",
  "Share",
  "CarLink",
  "DeviceSignals",
  "Listen",
  "Permissions",
  "VoiceData",
] as const

type Method = (options: unknown) => unknown
type Plugins = Readonly<Record<string, Readonly<Record<string, Method>>>>

/** A request as home would get it, sent to the stand-in at `home` instead. */
async function askHome(home: string, options: unknown): Promise<unknown> {
  const asked = RequestSchema.parse(options)
  const url = new URL(asked.url)
  // Set on home's own address, never resolved against it: a path of `//host`
  // would leave it.
  const to = new URL(home)
  to.pathname = url.pathname
  to.search = url.search
  const sent = await fetch(to, {
    method: asked.method,
    headers: asked.headers,
    redirect: "manual",
    ...(asked.data === undefined || asked.method === "GET"
      ? {}
      : {
          body:
            typeof asked.data === "string"
              ? asked.data
              : JSON.stringify(asked.data),
        }),
  })
  const headers = Object.fromEntries(sent.headers.entries())
  // The plugin parses a JSON answer whatever type was asked for, and gives
  // any other as base64 when asked for a blob.
  const json = (headers["content-type"] ?? "").includes("application/json")
  const bytes = Buffer.from(await sent.arrayBuffer())
  const text = bytes.toString("utf8")
  const parsed: unknown = json ? JSON.parse(text === "" ? "null" : text) : text
  return {
    status: sent.status,
    url: asked.url,
    headers,
    data:
      !json && asked.responseType === "blob"
        ? bytes.toString("base64")
        : parsed,
  }
}

function sqlite(): Readonly<Record<string, Method>> {
  const db = new DatabaseSync(":memory:")
  let connected = false
  const changes = (n: number | bigint): unknown => ({
    changes: { changes: Number(n), lastId: -1 },
  })
  const exec =
    (sql: string): Method =>
    () => {
      db.exec(sql)
      return changes(0)
    }
  return {
    checkConnectionsConsistency: () => ({ result: connected }),
    isConnection: () => ({ result: connected }),
    createConnection: (): undefined => {
      connected = true
      return undefined
    },
    open: () => undefined,
    execute: (o) => exec(StatementsSchema.parse(o).statements)(o),
    run: (o): unknown => {
      const { statement, values } = StatementSchema.parse(o)
      return changes(db.prepare(statement).run(...values).changes)
    },
    query: (o): unknown => {
      const { statement, values } = StatementSchema.parse(o)
      return { values: db.prepare(statement).all(...values) }
    },
    beginTransaction: exec("BEGIN"),
    commitTransaction: exec("COMMIT"),
    rollbackTransaction: exec("ROLLBACK"),
  }
}

function credential(): Readonly<Record<string, Method>> {
  let kept: string | null = null
  return {
    read: () => ({ record: kept, lost: false }),
    write: (o): undefined => {
      kept = RecordSchema.parse(o).record
      return undefined
    },
    clear: (): undefined => {
      kept = null
      return undefined
    },
  }
}

export type NativeHalf = {
  /** Run in the page before its own scripts: the bridge, on `binding`. */
  readonly script: (binding: string) => string
  readonly call: (
    plugin: string,
    method: string,
    options: unknown
  ) => Promise<NativeAnswer>
}

/**
 * The native half answering from the stand-in home at `home`, and from
 * `given` for the plugins a sample makes up.
 */
export function nativeHalf(home: string, given: PluginAnswers): NativeHalf {
  const plugins: Plugins = {
    ...Object.fromEntries(QUIET.map((name) => [name, {}])),
    // A fresh install, never asked about notices: none is waiting.
    LocalNotifications: {
      checkPermissions: () => ({ display: "prompt" }),
      getPending: () => ({ notifications: [] }),
      registerActionTypes: () => undefined,
      cancel: () => undefined,
    },
    ...Object.fromEntries(
      Object.entries(given).map(([plugin, methods]) => [
        plugin,
        Object.fromEntries(
          Object.entries(methods).map(([method, value]) => [
            method,
            (): unknown => value,
          ])
        ),
      ])
    ),
    CapacitorSQLite: sqlite(),
    CapacitorHttp: { request: (o) => askHome(home, o) },
    HomeCredential: credential(),
    NativeLog: { write: () => undefined },
  }
  const headers = Object.entries(plugins).map(([name, methods]) => ({
    name,
    methods: [
      ...Object.keys(methods).map((m) => ({ name: m, rtype: "promise" })),
      // Heard, and never called back: nothing native happens on this stage.
      { name: "addListener", rtype: "callback" },
      { name: "removeListener", rtype: "promise" },
    ],
  }))
  return {
    script: (binding) => `(() => {
  window.androidBridge = { postMessage() {} }
  window.Capacitor = {
    PluginHeaders: ${JSON.stringify(headers)},
    nativePromise: async (plugin, method, options) => {
      const said = await window[${JSON.stringify(binding)}](plugin, method, options)
      if (said.ok) return said.value
      throw Object.assign(new Error(said.message), { code: said.code })
    },
    nativeCallback: () => "0",
  }
})()`,
    call: async (plugin, method, options): Promise<NativeAnswer> => {
      if (method === "removeListener") return { ok: true, value: undefined }
      const answer = plugins[plugin]?.[method]
      if (answer === undefined)
        return {
          ok: false,
          message: `${plugin}.${method} has no stand-in`,
          code: "UNIMPLEMENTED",
        }
      try {
        return { ok: true, value: await answer(options) }
      } catch (e) {
        return {
          ok: false,
          message: e instanceof Error ? e.message : String(e),
          code: "FAILED",
        }
      }
    },
  }
}
