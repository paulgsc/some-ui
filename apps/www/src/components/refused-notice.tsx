/**
 * Says, over whatever screen is open, that home didn't take some recordings
 * (VO4, #4250): once for each, until it is put away, with the way to My
 * data's list of them, where each says why and may be sent again. Mounted by
 * the app shell on the Android app. Its words are `lib/home-link/words`'s.
 */
import type { JSX } from "react"
import { Notice } from "@some-ui/shared"

import { useRefusalsUntold } from "@/lib/home-link/voice"
import { REFUSED } from "@/lib/home-link/words"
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
