/**
 * Studio's feed videos (ST38, #2661; FEED4): the episodes home has made of
 * each feed (`FEEDS`), newest first, each on its own page under Studio's
 * Episodes (SFEED1, `EpisodeScreen`). On it, Watch brings the video to the
 * phone and plays it, Share to YouTube hands it to the share sheet, and its
 * YouTube link is saved with the episode where its feed takes one
 * (`LINKED_FEEDS`), beside the files its render left for the upload, its
 * thumbnail and its chapters (`EpisodeFiles`, ASSETS-R; SFEED4); once home's copy is let go (My data,
 * `LET_GO_FEEDS`),
 * the link is how it is watched. Reads `lib/call-videos`' snapshot of
 * the feed (`useFeedVideos`) and says what was pressed; every word is its
 * `VIDEOS_WORDS` and `FEED_WORDS`. Phone build only.
 */
import type { JSX, ReactNode } from "react"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { assertNever, formatSize } from "@some-ui/core-utils"
import { useMediaQuery } from "@some-ui/react-hooks"
import { Button, Input, Notice, Reading } from "@some-ui/shared"
import type { Cut } from "@some-ui/video-render"

import type { Feed, FeedVideos } from "@/lib/call-videos"
import {
  episodeName,
  FEED_WORDS,
  feedVideos,
  VIDEOS_WORDS,
  videosRefresher,
} from "@/lib/call-videos"
import type {
  Episode,
  LinkSave,
  ListState,
  VideosState,
} from "@/lib/call-videos/model"
import {
  cutBytes,
  cutFor,
  cutsOf,
  fileKey,
  homeBytes,
  keptCutsOf,
  listedEpisode,
  standing,
} from "@/lib/call-videos/model"
import { cutTitle } from "@/lib/call-videos/words"
import { createHeldPlayer, isHeld } from "@/lib/episode-feedback"
import { isLinked } from "@/lib/feeds"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import { ShareToYouTube } from "@/components/call-videos-share"
import { EpisodeFiles } from "@/components/episode-files"
import { EpisodeNote } from "@/components/studio/episode-feedback"
import { VideoFetch } from "@/components/video-fetch"

const WORDS = VIDEOS_WORDS

/** A phone held sideways: the window wider than tall. */
const LANDSCAPE = "(orientation: landscape)"

/**
 * `src` starting at `ms`, by a media fragment (`#t=`), so the player opens
 * there with no seek of ours to time.
 */
const atMoment = (src: string, ms: number): string =>
  `${src}#t=${String(Math.floor(ms / 1000))}`

/**
 * The cut the page shows (PDG2 d3): the one for the way the phone is held
 * where it is on the phone, or none is; else one that is, so turning the
 * phone never takes away a video being watched (HS1).
 */
function shownCut(
  episode: Episode,
  fetches: VideosState["fetches"],
  landscape: boolean
): { readonly shown: Cut | null; readonly wanted: Cut | null } {
  const wanted = cutFor(episode, landscape)
  const ready = (cut: Cut | null): boolean =>
    fetches[fileKey(episode, cut)]?.kind === "ready"
  if (ready(wanted)) return { shown: wanted, wanted }
  const kept = cutsOf(episode).find(ready)
  return { shown: kept ?? wanted, wanted }
}

