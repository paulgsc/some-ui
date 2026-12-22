import type {
  HomeSessionFile,
  HomeSessionFiles,
} from "@leetype/lib/leetype/home-files"
import { sessionFileName } from "@leetype/lib/leetype/home-files"
import type { Keeps, KeepsReport } from "@leetype/lib/leetype/home-files/keeps"
import {
  asking,
  ended,
  gettingOf,
  letGo,
  reportOf,
  stoppedAt,
} from "@leetype/lib/leetype/home-files/keeps"
import { HOME_FILES_WORDS } from "@leetype/lib/leetype/home-files/words"
import type { SessionFileFinding } from "@leetype/lib/leetype/session-file"
import { lintSessionFile } from "@leetype/lib/leetype/session-file"
import type { SessionFile } from "@leetype/types/session-file"
import { SessionFileSchema } from "@leetype/types/session-file"
import type { HomeRead } from "@some-ui/core-utils"
import { assertNever, canonicalJson, jsonOf } from "@some-ui/core-utils"
import type { PickedFileState } from "@some-ui/intent-kit"
import { PickedFileRuntime } from "@some-ui/intent-kit"
import type { ManyRun, Refusal } from "@some-ui/shared"
import { toPage } from "@some-ui/shared"

/**
 * Pulling a session file onto the phone (canon v1.2, Rem. 11.7): an agent
 * writes it to Drive's LeetType/sessions (the Drive SOP) or leaves it on home
 * (`lib/leetype/home-files`), the person picks it through the system picker
 * or keeps it from home's list, and the phone keeps it in its content store.
 *
 * A file that does not parse is refused with the schema's message; the
 * content lint's findings (Rem. 10.3) are shown and never refuse it, since
 * they are the author's to fix and the session still plays.
 *
 * A file's name, less `.json`, is its identity: the session log names it in
 * every event (`session-log/model.ts`), so a store never lets a different
 * file take a name it holds. The Drive SOP has agents put a fix up under a
 * new name, and the old one stays.
 *
 * The copy on Drive or on home is kept forever, so the phone's is one more
 * read of it. Letting the phone's copy go is
 * for the session shell (#1921), which knows which files the log still
 * waits on.
 */

export type HeldSessionFile = {
  readonly name: string
  readonly title: string
  readonly oneLine: string
  readonly pickedAt: string
}

/**
 * `"already-held"`: these exact bytes, under this name. `"name-taken"`: other
 * bytes under this name, refused. `"full"`: the phone's storage budget
 * refused the write.
 */
export type KeepOutcome = "kept" | "already-held" | "name-taken" | "full"

/**
 * Where the phone keeps the session files picked (`apps/www`: the device
 * backend's content store). `body` is the file's text, kept verbatim.
 */
export type SessionFileStore = {
  readonly list: () => Promise<ReadonlyArray<HeldSessionFile>>
  readonly keep: (
    file: Omit<HeldSessionFile, "pickedAt"> & { readonly body: string },
    at: Date
  ) => Promise<KeepOutcome>
  readonly read: (name: string) => Promise<string | null>
}

export type SessionFileIntake =
  | {
      readonly ok: true
      readonly name: string
      readonly file: SessionFile
      readonly findings: ReadonlyArray<SessionFileFinding>
    }
  | { readonly ok: false; readonly reason: string }

/** How many of the schema's issues a refusal names. */
const ISSUES_SHOWN = 3

/** Parses and lints a picked file; nothing here keeps it. */
export function intakeSessionFile(
  fileName: string,
  text: string
): SessionFileIntake {
  const name = sessionFileName(fileName)
  if (name === "") {
    return { ok: false, reason: "That file has no name to keep it under." }
  }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return {
      ok: false,
      reason: `${name} isn't a session file: it isn't JSON.`,
    }
  }
  const parsed = SessionFileSchema.safeParse(json)
  if (!parsed.success) {
    const issues = parsed.error.issues
    const shown = issues
      .slice(0, ISSUES_SHOWN)
      .map((issue) =>
        issue.path.length > 0
          ? `${issue.path.join(".")}: ${issue.message}`
          : issue.message
      )
    const more = issues.length - shown.length
    return {
      ok: false,
      reason: `${name} isn't a session file. ${shown.join("; ")}${
        more > 0 ? `; and ${String(more)} more` : ""
      }.`,
    }
  }
  return {
    ok: true,
    name,
    file: parsed.data,
    findings: lintSessionFile(parsed.data),
  }
}

type HeldState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly files: ReadonlyArray<HeldSessionFile> }
  | { readonly kind: "failed"; readonly summary: string }

