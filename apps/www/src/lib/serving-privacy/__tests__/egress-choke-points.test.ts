/**
 * Where `apps/www/src` makes network requests (docs/learner-data-authority.md,
 * LA1 and LA4), pinned by reading the source: no browser, no build.
 *
 * - **LA4: a corpus read carries no credentials.** Every `createDataSource`
 *   call passes `PUBLIC_READ`; one that forgets sends the session cookie with
 *   a lesson request, and nothing fails.
 * - **LA1: nothing but the choke points names a network global.** The lint
 *   rule in `apps/www/oxlint.config.ts` restricts `fetch`, `XMLHttpRequest`,
 *   `WebSocket`, `EventSource` and `navigator.sendBeacon`; this also pins the
 *   files that `oxlint-disable` it, and the config's exemption list.
 *
 * - **LA22: the pairing's key leaves by one door.** Native HTTP
 *   (`CapacitorHttp`) is not a browser global, so `no-restricted-globals`
 *   cannot see it, and `no-restricted-imports` misses a dynamic `import()`
 *   and `Capacitor.Plugins.CapacitorHttp`: only
 *   `lib/device-backend/native-http` may name it, and only `lib/home-link`
 *   may call that module. Who asks home for what is no one's to limit (LA8,
 *   retired): home is the owner's own store.
 *
 * - **LA23: who starts a session's let-go**, since `useSessionLetGo` asks
 *   nothing itself; and **LA15: only the lanes' wiring runs the drain**, one
 *   run at a time.
 *
 * - **LA24: a reflection goes past home only in the ways listed.** The lint
 *   that holds it is run here over a module that reads one beside each way
 *   past home.
 *
 * - **LA19 (MY-DATA MD5): only My data's delete path deletes a record on
 *   home** (its sheet, on My data's page or Takes › Needs your attention's,
 *   HEARD3). Only
 *   `lib/home-link/delete-note` sends home a `DELETE` (a recording's notes,
 *   or a step of a feed's episode), only `lib/my-data` imports it, and only its
 *   two delete runtimes call it, once a run each
 *   (docs/learner-data-authority.md holds the rest).
 *
 * - **LA21: a socket is the phone's one other way home.**
 *   Native HTTP has none, so `lib/home-link/live-socket` is the one file that
 *   names `WebSocket` (an LA1 exemption), only `lib/home-link/socket-runtime`
 *   opens it and reads the pairing's token for it (`livePairing`, in
 *   `lib/home-link/live-pairing`), for two runtimes: Game day's feed
 *   (`gameDayFeed`), which only its route wires, and the watch for what moved
 *   on home (`createMoved`), which only `whileWatched` makes.
 *
 * The last group feeds the checks known-bad sources, so a check that stopped
 * looking cannot stay green.
 */

import { spawnSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, posix, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import {
  forEachChild,
  lineOf,
  parseSource,
  stringText,
} from "@some-ui/eslint-kit/syntax"
import type {
  ExportAllDeclaration,
  ExportNamedDeclaration,
  ImportDeclaration,
  Node,
} from "oxc-parser"
import { describe, expect, it, vi } from "vitest"

// EG1: a scan fails only on a violation, not on a busy CI host. The scans read
// every source file in www, and the first to want a file parses it for all of
// them (`parse`, below); vitest's 5 s default left no room on a busy host. 30 s
// covers host load on today's tree. Tolerance: a tree whose scan nears 30 s,
// which then wants less work a scan, not a larger number here.
vi.setConfig({ testTimeout: 30_000 })

/** apps/www/src/lib/serving-privacy/__tests__ -> apps/www/src. */
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../../..")

/** LA21: the one module that opens a socket to the home server. */
const LIVE_SOCKET = "lib/home-link/live-socket.ts"

/** LA21: who may open a socket and read the token for it, for whom, and who wires Game day's. */
const SOCKET_RUNTIME = "lib/home-link/socket-runtime.ts"
const LIVE_RUNTIME = "lib/home-link/live.ts"
const MOVED_RUNTIME = "lib/home-link/moved.ts"
const LIVE_FEED_CALLERS = ["routes/_dashboard/_apk/game-week.tsx"]

/** Files that are the choke point, or stub the network on purpose. */
const NETWORK_EXEMPT = new Set([
  "lib/file-host-config/client.ts",
  "lib/device-backend/interceptor/index.ts",
  // LA21: the one module that opens a WebSocket to home.
  LIVE_SOCKET,
])

/** LA22: the one module that may reach the home server over native HTTP. */
const NATIVE_HTTP = "lib/device-backend/native-http/index.ts"

/** LA22: who may call the native-HTTP module. */
const NATIVE_HTTP_CALLERS = new Set(["lib/home-link/index.ts"])

/**
 * LA23: who may start a session's let-go (`components/sessions/device-let-go`,
 * whose `useSessionLetGo` starts it with no confirm): the study list,
 * after its confirm, and the phone-full offer's "Remove it".
 */
const LET_GO_CALLERS = [
  "components/sessions/phone-study-list.tsx",
  "components/settings/device-storage.tsx",
]

/** LA22: who may read the pairing's key off the phone's sealed record. */
const CREDENTIAL_READERS = [
  "lib/home-link/index.ts",
  "lib/home-link/live-pairing.ts",
]

/**
 * LA22: the phone's Java. Who opens a connection of its own, and who reads
 * the key: Clock's sensed records go home with the app open or closed (C2254).
 */
const JAVA = resolve(
  SRC,
  "../../mobile/android/app/src/main/java/dev/paulgsc/someui"
)
const JAVA_CONNECTS = ["HomeRoutes.java"]
const JAVA_ROUTES = ["ClockOutbox.java", "HomeRoutePlugin.java"]
const JAVA_KEY = ["ClockOutbox.java"]

/**
 * LA24: the home link's modules that hold what the owner said, a reflection,
 * a recording or the words home heard in one, so handing one of these to a new
 * module hands that on;
 * and the modules outside the link that may import one. This limits what
 * comes out of the link, never what goes home by it.
 */
const SAID_IN_LINK = [
  "attention",
  // A day said is kept as check-ins, each with its words as the note.
  "clock-read",
  "day-heard",
  "drain",
  "going",
  "heard",
  "idea-reads",
  "kept-read",
  // The written reflections of every phone, among other logs (HS5).
  "logs-read",
  "practice",
  // Hands on the words home heard in a Quickfire reason.
  "quickfire-copy",
  "reflections",
  "reflections-copy",
  // The one-tap answers, with what is noted around a session (C2928).
  "session-notes",
  // Those of every phone, read back (NRB1).
  "session-notes-copy",
  "takes-read",
  "voice",
  "voice-audio",
  "voice-candidates",
  "voice-copy",
  "voice-held",
  "voice-let-go",
  "voice-out",
  "voice-run",
  "voice-watch",
].map((name) => `lib/home-link/${name}`)
/** The link's modules that import one of those and hand none of it on. */
const SAID_KEPT_IN = [
  // Reads LeetType's sessions among the logs, whose answers are played, not said.
  "lib/home-link/leetype-copy",
  // Has the copies read again for the export, and hands on counts alone.
  "lib/home-link/notes-for-export",
  // Follows the stores, and reads which of the shelf is on this phone.
  "lib/home-link/practice-reads",
  // Sends the picks, letters alone, and takes them into the copy.
  "lib/home-link/quickfire",
  // Which records home refused, by kind and key.
  "lib/home-link/refused-records",
  // Read Rust Rounds' sittings among the logs, and what was played.
  "lib/home-link/round-log-copy",
  "lib/home-link/round-played-copy",
  // How many of each kind wait or were refused; counts alone.
  "lib/home-link/running-counts",
  // Asks which recordings home holds, by id.
  "lib/home-link/sittings-let-go",
  // When and around what a soundbite was said, never its words.
  "lib/home-link/soundbite-notes",
  // Asks whether home still lists a note, by id.
  "lib/home-link/still-on-home",
  // Marks notes set aside, by id and when.
  "lib/home-link/voice-marks-owed",
  // Takes only a path from `kept-read`, and lets audio go or keeps it.
  "lib/home-link/went-at-close",
]
const SAID_READERS = [
  "components/device-home-glyph.tsx",
  "components/refused-notice.tsx",
  "components/settings/device-kept-on-home.tsx",
  // The study-context export: home's audio of a recording that left the phone,
  // and its notes of the sessions (C3016).
  "lib/agent-export/index.ts",
  "lib/clock/day-hearing-home.ts",
  "lib/clock/home-records.ts",
  "lib/hear-again/index.ts",
  "lib/idea-hearing/index.ts",
  "lib/idea-home/index.ts",
  "lib/my-data/index.ts",
  "lib/shop-home/index.ts",
  // Hears that a copy pass ran, and no more; its notes are `take-library`'s.
  "lib/speak/here.ts",
  "lib/studio-spoken/index.ts",
  "lib/take-library/index.ts",
  "lib/take-reconcile/index.ts",
  "routes/_dashboard/_apk/game-week.tsx",
  "routes/_dashboard/_apk/quickfire.tsx",
  "routes/_dashboard/_apk/rust-rounds.tsx",
]

/**
 * LA24: the link's modules that name a path to what the owner said and hand
 * no words back: they send, or answer by a note's id. Any other that names
 * one is of `SAID_IN_LINK` or `SAID_KEPT_IN`.
 */
const SAID_PATHS =
  /^\/(?:voice-notes|routine\/reflections|routine\/prompts|session-notes|clock\/records|ideas)\b/
const SAID_PATH_ONLY = [
  // Sends Clock's records.
  "lib/home-link/clock-send",
  // Deletes a note, by id.
  "lib/home-link/delete-note",
  // The receipts of what was deleted, in fixed words.
  "lib/home-link/deleted-read",
  // Asks home to hear a note sooner, by id.
  "lib/home-link/fast-track",
  // Sends the ideas.
  "lib/home-link/ideas",
  // Which takes Drive holds, by id.
  "lib/home-link/on-drive",
  // Sends the asks for the next scene.
  "lib/home-link/prompts",
  // What the owner said a note is about, one of two words, by its id.
  "lib/home-link/said-about",
  // Marks a note set aside, by id.
  "lib/home-link/set-aside",
  // Sends a take's moves along the conveyor.
  "lib/home-link/take-stations",
]
/** LA24: the one module outside the link that names such a path: the voice lane's own, over the send it is handed. */
const SAID_PATH_OUTSIDE = ["lib/voice-home/home.ts"]
/**
 * LA24: who outside the link may import its lanes' wiring, whose lane is
 * handed the link's send for any path.
 */
const LANE_WIRERS = [
  "components/aph/device-aph-lane.tsx",
  "components/device-home-glyph.tsx",
  "components/settings/device-kept-on-home.tsx",
  "lib/idea-hearing/index.ts",
]
/** A link module that hands the link itself on. */
const HANDS_LINK_ON =
  /\bexport\s*(?:\{[^}]*\b(?:homeLink|createHomeLink)\b|\*[^\n]*"(?:\.|@\/lib\/home-link)(?:\/(?:index|runtime))?"|const\s+\w+[^\n]*=\s*(?:homeLink|createHomeLink)\b)/
/**
 * LA24: who outside the link may hold the link itself (`homeLink`), which
 * can ask home for anything, a recording or its words among it; and what else
 * its index hands out, none of which can ask home.
 */
const LINK_HOLDERS = [
  // The sign-in mark: the standing watch and the pairing watch.
  "components/device-sign-in-mark.tsx",
  // Korean's port to the routine's files: hears the link change.
  "components/player/device-routine-files.ts",
  // Pairs.
  "components/settings/device-pair-form.tsx",
  // Stops a run.
  "components/settings/device-section.tsx",
  // Signs out.
  "components/settings/device-sign-out.tsx",
  // Studio's idea answers: loads the pairing and hears the link change.
  "lib/idea-hearing/index.ts",
  // LeetType's session files: reads whether the phone is paired.
  "lib/leetype-files/home.ts",
]
const LINK_NAMES = new Set([
  "LINK_CLOCK",
  "hostOf",
  "pairing",
  "pairingAddress",
  "typedCode",
  "useHomeLink",
  "usePairing",
])

/** LA22, #2843: whether home works with this build, asked without the key. */
const COMPAT_READ = "lib/home-link/compat-read.ts"

/** ST26 (c): Ideas on home's requests, whose list entries go by `PUT` or `DELETE`. */
const IDEA_READS = "lib/home-link/idea-reads.ts"

/** LA19 (MD5): the one module that sends home a delete, and what it sends. */
const DELETE_SEND = "lib/home-link/delete-note.ts"
const DELETE_SENDS = [
  // A recording's notes, one per note.
  [expect.stringMatching(/^async \(send\) =>/)],
  ['"DELETE"', "deletePath(id)"],
  // A feed episode's step (ST38, FEED4), one per confirm.
  [expect.stringMatching(/^\(send\) =>/)],
  ['"DELETE"', "callStepPath(feed, key, step)"],
]

/**
 * LA19 (MD5): the requests to home whose method is not written where they
 * are sent, and why none of them can be a `DELETE`.
 */
const VARIABLE_METHOD_SENDS = [
  // The Jobs notice's filing, `PUT` or `DELETE` of `/jobs/notice` alone: it
  // files and unfiles a push token, never a record.
  "lib/jobs/home.ts",
  // `noticingBusy`'s wrapper, which passes its caller's method through.
  "lib/home-link/answers.ts",
  // The sessions copy's transport, which throws on anything but `GET`,
  // `POST` and `PATCH` before it sends.
  "lib/home-link/sessions.ts",
  // The shelf's `answerOrEnd`, whose method is typed `"GET" | "PUT"`.
  "lib/home-link/shelf.ts",
  // Ideas on home's list entry (ST26 c), `PUT` or `DELETE` of
  // `/idea-lists/{topics,keywords}/:name` alone: it puts an entry on a list
  // home keeps or takes it off, a mark home keeps (paulgsc/server invariant
  // 32), never a record.
  "lib/home-link/idea-reads.ts",
]

/** LA19 (C2842): the one other sender of a delete, for Korean's shelf. */
const REMOVAL_SEND = "lib/home-link/shelf-removals.ts"

/** LA19 (MD5): the one module that hands My data's delete runtimes their ports. */
const DELETE_WIRING = "lib/my-data/index.ts"
const DELETE_RUNTIME = "lib/my-data/deleting-runtime.ts"
const CALL_DELETE_RUNTIME = "lib/my-data/call-deleting-runtime.ts"

/** Every call of a function named `send` in `text`, as its arguments' text. */
function sendCalls(path: string, text: string): Array<Array<string>> {
  const found: Array<Array<string>> = []
  const file = parse(path, text)
  walk(file, (node) => {
    if (
      node.type === "CallExpression" &&
      ((node.callee.type === "Identifier" && node.callee.name === "send") ||
        (node.callee.type === "MemberExpression" &&
          !node.callee.computed &&
          node.callee.property.type === "Identifier" &&
          node.callee.property.name === "send"))
    ) {
      found.push(
        node.arguments.map((argument) =>
          text.slice(argument.start, argument.end)
        )
      )
    }
  })
  return found
}

/**
 * LA19: every request to home in `text` (a `send` with a method and a path)
 * whose method is a `DELETE`, or is not written there, as its arguments.
 */
function deleteRisks(
  path: string,
  text: string
): { deletes: Array<Array<string>>; variable: Array<Array<string>> } {
  const requests = sendCalls(path, text).filter((args) => args.length >= 2)
  // A template with a substitution names its method elsewhere.
  const literal = (arg: string | undefined): boolean =>
    arg !== undefined && /^(["'`]).*\1$/s.test(arg) && !arg.includes("${")
  return {
    deletes: requests.filter((args) =>
      /^["'`]DELETE["'`]$/.test(args[0] ?? "")
    ),
    variable: requests.filter((args) => !literal(args[0])),
  }
}

/**
 * LA19: whether `text` names a `DELETE` in a string beside a string naming a
 * `/voice-notes/`, `/call/videos/` or `/feeds/` path: a request to one of
 * home's deletes however it is sent.
 */
function namesRecordDelete(path: string, text: string): boolean {
  const found = { method: false, record: false }
  walk(parse(path, text), (node) => {
    // A string, or a template's text up to its first substitution.
    const written =
      node.type === "TemplateLiteral"
        ? (node.quasis[0]?.value.cooked ?? null)
        : stringText(node)
    if (written !== null) {
      if (written === "DELETE") found.method = true
      if (/\/voice-notes\/|\/call\/videos\/|\/feeds\//.test(written))
        found.record = true
    }
  })
  return found.method && found.record
}

/** Every mention of `CapacitorHttp` in `text`: an import, a member, a string. */
const nativeHttpUses = (path: string, text: string): Array<string> =>
  pluginUses(path, text, "CapacitorHttp", NATIVE_HTTP)

/** Every mention of the native plugin `plugin`, which only `owner` may name. */
function pluginUses(
  path: string,
  text: string,
  plugin: string,
  owner: string
): Array<string> {
  const found: Array<string> = []
  // oxc gives `{ CapacitorHttp }` (an import, an export, a shorthand) two
  // nodes at one place; the compiler's tree gave one.
  const seen = new Set<number>()
  const file = parse(path, text)
  walk(file, (node) => {
    // Capacitor's own is an export too, so any mention counts. The app's are
    // reached by name alone, and a type may share it (`HomeRoute`, a kind's).
    const named =
      plugin === "CapacitorHttp"
        ? ((node.type === "Identifier" || node.type === "JSXIdentifier") &&
            node.name === plugin) ||
          stringText(node)?.includes(plugin) === true
        : (node.type === "MemberExpression" &&
            !node.computed &&
            node.property.type === "Identifier" &&
            node.property.name === plugin) ||
          (node.type === "Property" &&
            node.key.type === "Identifier" &&
            node.key.name === plugin) ||
          stringText(node) === plugin
    if (named) {
      if (seen.has(node.start)) return
      seen.add(node.start)
      found.push(
        `${path}:${String(lineOf(text, node.start))} names ${plugin} outside ${owner} (LA22)`
      )
    }
  })
  return found
}

/** Is this import or re-export one that brings in only types? */
function typeOnly(
  node: ImportDeclaration | ExportNamedDeclaration | ExportAllDeclaration
): boolean {
  if (node.type !== "ImportDeclaration") return node.exportKind === "type"
  if (node.importKind === "type") return true
  // `import "x"` (and `import {} from "x"`) loads the module.
  const specifiers = node.specifiers
  return (
    specifiers.length > 0 &&
    specifiers.every(
      (specifier) =>
        specifier.type === "ImportSpecifier" && specifier.importKind === "type"
    )
  )
}

/**
 * The `src`-relative module a specifier names, however it is spelt (`@/`,
 * `./`, a trailing `/index` or extension); `null` for a package.
 */
function moduleOf(from: string, specifier: string): string | null {
  let path: string
  if (specifier.startsWith("@/")) path = specifier.slice(2)
  else if (specifier.startsWith(".")) {
    path = posix.join(posix.dirname(from), specifier)
  } else return null
  return path
    .replace(/\.[cm]?[jt]sx?$/, "")
    .replace(/\/+$/, "")
    .replace(/\/index$/, "")
}

/** Whether a string or template of the file starts with one of `SAID_PATHS`. */
function namesSaid(path: string, text: string): boolean {
  let names = false
  walk(parse(path, text), (node) => {
    if (node.type === "Literal" && typeof node.value === "string") {
      names ||= SAID_PATHS.test(node.value)
    } else if (node.type === "TemplateLiteral") {
      names ||= SAID_PATHS.test(node.quasis[0]?.value.raw ?? "")
    }
  })
  return names
}

/** Every value import, re-export or `import()` of a module `matches` names. */
function valueImportsOf(
  path: string,
  text: string,
  matches: (specifier: string) => boolean
): Array<string> {
  const found: Array<string> = []
  const file = parse(path, text)
  walk(file, (node) => {
    let specifier: Node | null = null
    if (
      (node.type === "ImportDeclaration" ||
        node.type === "ExportNamedDeclaration" ||
        node.type === "ExportAllDeclaration") &&
      !typeOnly(node)
    ) {
      specifier = node.source
    } else if (node.type === "ImportExpression") {
      specifier = node.source
    }
    const named = specifier === null ? null : stringText(specifier)
    if (named === null) return
    const module = moduleOf(path, named)
    if (module !== null && matches(module)) {
      found.push(`${path} imports ${named}`)
    }
  })
  return found
}

/**
 * Whether the file takes the link's index for anything but `LINK_NAMES`. It
 * doesn't see `import x = require()`, `import.meta.glob` or a `..` inside an
 * `@/` path, none of which this app reaches the link by.
 */
function holdsLink(path: string, text: string): boolean {
  const isIndex = (specifier: string | null): boolean => {
    const module = specifier === null ? null : moduleOf(path, specifier)
    return module === "lib/home-link" || module === "lib/home-link/index"
  }
  let holds = false
  walk(parse(path, text), (node) => {
    if (node.type === "ImportExpression") {
      holds ||= isIndex(stringText(node.source))
    } else if (
      (node.type === "ExportNamedDeclaration" ||
        node.type === "ExportAllDeclaration") &&
      node.source !== null
    ) {
      holds ||= !typeOnly(node) && isIndex(node.source.value)
    } else if (
      node.type === "ImportDeclaration" &&
      !typeOnly(node) &&
      isIndex(node.source.value)
    ) {
      holds ||= node.specifiers.some(
        (named) =>
          named.type !== "ImportSpecifier" ||
          (named.importKind !== "type" &&
            !(
              named.imported.type === "Identifier" &&
              LINK_NAMES.has(named.imported.name)
            ))
      )
    }
  })
  return holds
}

// The index alone: `native-http/no-answer` holds an error class, no request.
const isNativeHttp = (module: string): boolean =>
  module === "lib/device-backend/native-http"
const isHomeLink = (module: string): boolean =>
  module === "lib/home-link" || module.startsWith("lib/home-link/")

function isTestFile(path: string): boolean {
  return (
    /(^|\/)__tests__\//.test(path) ||
    /\.test\.[cm]?tsx?$/.test(path) ||
    path.startsWith("test-support/")
  )
}

function sourceFiles(dir = SRC): Array<string> {
  const out: Array<string> = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sourceFiles(full))
    else if (/\.[cm]?tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts"))
      out.push(relative(SRC, full))
  }
  return out
}

const parsed = new Map<string, ReturnType<typeof parseSource>>()
/** Each source parsed once, whichever checks read it. */
const parse = (path: string, text: string): ReturnType<typeof parseSource> => {
  const key = `${path}\0${text}`
  const tree = parsed.get(key) ?? parseSource(path, text)
  parsed.set(key, tree)
  return tree
}

function walk(node: Node, visit: (n: Node) => void): void {
  visit(node)
  forEachChild(node, (child) => walk(child, visit))
}

/** Every `createDataSource(...)` call in `text` whose text lacks `PUBLIC_READ`. */
function dataSourcesWithoutPublicRead(
  path: string,
  text: string
): Array<string> {
  const problems: Array<string> = []
  const file = parse(path, text)
  walk(file, (node) => {
    if (
      node.type === "CallExpression" &&
      node.callee.type === "Identifier" &&
      node.callee.name === "createDataSource" &&
      !text.slice(node.start, node.end).includes("PUBLIC_READ")
    ) {
      problems.push(
        `${path}:${String(lineOf(text, node.start))} createDataSource without PUBLIC_READ (LA4)`
      )
    }
  })
  return problems
}

const NETWORK_GLOBALS = new Set([
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
])

/** Every `oxlint-disable` (or `eslint-disable`, which Oxlint also honours) naming a restricted-network rule, with its line. */
function networkLintDisables(path: string, text: string): Array<string> {
  const problems: Array<string> = []
  text.split("\n").forEach((line, i) => {
    if (
      /(?:ox|es)lint-disable/.test(line) &&
      /no-restricted-(globals|properties)/.test(line)
    ) {
      problems.push(
        `${path}:${String(i + 1)} disables the network-global lint rule (LA1)`
      )
    }
  })
  return problems
}

/** Identifiers read as a network global in a file that is not a choke point. */
function networkGlobalUses(path: string, text: string): Array<string> {
  const problems: Array<string> = []
  const file = parse(path, text)
  walk(file, (node) => {
    if (
      (node.type === "CallExpression" || node.type === "NewExpression") &&
      node.callee.type === "Identifier" &&
      NETWORK_GLOBALS.has(node.callee.name)
    ) {
      problems.push(
        `${path}:${String(lineOf(text, node.start))} uses a network global outside a choke point (LA1)`
      )
    }
  })
  return problems
}

/**
 * LA2: where the transfer of device sessions to the account may be started.
 * Each name is called only from the files listed: the button's action,
 * through its hook, through the one function that copies; and the phone's
 * copy to its paired home, called only by the Home server block's (LA22),
 * with the read-back that decides what may leave the phone (`confirmHeld`).
 * The plan and the run are called by those two copies alone.
 */
const TRANSFER_CALLERS: Record<string, ReadonlyArray<string>> = {
  copySessionsTo: ["lib/home-link/sessions.ts"],
  confirmHeld: ["lib/home-link/sessions.ts"],
  useCopyDeviceSessions: ["components/settings/data-home-section.tsx"],
  copyDeviceSessionsAndRefresh: ["lib/tenant/hooks.ts"],
  copyDeviceSessions: ["lib/tenant/sessions-transfer/index.ts"],
  planTransfer: [
    "lib/tenant/sessions-transfer/index.ts",
    "lib/tenant/sessions-copy/index.ts",
  ],
  runTransfer: [
    "lib/tenant/sessions-transfer/index.ts",
    "lib/tenant/sessions-copy/index.ts",
  ],
}

function transferCalls(path: string, text: string): Array<string> {
  const found: Array<string> = []
  const file = parse(path, text)
  walk(file, (node) => {
    if (
      node.type === "CallExpression" &&
      node.callee.type === "Identifier" &&
      // Own keys only: `in` would match a call named `valueOf` or
      // `toString` to the object's prototype.
      Object.hasOwn(TRANSFER_CALLERS, node.callee.name)
    ) {
      found.push(node.callee.name)
    }
  })
  return found
}

function transferCallProblems(path: string, text: string): Array<string> {
  return transferCalls(path, text)
    .filter((name) => !(TRANSFER_CALLERS[name] ?? []).includes(path))
    .map(
      (name) =>
        `${path} calls ${name}, which only ${(TRANSFER_CALLERS[name] ?? []).join(" and ")} may (LA2)`
    )
}

describe("LA4: a corpus read carries no credentials", () => {
  it("passes PUBLIC_READ in every createDataSource call", () => {
    const problems = sourceFiles()
      .filter((f) => !isTestFile(f))
      .flatMap((f) =>
        dataSourcesWithoutPublicRead(f, readFileSync(join(SRC, f), "utf8"))
      )
    expect(problems).toEqual([])
  })

  it("still finds the data sources it is meant to guard", () => {
    const found = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /createDataSource\s*[<(]/.test(readFileSync(join(SRC, f), "utf8"))
      )
    expect(found.sort()).toEqual([
      "lib/testing-data/index.ts",
      "lib/topik-content/index.ts",
      "lib/web-surface/call/feed.ts",
      "lib/web-surface/hangul/vocab.ts",
    ])
  })
})

describe("LA1: only the choke points name a network global", () => {
  it("has no fetch, XMLHttpRequest, WebSocket or EventSource call outside them", () => {
    const problems = sourceFiles()
      .filter((f) => !isTestFile(f) && !NETWORK_EXEMPT.has(f))
      .flatMap((f) => networkGlobalUses(f, readFileSync(join(SRC, f), "utf8")))
    expect(problems).toEqual([])
  })

  it("has no oxlint-disable for the network-global rules", () => {
    const problems = sourceFiles()
      .filter((f) => !isTestFile(f))
      .flatMap((f) =>
        networkLintDisables(f, readFileSync(join(SRC, f), "utf8"))
      )
    expect(problems).toEqual([])
  })

  it("keeps the exemption list in oxlint.config.ts to the same files", () => {
    const config = readFileSync(join(SRC, "../oxlint.config.ts"), "utf8")
    // The `files` of every block that turns either network rule off.
    const blocks = [
      ...config.matchAll(/"no-restricted-(globals|properties)": "off"/g),
    ].map(({ index }) => {
      const before = config.slice(0, index)
      return before.slice(before.lastIndexOf("files: ["))
    })
    const listed = [
      ...new Set(
        blocks.flatMap((block) =>
          [...block.matchAll(/"(src\/lib\/[^"]+\.ts)"/g)].map((m) => m[1])
        )
      ),
    ]
    expect(listed.sort()).toEqual(
      [...NETWORK_EXEMPT].map((f) => `src/${f}`).sort()
    )
  })
})

describe("LA2: the transfer to the account starts from one button", () => {
  it("is called from nowhere but the places that own each step", () => {
    const problems = sourceFiles()
      .filter((f) => !isTestFile(f))
      .flatMap((f) =>
        transferCallProblems(f, readFileSync(join(SRC, f), "utf8"))
      )
    expect(problems).toEqual([])
  })

  it("still finds each of those calls where it is expected", () => {
    for (const [name, owners] of Object.entries(TRANSFER_CALLERS)) {
      for (const owner of owners) {
        const calls = transferCalls(
          owner,
          readFileSync(join(SRC, owner), "utf8")
        )
        expect(calls, `${owner} should call ${name}`).toContain(name)
      }
    }
  })

  it("is not started by a ceremony or the sessions backend", () => {
    for (const file of [
      "lib/auth/session.ts",
      "lib/auth/enter.ts",
      "lib/tenant/sessions-backend.ts",
    ]) {
      const text = readFileSync(join(SRC, file), "utf8")
      const imports = parse(file, text)
        .body.filter((node) => node.type === "ImportDeclaration")
        .map((node) => text.slice(node.source.start, node.source.end))
      expect(
        imports.filter((specifier) =>
          /sessions-(transfer|copy)/.test(specifier)
        ),
        file
      ).toEqual([])
    }
  })
})

describe("LA22: the pairing's key leaves the phone by one module", () => {
  const sources = sourceFiles().filter((f) => !isTestFile(f))
  const read = (f: string): string => readFileSync(join(SRC, f), "utf8")
  /** The link's own modules, and every module that imports one. */
  const reachesLink = (f: string): boolean =>
    f.startsWith("lib/home-link/") ||
    valueImportsOf(f, read(f), isHomeLink).length > 0

  it("names CapacitorHttp nowhere else", () => {
    const problems = sources
      .filter((f) => f !== NATIVE_HTTP)
      .flatMap((f) => nativeHttpUses(f, read(f)))
    expect(problems).toEqual([])
  })

  it("calls native-http only from the link", () => {
    expect(
      sources
        .filter((f) => !NATIVE_HTTP_CALLERS.has(f))
        .flatMap((f) => valueImportsOf(f, read(f), isNativeHttp))
    ).toEqual([])
  })

  it("starts a session's let-go only from the study list and the phone-full offer (LA23)", () => {
    // `useSessionLetGo` hands out a `start` with no confirm of its own: each
    // caller asks first, in its own words.
    const isLetGo = (module: string): boolean =>
      module === "components/sessions/device-let-go"
    expect(
      sources
        .filter((f) => valueImportsOf(f, read(f), isLetGo).length > 0)
        .sort()
    ).toEqual(LET_GO_CALLERS)
  })

  it("runs a let-go or the clear only from what asks first (LA23)", () => {
    const importers = (module: string): Array<string> =>
      sources
        .filter((f) => valueImportsOf(f, read(f), (m) => m === module).length)
        .sort()
    expect(importers("lib/home-link/study-let-go")).toEqual([
      "components/sessions/device-let-go.tsx",
      "components/settings/device-storage.tsx",
    ])
    expect(importers("lib/home-link/clear")).toEqual([
      "components/settings/device-section.tsx",
    ])
    expect(importers("lib/home-link/let-go")).toEqual([
      "lib/home-link/clear.ts",
      "lib/home-link/study-let-go.ts",
    ])
  })

  it("reads the pairing's key only for the link and its sockets", () => {
    expect(
      sources
        .filter(
          (f) =>
            valueImportsOf(f, read(f), (m) => m === "lib/home-link/credential")
              .length
        )
        .sort()
    ).toEqual(CREDENTIAL_READERS)
    const owner = "lib/home-link/credential.ts"
    const uses = (f: string): Array<string> =>
      pluginUses(f, read(f), "HomeCredential", owner)
    expect(sources.filter((f) => f !== owner).flatMap(uses)).toEqual([])
    expect(uses(owner).length).toBeGreaterThan(0)
  })

  it("opens a native connection only through HomeRoutes, for native-http and Clock's sensed records", () => {
    const owner = "lib/device-backend/native-http/route.ts"
    const uses = (f: string): Array<string> =>
      pluginUses(f, read(f), "HomeRoute", owner)
    expect(sources.filter((f) => f !== owner).flatMap(uses)).toEqual([])
    expect(uses(owner).length).toBeGreaterThan(0)
    // It takes any address and headers, so only the module that checks them
    // may call it.
    expect(
      sources.filter(
        (f) =>
          valueImportsOf(
            f,
            read(f),
            (m) => m === "lib/device-backend/native-http/route"
          ).length > 0
      )
    ).toEqual([NATIVE_HTTP])
    const java = readdirSync(JAVA, {
      recursive: true,
      encoding: "utf8",
    }).filter((f) => f.endsWith(".java"))
    // Without its comments, so a line commented out is a line gone.
    const code = (f: string): string =>
      readFileSync(join(JAVA, f), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "")
    const naming = (what: RegExp): Array<string> =>
      java.filter((f) => what.test(code(f))).sort()
    expect(naming(/openConnection\(|openStream\(|OkHttp|new Socket\(/)).toEqual(
      JAVA_CONNECTS
    )
    expect(naming(/HomeRoutes\.(?:route|send|exchange)\(/)).toEqual(JAVA_ROUTES)
    expect(naming(/HomeCredentialPlugin\.storedPairing\(/)).toEqual(JAVA_KEY)
    expect(code("HomeRoutes.java")).toContain(
      "connection.setInstanceFollowRedirects(false)"
    )
    expect(code("ClockOutbox.java")).toContain(
      'if (!base.startsWith("https://")) return;'
    )
  })

  it("runs the link's drain only from the lanes' wiring (LA15)", () => {
    const drains = (f: string): boolean => /\.drain\(/.test(read(f))
    expect(sources.filter((f) => reachesLink(f) && drains(f))).toEqual([
      "lib/home-link/lanes.ts",
    ])
  })

  it("asks whether home still knows this phone only from the standing watch, through the link's one GET of /auth/session (SIGNIN1)", () => {
    const checks = (f: string): boolean => /\.check\(\)/.test(read(f))
    expect(sources.filter((f) => reachesLink(f) && checks(f))).toEqual([
      "lib/home-link/standing.ts",
    ])
    expect(read("lib/home-link/runtime.ts")).toContain(
      'beside("GET", "/auth/session")'
    )
    const watchers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) => /from "@\/lib\/home-link\/standing"/.test(read(f)))
    expect(watchers).toEqual(["components/device-sign-in-mark.tsx"])
  })

  it("looks at home's own word only for whether home works with this build: one GET of /compat, without the credential, which only the marks' wiring asks (#2843)", () => {
    const looks = (f: string): boolean => /\.look\(/.test(read(f))
    expect(sources.filter((f) => reachesLink(f) && looks(f))).toEqual([
      COMPAT_READ,
    ])
    expect(read(COMPAT_READ)).toContain("homeLink().look(compatPath(needs))")
    expect(read(COMPAT_READ)).toContain("`/compat?needs=${String(needs)}`")
    const askers = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) =>
        /import \{[^}]*\} from "[^"]*compat-read(\.ts)?"/.test(read(f))
      )
    // The one ask lives in `serves-now` (RR24), which others read without
    // asking; only the marks' wiring makes it.
    expect(askers).toEqual(["lib/home-link/serves-now.ts"])
    const runners = sourceFiles()
      .filter((f) => !isTestFile(f) && f !== "lib/home-link/serves-now.ts")
      .filter((f) => /\bservesRun\(/.test(read(f)))
    expect(runners).toEqual(["lib/home-link/lanes.ts"])
  })

  it("still finds what it is meant to guard", () => {
    expect(
      nativeHttpUses(NATIVE_HTTP, read(NATIVE_HTTP)).length
    ).toBeGreaterThan(0)
    for (const caller of NATIVE_HTTP_CALLERS) {
      expect(valueImportsOf(caller, read(caller), isNativeHttp)).toHaveLength(1)
    }
    expect(sources.filter(reachesLink).length).toBeGreaterThan(0)
  })
})

describe("LA24: a reflection goes past home only in the ways listed", () => {
  const WWW = join(SRC, "..")

  /**
   * The files of `modules` the app's own lint config stops from importing
   * what they do, run as the app runs it over a tree of their own.
   */
  function stopped(modules: Readonly<Record<string, string>>): Array<string> {
    const root = mkdtempSync(join(tmpdir(), "la24-"))
    try {
      writeFileSync(
        join(root, "oxlint.config.ts"),
        `export { default } from ${JSON.stringify(join(WWW, "oxlint.config.ts"))}\n`
      )
      for (const [path, text] of Object.entries(modules)) {
        mkdirSync(dirname(join(root, path)), { recursive: true })
        writeFileSync(join(root, path), text)
      }
      const run = spawnSync(
        join(resolve(WWW, "../.."), "node_modules/.bin/oxlint"),
        ["--format", "json", "src"],
        { cwd: root, encoding: "utf8" }
      )
      const found: {
        readonly number_of_files: number
        readonly diagnostics: ReadonlyArray<{
          readonly code: string
          readonly filename: string
        }>
      } = JSON.parse(run.stdout)
      expect(found.number_of_files).toBe(Object.keys(modules).length)
      return [
        ...new Set(
          found.diagnostics
            .filter(({ code }) => code.includes("no-restricted-imports"))
            .map(({ filename }) => filename)
        ),
      ].sort()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }

  const READS = 'import { reflections } from "@/lib/session-reflection"\n'
  /** Each way past home, as a module opens it. */
  const WAYS: Readonly<Record<string, string>> = {
    sheet:
      'import { shareFiles } from "@/lib/share-files"\nshareFiles(reflections)\n',
    drive:
      'import { shareStudio } from "@/lib/journal-share"\nshareStudio(reflections)\n',
    clipboard:
      'import { copyText } from "@/lib/clipboard"\ncopyText(reflections)\n',
    download: "URL.createObjectURL(new Blob([String(reflections)]))\n",
    link: "window.open(`https://example.com/?q=${String(reflections)}`)\n",
    thirdParty:
      'import { createDataSource } from "@some-ui/fetch-kit"\ncreateDataSource(reflections)\n',
    mailbox:
      'import { exchangeJobs } from "@/lib/jobs/home"\nexchangeJobs(reflections)\n',
  }

  it("stops a reflection module from importing any way past home", () => {
    // A download or a link needs no import: LA24's falsifier holds those.
    const modules = Object.fromEntries(
      Object.entries(WAYS)
        .filter(([, opens]) => opens.startsWith("import"))
        .map(([way, opens]) => [
          `src/lib/session-reflection/${way}.ts`,
          `const reflections: Array<never> = []\n${opens}`,
        ])
    )
    expect(stopped(modules)).toEqual(Object.keys(modules).sort())
  })

  it("stops a new module that reads a reflection beside any way past home", () => {
    const modules = Object.fromEntries(
      Object.entries(WAYS).map(([way, opens]) => [
        `src/lib/new-${way}/index.ts`,
        READS + opens,
      ])
    )
    expect(stopped(modules)).toEqual(Object.keys(modules).sort())
  })

  it("stops one that only hands a reflection on, in the home link too, until it is listed", () => {
    const modules = {
      "src/lib/home-link/new-sender.ts": `${READS}void reflections\n`,
      "src/lib/new-reader/index.ts":
        'export { reflections } from "@/lib/session-reflection"\n',
      "src/lib/new-voice-reader/index.ts":
        'export * from "@/lib/reflection-voice"\n',
      "src/lib/new-drawer/index.ts":
        'export * from "@/components/reflection/reflect-panel"\n',
      "src/lib/new-exporter/index.ts": 'export * from "@/lib/agent-export"\n',
    }
    expect(stopped(modules)).toEqual(Object.keys(modules).sort())
  })

  it("stops a reflection module that imports a way past home, and passes the drain's own part", () => {
    const share = "src/lib/session-reflection/share.ts"
    const native = "src/components/reflection/native.ts"
    const third = "src/lib/reflection-voice/third.ts"
    expect(
      stopped({
        [share]: 'export { shareFiles } from "@/lib/share-files"\n',
        [native]: 'export { Share } from "@capacitor/share"\n',
        [third]: 'export { createDataSource } from "@some-ui/fetch-kit"\n',
        "src/lib/home-link/practice.ts": `${READS}void reflections\n`,
      })
    ).toEqual([native, share, third].sort())
  })

  it("hands what the owner said out of the home link only to the modules named", () => {
    const sources = sourceFiles().filter((f) => !isTestFile(f))
    const read = (f: string): string => readFileSync(join(SRC, f), "utf8")
    const imports = (f: string, held: (module: string) => boolean): boolean =>
      valueImportsOf(f, read(f), held).length > 0
    expect(
      sources
        .filter((f) => !f.startsWith("lib/home-link/"))
        .filter((f) => imports(f, (m) => SAID_IN_LINK.includes(m)))
        .sort()
    ).toEqual(SAID_READERS)
    // A module of the link that reads a reflection is one of those held;
    // `words` takes a sentence from the policy, never a reflection.
    expect(
      sources
        .filter((f) => f.startsWith("lib/home-link/"))
        .filter((f) =>
          imports(f, (m) =>
            /^lib\/(?:session-reflection|reflection-voice)/.test(m)
          )
        )
        .map((f) => f.replace(/\.ts$/, ""))
        .filter((m) => !SAID_IN_LINK.includes(m))
    ).toEqual(["lib/home-link/words"])
    // Nor may one pass on what another of them holds, unless it hands none on.
    expect(
      sources
        .filter((f) => f.startsWith("lib/home-link/"))
        .filter((f) => imports(f, (m) => SAID_IN_LINK.includes(m)))
        .map((f) => f.replace(/\.ts$/, ""))
        .filter((m) => !SAID_IN_LINK.includes(m))
        .sort()
    ).toEqual(SAID_KEPT_IN)
    // Nor may a new one ask home for it under a path of its own.
    expect(
      sources
        .filter((f) => f.startsWith("lib/home-link/"))
        .filter((f) => f !== "lib/home-link/kinds.ts")
        .filter((f) => namesSaid(f, read(f)))
        .map((f) => f.replace(/\.ts$/, ""))
        .filter((m) => !SAID_IN_LINK.includes(m) && !SAID_KEPT_IN.includes(m))
        .sort()
    ).toEqual(SAID_PATH_ONLY)
    expect(
      sources
        .filter((f) => !f.startsWith("lib/home-link/"))
        // The app's own page addresses, not home's.
        .filter((f) => f !== "routeTree.gen.ts")
        .filter((f) => namesSaid(f, read(f)))
    ).toEqual(SAID_PATH_OUTSIDE)
  })

  it("hands the link itself, which can ask home for anything, only to the modules named", () => {
    const sources = sourceFiles().filter((f) => !isTestFile(f))
    expect(
      sources
        .filter((f) => !f.startsWith("lib/home-link/"))
        .filter((f) => holdsLink(f, readFileSync(join(SRC, f), "utf8")))
        .sort()
    ).toEqual(LINK_HOLDERS)
    const read = (f: string): string => readFileSync(join(SRC, f), "utf8")
    expect(
      sources
        .filter((f) => !f.startsWith("lib/home-link/"))
        .filter(
          (f) =>
            valueImportsOf(f, read(f), (m) => m === "lib/home-link/lanes")
              .length > 0
        )
        .sort()
    ).toEqual(LANE_WIRERS)
    // Nor does a module of the link hand it on.
    expect(
      sources
        .filter((f) => f.startsWith("lib/home-link/"))
        .filter((f) => HANDS_LINK_ON.test(read(f)))
    ).toEqual([])
    for (const text of [
      'export { homeLink } from "./index"',
      "export { homeLink as link }",
      'export * from "./index"',
      "export const link = homeLink",
      "export const link = homeLink()",
      "export const link: () => HomeLink = homeLink",
    ]) {
      expect(HANDS_LINK_ON.test(text), text).toBe(true)
    }
  })

  it("sees each way a module can take the link", () => {
    const at = "lib/new-reader/index.ts"
    for (const text of [
      'import { homeLink } from "@/lib/home-link"',
      'import { homeLink as link, hostOf } from "@/lib/home-link"',
      'import * as home from "@/lib/home-link/index"',
      'export { homeLink } from "@/lib/home-link"',
      'export * from "../home-link"',
      'const home = await import("@/lib/home-link")',
    ]) {
      expect(holdsLink(at, text), text).toBe(true)
    }
    for (const text of [
      'import { hostOf, usePairing } from "@/lib/home-link"',
      'import type { HomeLink } from "@/lib/home-link"',
      'import { type HomeLink, pairing } from "@/lib/home-link"',
    ]) {
      expect(holdsLink(at, text), text).toBe(false)
    }
  })

  it("has no oxlint-disable of the import lists where they apply", () => {
    // `no-restricted-imports` holds A4 and the parent-relative ban too, so a
    // disable counts only in a file that holds or names a reflection.
    const reflects =
      /(?:session-reflection|reflection-voice|components\/reflection|agent-export)/
    const problems = sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) => {
        const text = readFileSync(join(SRC, f), "utf8")
        return (
          (reflects.test(f) || reflects.test(text)) &&
          text
            .split("\n")
            .some(
              (line) =>
                /(?:ox|es)lint-disable(?:-next-line|-line)?\s*(?:\*\/|--|$)/.test(
                  line
                ) ||
                (/(?:ox|es)lint-disable/.test(line) &&
                  line.includes("no-restricted-imports"))
            )
        )
      })
    expect(problems).toEqual([])
  })

  it("sends a reflection by the route home hands on from one module, the written ones', and the one-tap answers by one it hands nothing on from (C2928)", () => {
    const read = (f: string): string => readFileSync(join(SRC, f), "utf8")
    const naming = sourceFiles()
      .filter((f) => !isTestFile(f) && f !== "lib/home-link/kinds.ts")
      .filter((f) => /["`]\/routine\/reflections/.test(read(f)))
    const LOGS = "lib/home-link/logs-read.ts"
    expect(naming).toEqual([LOGS, "lib/home-link/reflections.ts"])
    // The other one only reads them back (HS5).
    expect(
      sendCalls(LOGS, read(LOGS)).filter(([method]) => method !== '"GET"')
    ).toEqual([])
    // The answers' own reader is called in the link by one module (a value
    // passed on another way is LA24's to review; `LOGS` alone reads them back,
    // NRB1), whose one path is
    // `/session-notes` (paulgsc/server docs/identity.md, invariant 43).
    const NOTES = "lib/home-link/session-notes.ts"
    const link = sourceFiles().filter(
      (f) => f.startsWith("lib/home-link/") && !isTestFile(f)
    )
    expect(link.filter((f) => /\banswerSets\b/.test(read(f)))).toEqual([NOTES])
    expect(
      link.filter(
        (f) =>
          f !== "lib/home-link/kinds.ts" &&
          /["`]\/session-notes\b/.test(read(f))
      )
    ).toEqual([LOGS, NOTES])
    expect(read(NOTES).match(/["`]\/[a-z][^"`$]*/g)).toEqual([
      // What stands there, read before a set is sent (NRB1).
      "`/session-notes/answers?after=",
      "`/session-notes/",
    ])
  })
})

describe("LA21: a socket to home opens from one runtime", () => {
  const sources = sourceFiles().filter((f) => !isTestFile(f))
  const read = (f: string): string => readFileSync(join(SRC, f), "utf8")
  const names = (f: string, name: string): boolean =>
    new RegExp(`\\b${name}\\b`).test(read(f))

  it("opens one only in the runtime, for Game day's feed and the watch, each wired from one place", () => {
    const outside = sources.filter((f) => f !== LIVE_SOCKET)
    expect(
      outside.filter((f) => f !== SOCKET_RUNTIME && names(f, "openLiveSocket"))
    ).toEqual([])
    expect(
      sources.filter(
        (f) =>
          f !== SOCKET_RUNTIME &&
          f !== "lib/home-link/live-pairing.ts" &&
          names(f, "livePairing")
      )
    ).toEqual([])
    expect(
      sources.filter((f) => names(f, "phoneSocket") && f !== SOCKET_RUNTIME)
    ).toEqual([LIVE_RUNTIME, MOVED_RUNTIME])
    expect(
      sources.filter(
        (f) => names(f, "createMoved") && !f.startsWith("test-support/")
      )
    ).toEqual([MOVED_RUNTIME])
    expect(
      sources.filter(
        (f) =>
          f !== LIVE_RUNTIME &&
          !LIVE_FEED_CALLERS.includes(f) &&
          names(f, "gameDayFeed")
      )
    ).toEqual([])
  })

  it("still finds what it is meant to guard", () => {
    expect(
      networkGlobalUses(LIVE_SOCKET, read(LIVE_SOCKET)).length
    ).toBeGreaterThan(0)
    expect(names(SOCKET_RUNTIME, "openLiveSocket")).toBe(true)
    expect(names(SOCKET_RUNTIME, "livePairing")).toBe(true)
    for (const caller of LIVE_FEED_CALLERS) {
      expect(names(caller, "gameDayFeed")).toBe(true)
    }
  })
})

describe("the checks themselves", () => {
  it("flags a data source with no PUBLIC_READ, in any call shape", () => {
    expect(
      dataSourcesWithoutPublicRead(
        "x.ts",
        'const a = createDataSource<string, unknown>(url, { mode: "static" })'
      )
    ).toHaveLength(1)
    expect(
      dataSourcesWithoutPublicRead(
        "x.ts",
        "const a = createDataSource(url, { fetchOptions: { ...PUBLIC_READ } })"
      )
    ).toEqual([])
  })

  it("flags a bare network global call and a construct, not a type or a string", () => {
    expect(
      networkGlobalUses(
        "x.ts",
        'void fetch("/a"); new WebSocket("ws://b"); new EventSource("/c")'
      )
    ).toHaveLength(3)
    expect(
      networkGlobalUses(
        "x.ts",
        'type F = typeof fetch; const s = "fetch("; // fetch("/x")'
      )
    ).toEqual([])
  })

  it("flags a transfer started from anywhere but its owner", () => {
    expect(
      transferCallProblems("lib/auth/session.ts", "void copyDeviceSessions()")
    ).toHaveLength(1)
    expect(
      transferCallProblems(
        "lib/tenant/sessions-transfer/index.ts",
        "await copyDeviceSessions()"
      )
    ).toEqual([])
    expect(
      transferCallProblems("x.ts", "const copy = copyDeviceSessions")
    ).toEqual([])
  })

  it("flags CapacitorHttp however it is reached, and a value import of the guarded modules", () => {
    expect(
      nativeHttpUses(
        "x.ts",
        'import { Capacitor } from "@capacitor/core"; Capacitor.Plugins.CapacitorHttp; Capacitor.Plugins["CapacitorHttp"]'
      )
    ).toHaveLength(2)
    expect(
      pluginUses(
        "x.ts",
        'Capacitor.Plugins.HomeCredential.read(); const said = "HomeCredential was lost"',
        "HomeCredential",
        "y.ts"
      )
    ).toHaveLength(1)
    expect(
      valueImportsOf(
        "x.ts",
        'import { homeLink } from "@/lib/home-link"; export { syncLessonsFrom } from "@/lib/home-link/sync"; void import("@/lib/home-link/runtime")',
        isHomeLink
      )
    ).toHaveLength(3)
    expect(
      valueImportsOf(
        "lib/device-backend/x.ts",
        'import { homeRequest } from "./native-http"; export * from "@/lib/device-backend/native-http/index.ts"; void import("./native-http/")',
        isNativeHttp
      )
    ).toHaveLength(3)
    expect(
      valueImportsOf(
        "lib/x.ts",
        'import { homeLink } from "./home-link"',
        isHomeLink
      )
    ).toHaveLength(1)
    expect(
      valueImportsOf(
        "x.ts",
        'import type { HomeCall } from "@/lib/device-backend/native-http"; import { type HomeAnswer } from "@/lib/device-backend/native-http"; import { x } from "@/lib/device-backend/native-http-other"',
        isNativeHttp
      )
    ).toEqual([])
  })

  it("finds every send, by name or as a member, with what it sends", () => {
    expect(
      sendCalls(
        "x.ts",
        'void send("GET", "/routine/files"); void link.send("PUT", path, body); void sender("GET", "/x")'
      )
    ).toEqual([
      ['"GET"', '"/routine/files"'],
      ['"PUT"', "path", "body"],
    ])
  })

  it("flags an oxlint-disable of the rule and nothing else", () => {
    expect(
      networkLintDisables(
        "x.ts",
        "// oxlint-disable-next-line no-restricted-globals\nfetch(x)"
      )
    ).toHaveLength(1)
    expect(
      networkLintDisables("x.ts", "// oxlint-disable-next-line no-console")
    ).toEqual([])
  })
})

describe("LA19 (MD5): only My data deletes a record on home", () => {
  const sources = sourceFiles().filter((f) => !isTestFile(f))
  const read = (f: string): string => readFileSync(join(SRC, f), "utf8")

  it("sends a DELETE to home from delete-note alone, a note's or a feed episode's step, but for an item of Korean's shelf", () => {
    const deleting = sources.filter(
      (f) => deleteRisks(f, read(f)).deletes.length > 0
    )
    expect([...deleting].sort()).toEqual([DELETE_SEND, REMOVAL_SEND].sort())
    // The shelf's: one item the owner removed by hand, and who may say so.
    expect(
      sendCalls(REMOVAL_SEND, read(REMOVAL_SEND)).filter(
        ([method]) => method === '"DELETE"'
      )
    ).toEqual([
      ['"DELETE"', "`/shelf/topik/${encodeURIComponent(removal.key)}`"],
    ])
    const isRemovals = (module: string): boolean =>
      module === "lib/home-link/shelf-removals"
    expect(
      sources.filter(
        (f) =>
          /\bnoteRemoved\b/.test(read(f)) &&
          valueImportsOf(f, read(f), isRemovals).length > 0
      )
    ).toEqual(["lib/shelf-home/index.ts"])
    // One call there makes a removal, in the shelf's `remove`.
    expect(
      read("lib/shelf-home/index.ts").match(/\bnoteRemoved\(/g)
    ).toHaveLength(1)
    expect(sendCalls(DELETE_SEND, read(DELETE_SEND))).toEqual(DELETE_SENDS)
    expect(read(DELETE_SEND)).toContain(
      "return `/feeds/${feed}/videos/${encodeURIComponent(key)}/${step}`"
    )
  })

  it("sends a method not written where it is sent only from the five callers that can't be a DELETE of a record", () => {
    expect(
      sources.filter((f) => deleteRisks(f, read(f)).variable.length > 0).sort()
    ).toEqual([...VARIABLE_METHOD_SENDS].sort())
    expect(
      deleteRisks("lib/jobs/home.ts", read("lib/jobs/home.ts")).variable
    ).toEqual([["filing.method", '"/jobs/notice"', "noticeBody(filing)"]])
    expect(read("lib/home-link/sessions.ts")).toContain(
      'if (method !== "GET" && method !== "POST" && method !== "PATCH")'
    )
    expect(read("lib/home-link/shelf.ts")).toContain('method: "GET" | "PUT",')
    expect(deleteRisks(IDEA_READS, read(IDEA_READS)).variable).toEqual([
      ['ask.listed ? "PUT" : "DELETE"', "path"],
    ])
    expect(read(IDEA_READS)).toContain(
      "return `/idea-lists/${ask.list}/${encodeText(ask.name)}`"
    )
  })

  it("names a DELETE beside a voice-notes, call videos or feeds path nowhere but delete-note", () => {
    // The home-owned kinds' table (HS1, #4050) names every route home
    // serves, these among them, as data: it imports types alone and sends
    // nothing.
    const table = "lib/home-link/kinds.ts"
    expect(read(table)).not.toMatch(/^import (?!type )/m)
    expect(
      sources
        .filter((f) => f !== table)
        .filter((f) => namesRecordDelete(f, read(f)))
    ).toEqual([DELETE_SEND])
  })

  it("is imported by My data alone, which hands each delete runtime its one port", () => {
    const isDelete = (module: string): boolean =>
      module === "lib/home-link/delete-note"
    expect(
      sources.filter((f) => valueImportsOf(f, read(f), isDelete).length > 0)
    ).toEqual([DELETE_WIRING])
    const wiring = read(DELETE_WIRING)
    expect(wiring.match(/\bdeleteNotes\b/g)).toHaveLength(2)
    expect(wiring).toMatch(/createDeleting\(\{\s*deleteNotes,/)
    expect(wiring.match(/\bdeleteCallStep\b/g)).toHaveLength(2)
    expect(wiring).toMatch(/createCallDeleting\(\{\s*deleteCallStep,/)
    // Each runtime calls its port once, in its run.
    expect(read(DELETE_RUNTIME).match(/ports\.deleteNotes\(/g)).toHaveLength(1)
    expect(
      read(CALL_DELETE_RUNTIME).match(/ports\.deleteCallStep\(/g)
    ).toHaveLength(1)
    expect(
      sources
        .filter((f) => f !== DELETE_RUNTIME)
        .filter((f) => /\.deleteNotes\(/.test(read(f)))
    ).toEqual([])
    expect(
      sources
        .filter((f) => f !== CALL_DELETE_RUNTIME)
        .filter((f) => /\.deleteCallStep\(/.test(read(f)))
    ).toEqual([])
  })

  it("flags a second sender, a variable method and a hidden record delete", () => {
    expect(
      deleteRisks("x.ts", 'void send("DELETE", `/voice-notes/${id}`)').deletes
    ).toHaveLength(1)
    expect(
      deleteRisks("x.ts", "void send(how, path); void homeLink().send(run)")
        .variable
    ).toEqual([["how", "path"]])
    expect(
      deleteRisks("x.ts", "void send(`${how}`, path)").variable
    ).toHaveLength(1)
    expect(
      namesRecordDelete(
        "x.ts",
        'void request(`/voice-notes/${id}`, { method: "DELETE" })'
      )
    ).toBe(true)
    expect(
      namesRecordDelete(
        "x.ts",
        '// "DELETE" /voice-notes/x\nvoid get("/voice-notes/kept")'
      )
    ).toBe(false)
    expect(
      namesRecordDelete(
        "x.ts",
        'void request(`/call/videos/${from}/rest`, { method: "DELETE" })'
      )
    ).toBe(true)
    expect(
      namesRecordDelete(
        "x.ts",
        'void request(`/feeds/${feed}/videos/${key}/rest`, { method: "DELETE" })'
      )
    ).toBe(true)
  })
})

describe("LA13: what copies a voice note for home", () => {
  /** Each non-test file whose text matches `pattern`. */
  const using = (pattern: RegExp): Array<string> =>
    sourceFiles()
      .filter((f) => !isTestFile(f))
      .filter((f) => pattern.test(readFileSync(join(SRC, f), "utf8")))
      .sort()

  it("reaches the copies' store only from the voice lane, and copies only in voice-copy", () => {
    expect(using(/from "@\/lib\/voice-home"/)).toEqual([
      // Reads what home holds, and copies and sends nothing (OHS1).
      "lib/home-link/home-sound.ts",
      // Counts what waits, for the phone's report (#4345).
      "lib/home-link/running-counts.ts",
      // Reads what home has no sound for, before it is asked for one (VO5).
      "lib/home-link/still-on-home.ts",
      "lib/home-link/voice-copy.ts",
      "lib/home-link/voice-held.ts",
      "lib/home-link/voice-let-go.ts",
      "lib/home-link/voice-marks-owed.ts",
      "lib/home-link/voice-run.ts",
      "lib/home-link/voice-watch.ts",
      "lib/home-link/voice.ts",
    ])
    expect(
      using(/\.copy\(/).filter((f) => f.startsWith("lib/home-link/"))
    ).toEqual(["lib/home-link/voice-copy.ts"])
  })

  it("starts the watch only from the lane's hook, and reads scene notes for home only there", () => {
    expect(using(/watchVoiceNotes\(/)).toEqual([
      "lib/home-link/voice-watch.ts",
      "lib/home-link/voice.ts",
    ])
    // `\s*`: a call chain prettier breaks still reads them.
    expect(using(/sceneNotes\s*\./)).toEqual([
      "lib/home-link/voice-candidates.ts",
    ])
  })

  // The split of voice-copy (C1660) exported what was private to it. Each
  // name is pinned to every non-test file whose text holds it at all, its
  // definer and comments included, so a re-export, a namespace import, a
  // dynamic import or a new path to it shows up as a new file here (LA13).
  it.each([
    [
      "copySoon",
      [
        "lib/home-link/voice-copy.ts",
        "lib/home-link/voice-run.ts",
        "lib/home-link/voice-watch.ts",
      ],
    ],
    [
      "copyRunning",
      ["lib/home-link/voice-copy.ts", "lib/home-link/voice-run.ts"],
    ],
    [
      "readStores",
      ["lib/home-link/voice-candidates.ts", "lib/home-link/voice-copy.ts"],
    ],
    [
      "oweMarks",
      [
        "lib/home-link/voice-copy.ts",
        "lib/home-link/voice-let-go.ts",
        "lib/home-link/voice-marks-owed.ts",
        "lib/voice-marks/index.ts",
      ],
    ],
    [
      "settleMarks",
      [
        "lib/home-link/voice-copy.ts",
        "lib/home-link/voice-marks-owed.ts",
        "lib/voice-home/model.ts",
      ],
    ],
    [
      "marksSendable",
      ["lib/home-link/voice-marks-owed.ts", "lib/home-link/voice-run.ts"],
    ],
    [
      "letGoHeld",
      [
        "lib/home-link/drain.ts",
        "lib/home-link/practice.ts",
        "lib/home-link/voice-let-go.ts",
        "lib/home-link/voice-watch.ts",
      ],
    ],
  ])("names %s only where the voice lane does today", (name, files) => {
    expect(using(new RegExp(String.raw`\b${name}\b`))).toEqual(files)
  })

  it("keeps which notes the stores list as set aside inside the marks owed", () => {
    expect(
      readFileSync(join(SRC, "lib/home-link/voice-marks-owed.ts"), "utf8")
    ).not.toMatch(/export function standingsRead/)
    expect(using(/\bstandingsRead\b/)).toEqual([
      "lib/home-link/voice-marks-owed.ts",
    ])
  })
})
