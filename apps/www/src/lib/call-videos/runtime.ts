/**
 * Studio's feed videos (ST38, #2661; FEED4, #2647): the runtime that
 * owns home's requests and the phone's copies of one feed's videos (`FEEDS`),
 * so the screen only reads a snapshot and says what was pressed (R1). One runtime per feed, over that feed's ports
 * (`./index`); every port resolves; what each answer means is `./model`'s.
 *
 * - **The list** is read once per open, drag down or Try again. An episode
 *   whose whole video the phone already keeps reads as ready at once, and a
 *   ready episode whose file has gone (Android cleared the cache) is
 *   forgotten, so Watch fetches it again.
 * - **Watch** fetches an episode's video into the phone's cache a part at a
 *   time (at most `partBytes` a request, so it is never held whole), then
 *   hands the screen its address. An episode already fetching or ready isn't
 *   fetched again; one that failed is fetched again from the start.
 * - **Share** hands the fetched file to Android's share sheet (the `YouTube`
 *   app takes it from there).
 * - **Save** sends the pasted link only when it reads as a `YouTube` video
 *   (`youtubeLink`, as Studio's Finish reads one), as its one form, and once
 *   home kept it reads the list again, so the episode shows the link as home
 *   holds it.
 */
import { youtubeLink } from "@some-ui/core-utils"
import type { Cut } from "@some-ui/video-render"

import type { ShareWait } from "@/lib/share-files"

import type {
  Episode,
  FetchFailure,
  LinkSaved,
  ListState,
  PartAsked,
  VideosEvent,
  VideosState,
} from "./model"
import { cutBytes, cutsOf, fileKey, fileKeysOf, INITIAL, step } from "./model"
import { bringVideo, keptCopy } from "./parts"

/**
 * The phone's copies of one feed's videos, in its cache, by episode key.
 * Every call resolves.
 */
export type VideoFiles = {
  /** How many bytes of an episode's video the phone keeps, or `null`. */
  size: (key: string) => Promise<number | null>
  /** Writes (`first`) or appends a part, as base64; false if it couldn't. */
  put: (key: string, base64: string, first: boolean) => Promise<boolean>
  /** Where a kept video is: `uri` for sharing, `src` for the player. */
  where: (key: string) => Promise<{ uri: string; src: string } | null>
  /**
   * Removes an episode's video from the phone, if it is there; whether no copy
   * is left. Never rejects.
   */
  remove: (key: string) => Promise<boolean>
}

export type VideosPorts = {
  list: () => Promise<ListState>
  /** One part of `key`'s video, of `cut` where home keeps it in cuts. */
  part: (
    key: string,
    start: number,
    end: number,
    cut: Cut | null
  ) => Promise<PartAsked>
  files: VideoFiles
  share: (
    uri: string,
    key: string,
    cut: Cut | null,
    wait: ShareWait
  ) => Promise<"shared" | "cancelled" | "failed" | "unavailable">
  saveLink: (
    key: string,
    link: string
  ) => Promise<LinkSaved | { readonly kind: "away" }>
  /** The most bytes one part asks for. */
  partBytes: number
}

export type FeedVideos = {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => VideosState
  /** Reads the list (on open, a drag down, Try again). */
  open: () => Promise<void>
  /** Brings the phone `key`'s video, of `cut` where home keeps it in cuts. */
  watch: (key: string, cut?: Cut | null) => Promise<void>
  /**
   * Stops bringing `key`'s video (WT1): back to Watch, which starts it
   * again; the part the phone already wrote is overwritten then.
   */
  stopWatch: (key: string, cut?: Cut | null) => void
  /**
   * Hands `key`'s video to the share sheet, one share at a time; its wait
   * has a way out (`letGoShare`, WT1, C2459).
   */
  share: (key: string, cut?: Cut | null) => Promise<void>
  /**
   * Stops waiting on `key`'s share: its late answer is dropped, and once
   * its sheet had opened, the screen says the video may have gone.
   */
  letGoShare: (key: string) => void
  saveLink: (key: string, pasted: string) => Promise<void>
  /**
   * Lets go of the phone's copy of an episode's video, once My data let home's
   * go (`lib/my-data`), and forgets it was ready. Whether every cut's copy
   * went: false when one wouldn't, so the screen can say it stayed (#3972).
   */
  forget: (key: string) => Promise<boolean>
  /** The screen said what it had to say. */
  seen: () => void
}