export type PickState =
  | { readonly kind: "idle" }
  | { readonly kind: "reading" }
  | { readonly kind: "keeping"; readonly name: string }
  | { readonly kind: "opening"; readonly name: string }
  | { readonly kind: "refused"; readonly reason: string }
  /** No room on this phone for the file, and the key to making some (KEY1). */
  | { readonly kind: "full"; readonly refusal: Refusal }
  | {
      readonly kind: "kept"
      readonly name: string
      readonly title: string
      readonly already: boolean
      readonly findings: ReadonlyArray<SessionFileFinding>
    }

/** How a keep ends: the file held, or why it isn't. */
export type KeptState = Extract<
  PickState,
  { kind: "kept" | "refused" | "full" }
>

/** How a keep from home ends: `last` when the next would end the same way. */
type Kept = KeptState & { readonly last?: boolean }

/**
 * What home holds, as last asked by a tap: `files` is null until a first
 * list came, and stays through an ask that brought none.
 */
export type HomeList =
  | { readonly kind: "unasked" }
  | {
      readonly kind: "asking"
      readonly files: ReadonlyArray<HomeSessionFile> | null
    }
  | {
      readonly kind: "listed"
      readonly files: ReadonlyArray<HomeSessionFile>
    }
  | {
      readonly kind: "unlisted"
      readonly why: Exclude<HomeRead<never>["kind"], "read">
      readonly files: ReadonlyArray<HomeSessionFile> | null
    }

/**
 * Home's files being kept, said apart from a pick, so neither hides or stops
 * the other: those tapped and still on their way, and once none is, what all
 * of them came to. `seq` tells one report from the next, when both say the
 * same.
 */
export type HomeKeeping = {
  readonly getting: ReadonlyArray<HomeSessionFile>
  readonly report: ({ readonly seq: number } & KeepsReport) | null
}

export type SessionFilePickSnapshot = {
  readonly held: HeldState
  readonly pick: PickState
  readonly home: HomeList
  readonly keeping: HomeKeeping
}

/** The file as the platform's picker hands it over. */
export type PickedSessionFile = Pick<File, "name" | "size" | "text">

const couldNotKeep = (name: string): string =>
  `Couldn't keep ${name} on this phone. Try again.`
const COULD_NOT_LIST = "Couldn't read the session files on this phone."
const COULD_NOT_OPEN = "Couldn't open that session on this phone. Try again."

/** A held file, opened to play. */
export type OpenedSessionFile = {
  readonly name: string
  readonly file: SessionFile
}

/** The name a fix of `name` goes up under (the Drive SOP's `-r<n>`). */
function nextRevision(name: string): string {
  const match = /^(.*)-r(\d+)$/.exec(name)
  return match
    ? `${match[1] ?? ""}-r${String(Number(match[2]) + 1)}`
    : `${name}-r2`
}

/** A file this phone has no room for: its key is what fills the phone. */
const FULL = toPage(
  "This phone is full: free some space, then try again.",
  "phoneStorage"
)

/** What the card shows once a keep of `file`, picked as `name`, came to. */
function pickOf(
  outcome: KeepOutcome,
  name: string,
  title: string,
  findings: ReadonlyArray<SessionFileFinding>
): KeptState {
  switch (outcome) {
    case "name-taken": {
      return {
        kind: "refused",
        reason: `This phone already holds a different file named ${name}. A fix goes up under a new name, such as ${nextRevision(name)}.`,
      }
    }
    case "full": {
      return { kind: "full", refusal: FULL }
    }
    case "kept":
    case "already-held": {
      return {
        kind: "kept",
        name,
        title,
        already: outcome === "already-held",
        findings,
      }
    }
    default: {
      return assertNever(outcome)
    }
  }
}

/**
 * The picker card's coordinator: one read in flight (`PickedFileRuntime`),
 * then its keep, and the list of held files read again whenever a keep
 * lands. A keep is never abandoned once sent, so a newer pick does not stop
 * an earlier write; `turn` only decides whose outcome the card shows,
 * `listTurn` which list and `homeTurn` which of home's.
 *
 * Home is asked only by a tap: `look` for its list, `keepFromHome` and
 * `keepManyFromHome` for the files the person chose. Every keep from home
 * waits for the one before it, so none of them stops another.
 */
export class SessionFilePickRuntime {
  private snapshot: SessionFilePickSnapshot = {
    held: { kind: "loading" },
    pick: { kind: "idle" },
    home: { kind: "unasked" },
    keeping: { getting: [], report: null },
  }
  private readonly listeners = new Set<() => void>()
  private turn = 0
  private listTurn = 0
  private homeTurn = 0
  /** The keeps from home under way, each after the one before. */
  private getting: Promise<unknown> = Promise.resolve()
  private keeps: Keeps = []
  /** The files tapped on their own and still to come, by name. */
  private readonly tapped = new Set<string>()
  private reports = 0
  private stopReading: (() => void) | null = null
  private stopped = false

