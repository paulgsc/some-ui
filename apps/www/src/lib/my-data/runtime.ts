/**
 * My data's runtime (MY-DATA MD2, #2476): reads what home keeps and what
 * this phone holds, over ports, and plays one recording at a time. Which
 * late answer is stale is `./state`'s `stepMyData`; the page reads the
 * snapshot and calls `open`, `checkAgain`, `play` and `stop`.
 */
import type { Player, WatchPage } from "@some-ui/voice-capture"
import { readWhileShown } from "@some-ui/voice-capture"

import type { EveryNote, HomeReading, Of, PhoneRead } from "./model"
import type { MyDataEvent, MyDataState, Page } from "./state"
import { INITIAL_MY_DATA, stepMyData } from "./state"

export type MyDataPorts = {
  /**
   * What home keeps, as `page` shows it: a kind's newest, and the recording
   * `note` names among them, or the record's count on the overview; never
   * rejects.
   */
  readonly askHome: (page: Page, note: string | null) => Promise<HomeReading>
  /**
   * Every recording home keeps of `of`, or of every kind (null), while
   * `wanted`; null when it didn't all come. Never rejects.
   */
  readonly askEvery: (
    of: Of | null,
    wanted: () => boolean
  ) => Promise<EveryNote | null>
  /** This phone's recordings; never rejects (what it can't read, it says). */
  readonly readPhone: () => Promise<PhoneRead>
  /**
   * Calls `listener` once the pairing record has been read, at once if it
   * has (#3152): where a recording going home is kept is known from then.
   * Returns the unsubscribe.
   */
  readonly placesKnown: (listener: () => void) => () => void
  /**
   * Recording `id`'s audio: this phone's copy, else home's (MD8), or null
   * when neither came.
   */
  readonly audioOf: (id: string) => Promise<Blob | null>
  readonly player: Player
  /**
   * Whether the page is hidden, watched while a recording's audio is being
   * read (VC4); the page's own (`onPageVisibility`) unless a test gives its
   * own.
   */
  readonly page?: WatchPage | undefined
}

export type MyData = {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => MyDataState
  /**
   * Reads what `page` shows, with the recording `note` names listed when
   * another screen opened a kind's page on one.
   */
  readonly open: (page: Page, note?: string | null) => void
  /** The page went: stops what plays, and asks home for no more of its list. */
  readonly leave: () => void
  /**
   * Reads the shown page again, for a pull: resolves once both answered,
   * rejects when home was asked and didn't answer.
   */
  readonly checkAgain: () => Promise<void>
  /**
   * Reads the shown page again only while a page reads the snapshot, as
   * after a delete (MD3), so what went leaves it; with none, asks nothing.
   */
  readonly refreshShown: () => void
  /** Home deleted `ids` for good: the page lets go of them at once, before it reads again. */
  readonly deleted: (ids: ReadonlyArray<string>) => void
  /** Plays recording `id`, stopping any other. */
  readonly play: (id: string) => void
  /** Stops what is playing. */
  readonly stop: () => void
}

export function createMyData(ports: MyDataPorts): MyData {
  let state = INITIAL_MY_DATA
  const listeners = new Set<() => void>()
  let playback: { readonly id: string; readonly stop: () => void } | null = null
  /** The latest ask to play: an earlier one whose audio lands late plays nothing. */
  let asked: object | null = null
  /** The recording the shown page was opened on, asked for on each read. */
  let named: string | null = null

  const dispatch = (event: MyDataEvent): void => {
    const next = stepMyData(state, event)
    if (next === state) return
    state = next
    for (const listener of listeners) listener()
  }

  /** The wait for the pairing to be known, while one is out. */
  let unplaced: (() => void) | null = null

  /**
   * This phone's side, read for `phoneSeq`; while any of it is not known
   * yet, read again by itself once the pairing is (#3152).
   */
  const readPhone = async (): Promise<void> => {
    const seq = state.phoneSeq
    const phone = await ports.readPhone()
    const { list } = state
    dispatch({ type: "phoneRead", seq, phone })
    if (list === "idle" && state.list === "reading") void readEvery(state.seq)
    if (seq !== state.phoneSeq || unplaced !== null) return
    if (!phone.notes.some((note) => note.word.says === "unread")) return
    const wait = { known: false }
    const stop = ports.placesKnown(() => {
      if (wait.known) return
      wait.known = true
      unplaced?.()
      unplaced = null
      dispatch({ type: "phoneAsked" })
      void readPhone()
    })
    // Known already: the listener ran before there was a wait to keep.
    if (wait.known) stop()
    else unplaced = stop
  }

  /** Reads home's whole list for the page shown, for `seq`; null when it didn't come. */
  const readEvery = async (seq: number): Promise<EveryNote | null> => {
    const { page } = state
    const of = page.at === "overview" ? null : page.of
    const every = await ports.askEvery(of, () => state.seq === seq)
    dispatch({ type: "everyAnswered", seq, of, every })
    return every
  }

  /** Reads `page`; false when home was asked and didn't answer it all. */
  const read = async (page: Page, again = false): Promise<boolean> => {
    dispatch({ type: "asked", page })
    const { seq } = state
    const [home] = await Promise.all([ports.askHome(page, named), readPhone()])
    dispatch({ type: "homeAnswered", seq, home, again })
    if (home.kind === "unreachable" || home.kind === "busy") return false
    if (state.seq !== seq || state.list !== "reading") return true
    const every = await readEvery(seq)
    // Home answered the overview's counts: its list only says better which of
    // them are here too.
    return every !== null || state.seq !== seq || page.at === "overview"
  }

  const stop = (): void => {
    const playing = playback
    playback = null
    playing?.stop()
  }

  /** Stops what plays, and an ask to play still waiting on its audio. */
  const halt = (): void => {
    asked = null
    const { playing } = state
    stop()
    if (playing !== null) dispatch({ type: "stopped", id: playing })
  }

  const play = async (id: string): Promise<void> => {
    stop()
    const ask = {}
    asked = ask
    dispatch({ type: "played", id })
    // Hidden before it answers, the play stops: nothing starts on return.
    const audio = await readWhileShown(ports.audioOf(id), halt, ports.page)
      // Ignored: audio this phone can't read is missed, which the page
      // says, and its row offers Play again.
      .catch(() => null)
    if (asked !== ask || state.playing !== id) return
    if (audio === null) {
      dispatch({ type: "missed", id })
      return
    }
    const started = ports.player.play(audio)
    dispatch({ type: "started", id })
    const mine = { id, stop: started.stop }
    playback = mine
    await started.ended
    if (playback === mine) playback = null
    dispatch({ type: "stopped", id })
  }

  return {
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => state,
    open(page, note = null): void {
      named = page.at === "recordings" && page.of !== null ? note : null
      void read(page)
    },
    leave(): void {
      halt()
      dispatch({ type: "left" })
    },
    async checkAgain(): Promise<void> {
      if (!(await read(state.page, true))) throw new Error("home didn't answer")
    },
    refreshShown(): void {
      if (listeners.size > 0) void read(state.page)
    },
    deleted(ids): void {
      if (state.playing !== null && ids.includes(state.playing)) halt()
      dispatch({ type: "deleted", ids })
    },
    play(id): void {
      void play(id)
    },
    stop: halt,
  }
}