export function createFeedVideos(ports: VideosPorts): FeedVideos {
  let state = INITIAL
  // The share under way's abort, until it ends or is let go.
  let sharingStop: AbortController | null = null
  const listeners = new Set<() => void>()
  const dispatch = (event: VideosEvent): void => {
    state = step(state, event)
    for (const listener of listeners) listener()
  }
  const episodeOf = (key: string): Episode | undefined =>
    state.list.kind === "read"
      ? state.list.episodes.find((episode) => episode.key === key)
      : undefined

  /** A cut's file the phone keeps whole reads as ready, by its file's key. */
  const kept = async (episode: Episode, cut: Cut | null): Promise<boolean> => {
    const total = cutBytes(episode, cut)
    if (total === null) return false
    const file = fileKey(episode, cut)
    const where = await keptCopy(ports.files, file, total)
    if (where === null) return false
    dispatch({
      type: "fetchMoved",
      key: file,
      fetch: { kind: "ready", ...where },
    })
    return true
  }

  /** Each cut an episode's files are of: none named for a home before cuts. */
  const cutsHeld = (episode: Episode): ReadonlyArray<Cut | null> => {
    const cuts = cutsOf(episode)
    return cuts.length === 0 ? [null] : cuts
  }

  /** Each episode's fetch while it runs, and the episodes `forget` is stopping. */
  const fetching = new Map<string, Promise<void>>()
  const stopping = new Set<string>()
  /** Each file's Watch running now, by a number no other has (`stopWatch`). */
  const watching = new Map<string, number>()
  let watches = 0

  const failed = (key: string, why: FetchFailure): void => {
    dispatch({ type: "fetchMoved", key, fetch: { kind: "failed", why } })
  }

  // The list asked for last: an answer to an earlier read that lands after a
  // later one's is stale, and dropped, so the screen never steps back; its
  // caller then waits for the later read, so it ends when the list it shows
  // has landed (a drag down judges what it reads).
  let listReads = 0
  let lastRead: Promise<void> = Promise.resolve()
  const open = (): Promise<void> => {
    const read = ++listReads
    const run = readList(read)
    lastRead = run
    return run
  }
  const readList = async (read: number): Promise<void> => {
    dispatch({ type: "listAsked" })
    const list = await ports.list()
    if (read !== listReads) {
      await lastRead
      return
    }
    dispatch({ type: "listEnded", list })
    if (list.kind !== "read") return
    for (const episode of list.episodes)
      for (const cut of cutsHeld(episode)) {
        const file = fileKey(episode, cut)
        const now = state.fetches[file]
        if (now === undefined) {
          await kept(episode, cut)
        } else if (now.kind === "ready" && !(await kept(episode, cut))) {
          // Android may clear the cache while the app stays open: Watch
          // fetches it again.
          dispatch({ type: "fetchForgotten", key: file })
        }
      }
  }

  const fetchVideo = (
    episode: Episode,
    cut: Cut | null,
    total: number,
    mine: number
  ): Promise<void> => {
    const file = fileKey(episode, cut)
    return bringVideo(
      {
        files: ports.files,
        part: (start, end) => ports.part(episode.key, start, end, cut),
        partBytes: ports.partBytes,
        stopped: () => stopping.has(episode.key) || watching.get(file) !== mine,
        moved: (fetch) => {
          dispatch({ type: "fetchMoved", key: file, fetch })
        },
      },
      file,
      total
    )
  }

  return {
    subscribe(listener): () => void {
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => state,

    open,

    async watch(key, cut = null): Promise<void> {
      const episode = episodeOf(key)
      const file = episode === undefined ? key : fileKey(episode, cut)
      const now = state.fetches[file]
      if (now?.kind === "fetching" || now?.kind === "ready") return
      const total = episode === undefined ? null : cutBytes(episode, cut)
      if (episode === undefined || total === null) {
        failed(file, "gone")
        return
      }
      // In flight before the first wait, so a second Watch finds it fetching.
      dispatch({
        type: "fetchMoved",
        key: file,
        fetch: { kind: "fetching", done: 0, total },
      })
      watches += 1
      const mine = watches
      watching.set(file, mine)
      // A stopped Watch of this file may still be writing its last part:
      // this one starts after it, so their writes never interleave.
      const before = fetching.get(file) ?? Promise.resolve()
      const run = before.then(() => fetchVideo(episode, cut, total, mine))
      fetching.set(file, run)
      try {
        await run
      } finally {
        if (fetching.get(file) === run) fetching.delete(file)
        if (watching.get(file) === mine) watching.delete(file)
      }
    },

    stopWatch(key, cut = null): void {
      const episode = episodeOf(key)
      const file = episode === undefined ? key : fileKey(episode, cut)
      if (state.fetches[file]?.kind !== "fetching") return
      watching.delete(file)
      dispatch({ type: "fetchForgotten", key: file })
    },

    async share(key, cut = null): Promise<void> {
      const episode = episodeOf(key)
      const now =
        state.fetches[episode === undefined ? key : fileKey(episode, cut)]
      if (now?.kind !== "ready") return
      // Its copy is being let go: a share now would open a file the removal
      // has already checked is free (SHR1).
      if (stopping.has(episode?.key ?? key)) return
      // A cut is named only where the episode has two.
      const named =
        episode !== undefined && cutsOf(episode).length > 1 ? cut : null
      if (state.sharing !== null) return
      const controller = new AbortController()
      sharingStop = controller
      dispatch({ type: "shareStarted", key })
      let shared: Awaited<ReturnType<VideosPorts["share"]>>
      try {
        shared = await ports.share(now.uri, key, named, {
          signal: controller.signal,
          onSheet: () => {
            // A let-go share's sheet never speaks for a later one.
            if (!controller.signal.aborted)
              dispatch({ type: "sheetOpened", key })
          },
          onBehind: () => {
            dispatch({ type: "shareBehind", key })
          },
        })
      } catch {
        shared = "failed"
      }
      // Let go: what it came to is not said.
      if (controller.signal.aborted) return
      sharingStop = null
      dispatch(
        shared === "failed"
          ? { type: "shareFailed", key }
          : shared === "unavailable"
            ? { type: "shareUnavailable", key }
            : { type: "shareEnded", key }
      )
    },

    letGoShare(key): void {
      if (state.sharing?.key !== key || sharingStop === null) return
      const controller = sharingStop
      sharingStop = null
      dispatch({ type: "shareLetGo", key })
      controller.abort()
    },

    async saveLink(key, pasted): Promise<void> {
      if (state.links[key]?.kind === "saving") return
      // The one reading of a YouTube link (`youtubeLink`, as Finish's).
      const link = youtubeLink(pasted)
      if (link === null) {
        dispatch({ type: "linkEnded", key, saved: { kind: "notAVideo" } })
        return
      }
      dispatch({ type: "linkSaving", key })
      const saved = await ports.saveLink(key, link)
      dispatch({ type: "linkEnded", key, saved })
      // Read again, so the episode shows the link as home kept it.
      if (saved.kind === "saved") await open()
    },

    async forget(key): Promise<boolean> {
      // A fetch still running would write its part after the file went:
      // stop it, and wait for the write it is in. Every cut's file goes.
      const files = fileKeysOf(key)
      stopping.add(key)
      let went = true
      try {
        for (const file of files) {
          await fetching.get(file)
          if (await ports.files.remove(file)) {
            dispatch({ type: "fetchForgotten", key: file })
          } else {
            went = false
            // The fetch it stopped left a part that wouldn't go.
            if (state.fetches[file]?.kind === "fetching") failed(file, "phone")
          }
        }
      } finally {
        stopping.delete(key)
      }
      return went
    },

    seen(): void {
      dispatch({ type: "saidSeen" })
    },
  }
}