  constructor(
    private readonly store: SessionFileStore,
    private readonly now: () => Date = () => new Date(),
    private readonly reader: PickedFileRuntime = new PickedFileRuntime(),
    private readonly home: HomeSessionFiles | null = null
  ) {}

  getSnapshot = (): SessionFilePickSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Reads the held list. */
  start = (): void => {
    this.stopped = false
    const turn = ++this.listTurn
    this.store.list().then(
      (files) => {
        if (turn === this.listTurn) this.set({ held: { kind: "ready", files } })
      },
      () => {
        if (turn === this.listTurn) {
          this.set({ held: { kind: "failed", summary: COULD_NOT_LIST } })
        }
      }
    )
  }

  pick = (file: PickedSessionFile): void => {
    const turn = ++this.turn
    this.stopReading?.()
    // The reader's own failures (too large, unreadable, too slow) refuse.
    this.stopReading = this.reader.subscribe(() => {
      const state: PickedFileState = this.reader.getSnapshot()
      if (turn === this.turn && state.kind === "failed") {
        this.set({ pick: { kind: "refused", reason: state.summary } })
      }
    })
    this.set({ pick: { kind: "reading" } })
    this.reader.open(file, (text) => {
      if (turn === this.turn)
        void this.show(turn, this.keep(turn, file.name, text))
    })
  }

  /**
   * Not now while a picked file is read (WT1, #3972 row 17): the read is
   * let go and the card goes back to where it was. A keep is never let go.
   */
  letGoPick = (): void => {
    if (this.snapshot.pick.kind !== "reading") return
    this.turn += 1
    this.stopReading?.()
    this.stopReading = null
    this.reader.letGo()
    this.set({ pick: { kind: "idle" } })
  }

  /**
   * The person left: nothing in flight changes the card. Home's files they
   * asked to keep still come, and are on the phone when they are back.
   */
  cancel = (): void => {
    this.stopped = true
    this.turn += 1
    this.listTurn += 1
    this.homeTurn += 1
    this.stopReading?.()
    this.stopReading = null
    this.reader.cancel()
  }

  /** Opens a held file to play; `onOpen` gets it if it is still the latest. */
  open = (name: string, onOpen: (opened: OpenedSessionFile) => void): void => {
    const turn = ++this.turn
    this.set({ pick: { kind: "opening", name } })
    this.store.read(name).then(
      (body) => {
        if (turn !== this.turn) return
        const intake =
          body === null ? null : intakeSessionFile(`${name}.json`, body)
        if (intake?.ok !== true) {
          this.set({
            pick: { kind: "refused", reason: intake?.reason ?? COULD_NOT_OPEN },
          })
          return
        }
        this.set({ pick: { kind: "idle" } })
        onOpen({ name, file: intake.file })
      },
      () => {
        if (turn === this.turn) {
          this.set({ pick: { kind: "refused", reason: COULD_NOT_OPEN } })
        }
      }
    )
  }

  /** Asks home what it holds; one ask at a time. */
  look = (): void => {
    const { home } = this.snapshot
    if (this.home === null || home.kind === "asking") return
    const files = home.kind === "unasked" ? null : home.files
    const turn = ++this.homeTurn
    this.set({ home: { kind: "asking", files } })
    void this.home
      .list(() => turn === this.homeTurn)
      .then((read) => {
        if (turn !== this.homeTurn) return
        this.set({
          home:
            read.kind === "read"
              ? { kind: "listed", files: read.value }
              : { kind: "unlisted", why: read.kind, files },
        })
      })
  }

  /** Stop waiting on home's list: what was listed before it stays. */
  letGoLook = (): void => {
    const { home } = this.snapshot
    if (home.kind !== "asking") return
    this.homeTurn += 1
    this.set({
      home:
        home.files === null
          ? { kind: "unasked" }
          : { kind: "listed", files: home.files },
    })
  }

  /** Keeps one of home's files on the phone, after those asked for before it. */
  keepFromHome = (file: HomeSessionFile): void => {
    this.tapped.add(file.name)
    const { keeps, added } = asking(this.keeps, [file], false)
    this.setKeeps(keeps)
    void this.getInTurn(added)
  }

  /** Not now while tapped files come: none still to come from home is kept. */
  letGoKeeping = (): void => {
    this.tapped.clear()
    this.setKeeps(letGo(this.keeps))
  }

