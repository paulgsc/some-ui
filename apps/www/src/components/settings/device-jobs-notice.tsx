/**
 * Settings' Jobs notices (RUN5, #3789): a switch per kind of notice home
 * can tell this phone of, where this build can be told, said beside the
 * Jobs row of what this phone keeps on home (`./device-kept-on-home`).
 */
import type { JSX } from "react"
import { waiting } from "@some-ui/intent-kit"
import { Label, Notice, Switch, WaitingNotice } from "@some-ui/shared"

import { phoneJobs } from "@/lib/jobs"
import type { NoticeKind } from "@/lib/jobs/notice"
import { NOTICE_KINDS } from "@/lib/jobs/notice"
import { NOTICE_WORDS, noticeSaid } from "@/lib/jobs/words"
import { useJobs } from "@/components/jobs/parts"

/** Nothing being asked: what the switch stands for, from the record alone. */
const STANDING = { asking: null, why: null } as const

/**
 * Whether home tells this phone of one kind of notice (RUN5; a reply that
 * waits on me, #3789), where this build can be told. Under the switch, what
 * it stands for, and an ask under way, or why it came to nothing. The ask
 * waits on Android (up to a minute, with its permission prompt), so it says
 * so with a way out (WT1): "Not now" turns the switch back off, which lets
 * the ask go (`wantNotice`). An ask under one switch can follow another's:
 * turned off while a kind still on waits on a token, the runtime asks again
 * in that kind's name, and its "Not now" then turns off the choice made
 * earlier under it.
 */
const JobsNotice = ({ kind }: { kind: NoticeKind }): JSX.Element => {
  const { state, notice } = useJobs()
  const failed = notice.why?.kinds.includes(kind) === true
  const asked =
    notice.asking === kind || failed
      ? noticeSaid(kind, state.home.notice, notice)
      : null
  const id = `jobs-notice-${kind}`
  return (
    <div className="flex items-start gap-3 rounded-md border p-3">
      <Switch
        id={id}
        checked={state.home.notice.kinds[kind].wanted}
        disabled={notice.asking === kind}
        onCheckedChange={(on) => phoneJobs().wantNotice(kind, on)}
      />
      <div className="space-y-1">
        <Label htmlFor={id} className="text-sm">
          {NOTICE_WORDS[kind].label}
        </Label>
        <p className="text-muted-foreground text-xs">
          {noticeSaid(kind, state.home.notice, STANDING)}
        </p>
      </div>
      {asked === null ? null : !failed ? (
        <WaitingNotice
          waiting={waiting(asked, () => {
            phoneJobs().wantNotice(kind, false)
          })}
        />
      ) : (
        <Notice key={asked} role="alert" tone="warning" dismissible>
          {asked}
        </Notice>
      )}
    </div>
  )
}

/** Each kind of notice home can tell this phone of, where it can be told. */
export const JobsNotices = (): JSX.Element | null => {
  const { notice } = useJobs()
  if (!notice.offered) return null
  return (
    <div className="space-y-2">
      {NOTICE_KINDS.map((kind) => (
        <JobsNotice key={kind} kind={kind} />
      ))}
    </div>
  )
}
