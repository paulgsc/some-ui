/**
 * Says, over whatever screen is open, that home didn't take some recordings
 * (VO4, #4250): once for each, until it is put away, with the way to My
 * data's list of them, where each says why and may be sent again; and
 * likewise the other records home didn't take (RFA1, #4252), with the way to
 * what this phone keeps on home. Mounted by the app shell on the Android
 * app. Its words are `lib/home-link/words`'s.
 */
import type { JSX } from "react"
import { useSyncExternalStore } from "react"
import { Notice } from "@some-ui/shared"
import { Link } from "@tanstack/react-router"

import { hasAudience } from "@/lib/build-profile"
import {
  isCountedAtHome,
  onUntold,
  toldRefused,
  untoldIn,
  untoldKey,
} from "@/lib/home-link/refused-records"
import { useRefusalsUntold } from "@/lib/home-link/voice"
import { REFUSED, REFUSED_RECORDS } from "@/lib/home-link/words"
import { RecordingsRoute } from "@/components/settings/device-recordings-link"

export const RefusedNotice = (): JSX.Element | null => {
  const { untold, told } = useRefusalsUntold()
  const n = untold.length
  if (n === 0) return null
  return (
    <Notice tone="warning" onDismiss={told}>
      {REFUSED.notice(n)}{" "}
      <RecordingsRoute
        view={{ filter: null, picks: { place: "refused" } }}
        className="font-medium underline"
      >
        {REFUSED.see(n)}
      </RecordingsRoute>
    </Notice>
  )
}

export const RefusedRecordsNotice = (): JSX.Element | null => {
  const key = useSyncExternalStore(onUntold, untoldKey)
  const of = untoldIn(key)
  if (of.length === 0) return null
  return (
    <Notice tone="warning" onDismiss={toldRefused}>
      {REFUSED_RECORDS.notice(of)}{" "}
      {hasAudience("apk") && of.some(([kind]) => isCountedAtHome(kind)) && (
        <Link to="/settings/home" className="font-medium underline">
          {REFUSED_RECORDS.see}
        </Link>
      )}
    </Notice>
  )
}