  /**
   * Keeps each of home's files named, in turn, and answers how many the
   * phone now holds. One that could not come for a reason the next would
   * meet too (no answer, no room) ends it there, and so does `goesOn` saying
   * no (the list's Stop, C2693), after the one in hand.
   */
  keepManyFromHome: ManyRun = (names, goesOn): Promise<number> => {
    const { home } = this.snapshot
    const listed = home.kind === "unasked" ? null : home.files
    const { keeps, added } = asking(
      this.keeps,
      (listed ?? []).filter((file) => names.includes(file.name)),
      true
    )
    this.setKeeps(keeps)
    return this.getInTurn(added, goesOn)
  }

  /** Gets each of `added`, once every keep asked for before has ended. */
  private getInTurn(
    added: Keeps,
    goesOn: () => boolean = () => true
  ): Promise<number> {
    const run = async (): Promise<number> => {
      let kept = 0
      let over = false
      for (const keep of added) {
        if (!goesOn()) {
          // Not asked for, so none "wasn't kept": the list says they are as
          // before. One also tapped on its own still comes.
          const stopped = stoppedAt(this.keeps, added, this.tapped)
          this.setKeeps(stopped.keeps)
          void this.getInTurn(stopped.added)
          break
        }
        const wanted = (): boolean => this.keeps.includes(keep)
        if (!wanted()) continue
        const end: Kept | { readonly kind: "skipped" } = over
          ? { kind: "skipped" }
          : await this.oneFromHome(keep.file, wanted)
        if (end.kind === "kept") kept += 1
        // Let go, or taken over, while it came: its end is no longer counted.
        if (!wanted()) continue
        over ||=
          end.kind === "full" || (end.kind === "refused" && end.last === true)
        this.tapped.delete(keep.file.name)
        this.setKeeps(ended(this.keeps, keep, end))
      }
      return kept
    }
    const ran = this.getting.then(run, run)
    this.getting = ran
    return ran
  }

  private setKeeps(keeps: Keeps): void {
    this.keeps = keeps
    const report = reportOf(keeps)
    if (report !== null) this.reports += 1
    this.set({
      keeping: {
        getting: gettingOf(keeps),
        report: report === null ? null : { seq: this.reports, ...report },
      },
    })
  }

  /**
   * One of home's files asked for and kept: what it came to, with whether a
   * refusal is the `last` to ask for, since the next would meet it too. One
   * no longer `wanted` once it came isn't kept.
   */
  private async oneFromHome(
    file: HomeSessionFile,
    wanted: () => boolean
  ): Promise<Kept> {
    const read = (await this.home?.read(file.name, wanted)) ?? {
      kind: "unpaired" as const,
    }
    if (read.kind === "read" && wanted()) {
      return this.keep(null, file.name, read.value)
    }
    const why = read.kind === "read" ? "busy" : read.kind
    return {
      kind: "refused",
      reason: HOME_FILES_WORDS.notRead[why](file.title),
      last: why !== "gone",
    }
  }

  /** Shows what a keep came to, if it is still the latest. */
  private async show(turn: number, ended: Promise<KeptState>): Promise<void> {
    const pick = await ended
    if (turn === this.turn) this.set({ pick })
  }

  /** Parses `text` and keeps it, saying so while `turn` is the card's. */
  private async keep(
    turn: number | null,
    fileName: string,
    text: string
  ): Promise<KeptState> {
    const intake = intakeSessionFile(fileName, text)
    if (!intake.ok) return { kind: "refused", reason: intake.reason }
    const { name, file, findings } = intake
    if (turn === this.turn) this.set({ pick: { kind: "keeping", name } })
    try {
      const outcome = await this.store.keep(
        { name, title: file.title, oneLine: file.oneLine, body: text },
        this.now()
      )
      if (outcome === "kept" && !this.stopped) this.start()
      const same = outcome === "name-taken" && (await this.holds(name, text))
      return pickOf(same ? "already-held" : outcome, name, file.title, findings)
    } catch {
      return { kind: "refused", reason: couldNotKeep(name) }
    }
  }

  /**
   * The phone holds this very session as `name`, laid out otherwise: home's
   * copy and Drive's of one file can differ in layout, never in what they say.
   */
  private async holds(name: string, text: string): Promise<boolean> {
    const body = await this.store.read(name)
    return (
      body !== null &&
      canonicalJson(jsonOf(body)) === canonicalJson(jsonOf(text))
    )
  }

  private set(next: Partial<SessionFilePickSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...next }
    for (const listener of this.listeners) listener()
  }
}
