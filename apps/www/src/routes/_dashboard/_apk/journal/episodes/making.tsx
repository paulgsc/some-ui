import type { ComponentProps, JSX } from "react"
import { useEffect, useState } from "react"
import { Notice, useConfirmSheet } from "@some-ui/shared"
import type {
  Project,
  StudioCopy,
  StudioShare,
  WingLink,
} from "@some-ui/soundbites"
import {
  phoneProjectStore,
  STUDIO_WORDS,
  studioFiles,
  StudioHome,
} from "@some-ui/soundbites"
import { missingSaid, NONE_MISSING } from "@some-ui/voice-capture"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"

import { deviceListener } from "@/lib/device-listen"
import { studioVideos } from "@/lib/home-link/studio-videos"
import { ideaHome } from "@/lib/idea-hearing"
import { useIntentEffect } from "@/lib/intent"
import { IntentButton } from "@/lib/intent/render"
import { shareStudio } from "@/lib/journal-share"
import { screenRefreshers } from "@/lib/pull-refresh/refreshers"
import { useShareIntent } from "@/lib/share-intent"
import { STUDIO_INDEX_WORDS } from "@/lib/studio-index"
import { CopyButton } from "@/components/copy-button"
import { BackLink } from "@/components/studio/layout"

const WORDS = STUDIO_WORDS

/**
 * The video's files out through the share sheet, held and confirmed as
 * the study export is (`components/settings/device-share-with-agent.tsx`): once the person says they
 * arrived, the takes that went out are marked as in Drive too.
 */
const ShareStudio = ({
  project,
  onArrived,
}: Parameters<StudioShare>[0]): JSX.Element => {
  const [missing, setMissing] = useState(NONE_MISSING)
  const without = missingSaid(missing)
  const share = useShareIntent((shared: Project, wait) => {
    // What the last copy went without is not said of this one.
    setMissing(NONE_MISSING)
    return shareStudio(
      (exportedAt, timeZone) =>
        studioFiles(phoneProjectStore(), shared, exportedAt, timeZone),
      WORDS.share.title,
      undefined,
      wait,
      setMissing
    )
  })
  const { ask, sheet } = useConfirmSheet()
  useIntentEffect(share, ({ outcome, sent }) => {
    if (outcome !== "shared" || sent.length === 0) return
    ask({
      title: WORDS.share.arrivedTitle,
      description: WORDS.share.arrivedLine,
      confirm: WORDS.share.arrivedYes,
      keep: WORDS.share.arrivedNo,
      onConfirm: () => onArrived(sent),
    })
  })
  return (
    <>
      <IntentButton
        state={share.state}
        onPress={() => {
          setMissing(NONE_MISSING)
          share.start(project)
        }}
        size="sm"
        idleLabel={WORDS.done.share}
        workingLabel={WORDS.done.sharing}
        wait={{
          letGo: share.letGo,
          said: share.waitingSaid(WORDS.done.sharing),
        }}
      />
      {share.said}
      {without !== null && (
        <Notice tone="warning" dismissible>
          {without}
        </Notice>
      )}
      {sheet}
    </>
  )
}

/**
 * In the Android app: the phone's recognizer for a note said in Watch (ST5),
 * the shell's refresh port, so a pull down on Start or a show reads the
 * phone's videos again (SHOW SH6), home, so a take says it is going home
 * only on a paired phone (ST34), and home's videos, which Finish hands an
 * episode to make (ST33). All four are native-only (`build.paths.ts`), so a
 * web build, where the flag is false, leaves them out of its bundle.
 */
const studioPorts: ComponentProps<typeof StudioHome>["ports"] =
  import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? {
        listener: deviceListener,
        refresh: screenRefreshers.register,
        home: ideaHome,
        videos: studioVideos,
      }
    : undefined

const IdeaLink: WingLink = ({ className, children }) => (
  <Link to="/journal/idea" className={className}>
    {children}
  </Link>
)

const IdeasLink: WingLink = ({ className, children }) => (
  <Link to="/journal/ideas" className={className}>
    {children}
  </Link>
)

const studioShare: StudioShare | undefined =
  import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? (props): JSX.Element => <ShareStudio {...props} />
    : undefined

/**
 * An episode's upload copy onto the clipboard (SH5), as Jobs' paste kit
 * copies: in the Android app only, as sharing is.
 */
const studioCopy: StudioCopy | undefined =
  import.meta.env.VITE_DEVICE_BACKEND === "true"
    ? ({ text, what }): JSX.Element => <CopyButton text={text} what={what} />
    : undefined

/**
 * The videos made in sittings (STUDIO ST4), under Studio's Episodes
 * (SFEED1): the video kept on this phone, opened for a sitting, with the
 * ways in to New idea (ST18) and Your ideas (ST19) (`StudioHome`). Opened
 * from Your ideas on a video an idea became, it opens that one, and from a
 * take home couldn't hear, that video's Record at the scene (#3402).
 */
const Making = (): JSX.Element => {
  const { project, scene }: MakingSearch = Route.useSearch()
  const navigate = useNavigate()
  // Studio reads the scene as it mounts, before this runs: the address lets
  // it go, so going back or reloading opens no sitting again.
  useEffect(() => {
    if (project === undefined || scene === undefined) return
    void navigate({
      to: "/journal/episodes/making",
      search: { project },
      replace: true,
    })
  }, [navigate, project, scene])
  return (
    <>
      <StudioHome
        heading={STUDIO_INDEX_WORDS.episodes.making}
        share={studioShare}
        copy={studioCopy}
        ports={studioPorts}
        ideaLink={IdeaLink}
        ideasLink={IdeasLink}
        initialProject={project}
        initialScene={scene}
      />
      <div className="mx-auto mt-4 flex w-full max-w-md flex-col">
        <BackLink to="episodes" />
      </div>
    </>
  )
}

/**
 * `?project`: the video to open on, as Your ideas links one an idea became;
 * `&scene`: the scene of it to record, as a take's way back asks.
 */
type MakingSearch = { project?: string; scene?: string }

function validateMakingSearch(search: Record<string, unknown>): MakingSearch {
  const { project, scene } = search
  if (typeof project !== "string" || project === "") return {}
  return typeof scene === "string" && scene !== ""
    ? { project, scene }
    : { project }
}

export const Route = createFileRoute(
  "/_dashboard/_apk/journal/episodes/making"
)({
  validateSearch: validateMakingSearch,
  component: Making,
})
