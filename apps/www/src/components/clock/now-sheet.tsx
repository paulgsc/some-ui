/**
 * What are you doing now? (#3706, CLK3): the Now bar's sheet. Pick what, and
 * since when (just now, or a quick pick back to two hours), with an optional
 * note; Save keeps one check-in. What is picked and typed stays while the
 * sheet is closed and opened again, until it is kept. The note takes no more than Clock keeps, and when the phone
 * refuses to keep it, everything typed stays where it is and a Notice says
 * why (#3706's requirement: no refusal drops the words).
 */
import type { JSX } from "react"
import { useState } from "react"
import {
  Button,
  Chip,
  Input,
  Label,
  Notice,
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@some-ui/shared"

import type { Saying } from "@/lib/clock/day"
import { checkInRecord } from "@/lib/clock/day"
import {
  CLOCK_NOTE_MAX,
  clockRecords,
  keepClockRecord,
} from "@/lib/clock/records"
import { stampNow } from "@/lib/clock/stamp"
import { hm } from "@/lib/clock/time"
import type { Kind, Minute, PracticeId } from "@/lib/clock/types"
import { CLOCK_WORDS } from "@/lib/clock/words"

const W = CLOCK_WORDS.sheet
type Offered = (typeof CLOCK_WORDS.kinds)[number]

/** How near the cap the note's count shows. */
const COUNT_FROM = CLOCK_NOTE_MAX - 100

/** What was said, as a `Saying`, or null until a kind is picked. */
function sayingOf(
  kind: Offered | null,
  practice: PracticeId,
  since: Minute,
  note: string
): Saying | null {
  if (kind === null) return null
  const base = { since, note, via: "tap" as const }
  return kind === "practice"
    ? { ...base, kind, practice }
    : { ...base, kind: kind satisfies Exclude<Kind, "practice"> }
}

export const NowSheet = ({
  open,
  now,
  onClose,
  onSaved,
}: {
  open: boolean
  now: Minute
  onClose: () => void
  /** What the Now bar says once a check-in is kept. */
  onSaved: (said: string) => void
}): JSX.Element => {
  const [kind, setKind] = useState<Offered | null>(null)
  const [practice, setPractice] = useState<PracticeId>("topik")
  const [ago, setAgo] = useState(0)
  const [note, setNote] = useState("")
  const [refused, setRefused] = useState<string | null>(null)
  const since = now - ago

  const save = (): void => {
    const saying = sayingOf(kind, practice, since, note)
    if (saying === null) {
      setRefused(W.pickFirst)
      return
    }
    const kept = keepClockRecord(
      checkInRecord(saying, clockRecords(), stampNow())
    )
    if (kept !== "kept") {
      setRefused(
        {
          full: CLOCK_WORDS.notKept.full,
          unwritable: CLOCK_WORDS.notKept.unwritable,
          "too-long": CLOCK_WORDS.notKept.tooLong,
          malformed: CLOCK_WORDS.notKept.malformed,
          taken: CLOCK_WORDS.notKept.taken,
        }[kept]
      )
      return
    }
    const what =
      saying.kind === "practice"
        ? CLOCK_WORDS.practice(saying.practice)
        : CLOCK_WORDS.kind(saying.kind)
    setKind(null)
    setAgo(0)
    setNote("")
    setRefused(null)
    onSaved(W.saved(what, hm(since)))
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <SheetContent
        side="bottom"
        data-scroll-intent
        className={
          // scroll-intent: one ask read top to bottom; held sideways, its chips and field pass the sheet's height
          "max-h-[92dvh] space-y-4 overflow-y-auto rounded-t-3xl px-5 pt-6 pb-8"
        }
      >
        <SheetHeader className="px-0 text-left">
          <SheetTitle className="text-xl">{W.title}</SheetTitle>
        </SheetHeader>
        {refused !== null && (
          <Notice tone="danger" onDismiss={() => setRefused(null)}>
            {refused}
          </Notice>
        )}
        <div className="flex flex-wrap gap-2">
          {CLOCK_WORDS.kinds.map((k) => (
            <Chip key={k} picked={kind === k} onTap={() => setKind(k)}>
              {CLOCK_WORDS.kind(k)}
            </Chip>
          ))}
        </div>
        {kind === "practice" && (
          <div className="space-y-2">
            <Label>{W.which}</Label>
            <div className="flex flex-wrap gap-2">
              {CLOCK_WORDS.practices.map((p) => (
                <Chip
                  key={p}
                  picked={practice === p}
                  onTap={() => setPractice(p)}
                >
                  {CLOCK_WORDS.practice(p)}
                </Chip>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-2">
          <Label>
            {W.since} {hm(since)}
          </Label>
          <div className="flex flex-wrap gap-2">
            {W.ago.map((a) => (
              <Chip
                key={a.label}
                picked={ago === a.minutes}
                onTap={() => setAgo(a.minutes)}
              >
                {a.label}
              </Chip>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="clock-note">{W.note}</Label>
          <Input
            id="clock-note"
            value={note}
            maxLength={CLOCK_NOTE_MAX}
            placeholder={W.notePlaceholder}
            onChange={(e) => setNote(e.target.value)}
          />
          {note.length >= COUNT_FROM && (
            <p className="text-muted-foreground text-xs">
              {W.left(CLOCK_NOTE_MAX - note.length)}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Button className="h-11 min-w-0 flex-1" onClick={save}>
            {W.save}
          </Button>
          <Button variant="ghost" className="h-11" onClick={onClose}>
            {W.cancel}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