const Watching = ({
  feed,
  episode,
  cut,
  wanted,
  fetches,
  videos,
  startAt,
}: {
  feed: Feed
  episode: Episode
  /** The cut shown (`shownCut`), or none named. */
  cut: Cut | null
  /** The cut for the way the phone is held, brought on Watch where it isn't the one shown. */
  wanted: Cut | null
  fetches: VideosState["fetches"]
  videos: FeedVideos
  /** Where the video starts, from its start: a note's moment (TAKES2). */
  startAt?: number | undefined
}): JSX.Element => {
  // Holds the video at a note's moment while the note is open (NM1).
  const [player] = useState(() =>
    createHeldPlayer({ onPause: false, newId: () => crypto.randomUUID() })
  )
  const held = isHeld(
    useSyncExternalStore(player.subscribe, player.getSnapshot)
  )
  // Where the last cut played to, and whether it was playing, so turning
  // the phone to a cut it keeps goes on from there.
  const played = useRef({ seconds: 0, playing: false })
  const fetch = fetches[fileKey(episode, cut)]
  if (fetch?.kind === "ready") {
    const other = wanted !== cut ? wanted : null
    // Never ready: `shownCut` shows the wanted cut once it is.
    const otherFetch =
      other === null ? undefined : fetches[fileKey(episode, other)]
    return (
      <div className="flex flex-col gap-2">
        {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- the words are drawn on screen (the call's in every scene, Playoff Delta's where its shape draws captions), and home makes no caption file */}
        <video
          key={cut ?? "video"}
          ref={player.attach}
          src={startAt === undefined ? fetch.src : atMoment(fetch.src, startAt)}
          controls={!held}
          playsInline
          className="w-full rounded-lg"
          onTimeUpdate={(event) => {
            played.current.seconds = event.currentTarget.currentTime
          }}
          onPlay={() => {
            played.current.playing = true
          }}
          onPause={() => {
            played.current.playing = false
          }}
          onLoadedMetadata={(event) => {
            const { seconds, playing } = played.current
            if (seconds <= 0) return
            event.currentTarget.currentTime = seconds
            if (playing) void event.currentTarget.play()
          }}
        />
        {cut !== null && keptCutsOf(episode).length > 1 && (
          <p className="text-muted-foreground text-xs">{WORDS.playing(cut)}</p>
        )}
        {other !== null && (
          <div className="flex flex-col gap-1">
            <p className="text-muted-foreground text-xs">
              {WORDS.bringCut(other)}
            </p>
            <VideoFetch
              fetch={otherFetch?.kind === "ready" ? undefined : otherFetch}
              bytes={cutBytes(episode, other)}
              onWatch={() => void videos.watch(episode.key, other)}
              onStop={() => {
                videos.stopWatch(episode.key, other)
              }}
              name={cutTitle(episodeName(feed, episode), other)}
            />
          </div>
        )}
        <ShareToYouTube episodeKey={episode.key} cut={cut} videos={videos} />
        <EpisodeNote feed={feed} episode={episode.key} player={player} />
      </div>
    )
  }
  return (
    <VideoFetch
      fetch={fetch}
      bytes={cutBytes(episode, cut)}
      onWatch={() => void videos.watch(episode.key, cut)}
      onStop={() => {
        videos.stopWatch(episode.key, cut)
      }}
      name={episodeName(feed, episode)}
    />
  )
}

const LinkField = ({
  episode,
  save,
  videos,
}: {
  episode: Episode
  save: LinkSave | undefined
  videos: FeedVideos
}): JSX.Element => {
  const [pasted, setPasted] = useState("")
  const saving = save?.kind === "saving"
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        void videos.saveLink(episode.key, pasted)
      }}
    >
      <label className="text-sm font-medium" htmlFor={`link-${episode.key}`}>
        {WORDS.linkLabel}
      </label>
      <Input
        id={`link-${episode.key}`}
        inputMode="url"
        placeholder={WORDS.linkHint}
        value={pasted}
        onChange={(event) => setPasted(event.target.value)}
      />
      {save?.kind === "notAVideo" && (
        <p className="text-destructive text-sm">{WORDS.notAVideo}</p>
      )}
      {save?.kind === "older" && (
        <p className="text-destructive text-sm">{WORDS.linkOlder}</p>
      )}
      {save?.kind === "away" && (
        <p className="text-destructive text-sm">{WORDS.linkAway}</p>
      )}
      <Button size="sm" type="submit" disabled={saving || pasted.trim() === ""}>
        {saving ? WORDS.saving : WORDS.save}
      </Button>
    </form>
  )
}

const EpisodeRow = ({
  feed,
  episode,
  cut,
  wanted,
  fetches,
  save,
  videos,
  startAt,
}: {
  feed: Feed
  episode: Episode
  cut: Cut | null
  wanted: Cut | null
  fetches: VideosState["fetches"]
  save: LinkSave | undefined
  videos: FeedVideos
  startAt?: number | undefined
}): JSX.Element => {
  const stands = standing(episode)
  const legacy = FEED_WORDS[feed].legacy(episode.origin)
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3">
      <h2 className="font-medium">{episodeName(feed, episode)}</h2>
      {legacy !== null && (
        <p className="text-muted-foreground text-sm">{legacy}</p>
      )}
      {stands === "waiting" && (
        <p className="text-muted-foreground text-sm">
          {FEED_WORDS[feed].waiting}
        </p>
      )}
      {stands === "kept" && (
        <Watching
          feed={feed}
          episode={episode}
          cut={cut}
          wanted={wanted}
          fetches={fetches}
          videos={videos}
          startAt={startAt}
        />
      )}
      {stands === "letGo" && (
        <p className="text-muted-foreground text-sm">
          {FEED_WORDS[feed].letGo}
        </p>
      )}
      {episode.link !== null && (
        <a
          href={episode.link.url}
          className="self-start text-sm underline underline-offset-4"
        >
          {WORDS.onYouTube}
        </a>
      )}
      {stands === "kept" && isLinked(feed) && (
        <LinkField episode={episode} save={save} videos={videos} />
      )}
    </li>
  )
}

/**
 * `feed`'s videos and their snapshot: the list is read on mount, and again on
 * a drag down while the caller is on screen.
 */
export function useFeedVideos(feed: Feed): {
  videos: FeedVideos
  state: VideosState
} {
  const videos = feedVideos(feed)
  const state = useSyncExternalStore(videos.subscribe, videos.getSnapshot)
  useEffect(() => {
    void videos.open()
    return screenRefreshers.register(videosRefresher(feed))
  }, [videos, feed])
  return { videos, state }
}

/**
 * Home's list of a feed's episodes as it stands: what it says while reading,
 * unpaired, unanswered or empty, and its children once there are episodes,
 * after the feed's `voice` line when its episodes hold the owner's voice.
 */
export const EpisodesList = ({
  feed,
  list,
  pair,
  onTryAgain,
  children,
}: {
  feed: Feed
  list: ListState
  /** The way to pairing, for a phone that isn't paired. */
  pair: JSX.Element
  onTryAgain: () => void
  /** The episodes, drawn by the caller from `list`. */
  children: ReactNode
}): JSX.Element | null => {
  switch (list.kind) {
    case "reading": {
      return <Reading>{WORDS.reading}</Reading>
    }
    case "unpaired": {
      return (
        <>
          <p className="text-sm">{FEED_WORDS[feed].unpaired}</p>
          {pair}
        </>
      )
    }
    case "away":
    case "busy":
    case "older":
    case "unreadable": {
      return (
        <div className="flex flex-col gap-2">
          <p className="text-sm">
            {list.kind === "older" ? FEED_WORDS[feed].older : WORDS[list.kind]}
          </p>
          <Button size="sm" variant="outline" onClick={onTryAgain}>
            {WORDS.tryAgain}
          </Button>
        </div>
      )
    }
    case "read": {
      const { none, voice } = FEED_WORDS[feed]
      return list.episodes.length === 0 ? (
        <p className="text-muted-foreground text-sm">{none}</p>
      ) : (
        <>
          {voice !== null && <p className="text-sm font-medium">{voice}</p>}
          {children}
        </>
      )
    }
    default: {
      return assertNever(list)
    }
  }
}

/**
 * One episode of `feed` (SFEED1's episode page): its video to watch, share to
 * YouTube and save the link of, as home's list has it now, or what the list
 * says while it can't show it.
 */
export const EpisodeScreen = ({
  feed,
  episodeKey,
  pair,
  startAt,
}: {
  feed: Feed
  episodeKey: string
  /** Where its video starts, from its start (a note's moment, TAKES2). */
  startAt?: number | undefined
  /** The way to pairing, for a phone that isn't paired. */
  pair: JSX.Element
}): JSX.Element => {
  const { videos, state } = useFeedVideos(feed)
  const { list, said } = state
  const episode = listedEpisode(list, episodeKey)
  // Turning the phone picks the cut it plays (PDG2 d3, C1721).
  const landscape = useMediaQuery(LANDSCAPE)
  const { shown, wanted } =
    episode === null
      ? { shown: null, wanted: null }
      : shownCut(episode, state.fetches, landscape)
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground text-sm">{FEED_WORDS[feed].intro}</p>
      {said !== null && said.key === episodeKey && (
        <Notice
          key={`${said.kind}-${said.key}`}
          onDismiss={() => videos.seen()}
        >
          {said.kind === "linkSaved"
            ? FEED_WORDS[feed].linkSaved
            : said.kind === "shareMayHaveGone"
              ? WORDS.shareMayHaveGone
              : said.kind === "shareUnavailable"
                ? WORDS.shareUnavailable
                : WORDS.shareFailed}
        </Notice>
      )}
      <EpisodesList
        feed={feed}
        list={list}
        pair={pair}
        onTryAgain={() => void videos.open()}
      >
        {episode === null ? (
          <p className="text-muted-foreground text-sm">
            {FEED_WORDS[feed].gone}
          </p>
        ) : (
          <>
            <ul className="flex flex-col gap-3">
              <EpisodeRow
                feed={feed}
                episode={episode}
                cut={shown}
                wanted={wanted}
                fetches={state.fetches}
                save={state.links[episode.key]}
                videos={videos}
                startAt={startAt}
              />
            </ul>
            <EpisodeFiles key={episode.key} feed={feed} episode={episode} />
          </>
        )}
      </EpisodesList>
    </div>
  )
}

/**
 * What home holds of `feed`'s episodes, by size (SFEED8, #2748), as a line
 * of its feed's "Where it's kept", once its list is read and home holds any.
 * It reads the list the feed's episodes on the same page open, and asks for
 * none itself.
 */
export const FeedHomeSize = ({
  feed,
  label,
}: {
  feed: Feed
  /** What comes before the size. */
  label: string
}): JSX.Element | null => {
  const videos = feedVideos(feed)
  const { list } = useSyncExternalStore(videos.subscribe, videos.getSnapshot)
  const bytes = list.kind === "read" ? homeBytes(list.episodes) : null
  return bytes === null ? null : (
    <dd className="text-sm">
      {label} {formatSize(bytes)}
    </dd>
  )
}
