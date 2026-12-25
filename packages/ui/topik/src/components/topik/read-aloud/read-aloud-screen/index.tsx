/**
 * The read-aloud drill as the handheld applet offers it: the session from
 * `read-aloud-session`, with what it keeps between sittings loaded and saved
 * on the device (adaptive-learning canon Cor. 4.6 (iii), Def. 6.6,
 * Rem. 4.10, Rem. 7.5), and beside it on the same start screen the
 * grammar-lens session (`lens-session`, Cor. 4.8), a start of its own.
 *
 * The deck is every added set as one (`added-sets`), or one added set on
 * its own. A set offers its own practice only: a lens set opens on the
 * grammar lens, and a read-aloud set offers no lens. Every set as one
 * offers both, the lens asking about `lensDeck`'s lines. A set that serves
 * both opens on the practice the host asks for (`initialPractice`). The
 * drill's level
 * is the one the host passes: the level held on the material list, or the
 * set's own, capped at the drill's highest (TOPIK 3), since that is where
 * its vocabulary stops.
 *
 * Opening it prunes no pace: a word the deck drawn from does not name may be
 * another set's, or one not added again yet (`added-sets`, `wordsLeaving`).
 */

import type { JSX } from "react"
import { useRef, useState } from "react"
import { dayOf } from "@some-ui/core-utils"
import type { PlaceOf } from "@some-ui/engagement"
import type { Speaker } from "@some-ui/speech"
import { LensSession } from "@topik/components/topik/read-aloud/lens-session"
import { ReadAloudSession } from "@topik/components/topik/read-aloud/read-aloud-session"
import type { LensRecordStore } from "@topik/lib/topik/adapter/lens-record-store"
import type { LensTakes } from "@topik/lib/topik/adapter/lens-takes"
import type { ReadAloudStore } from "@topik/lib/topik/adapter/read-aloud-store"
import { createReadAloudStore } from "@topik/lib/topik/adapter/read-aloud-store"
import type {
  ReadAloudDeck,
  SetPractice,
} from "@topik/lib/topik/read-aloud/content"
import { readAloudLevelFor } from "@topik/lib/topik/read-aloud/content"
import { toggled } from "@topik/lib/topik/read-aloud/feedback"
import { lensLines } from "@topik/lib/topik/read-aloud/lens/items"
import { drawnFrom } from "@topik/lib/topik/read-aloud/set-builder"
import type { Tally } from "@topik/lib/topik/read-aloud/tally"
import { noteRead, noteShown, showsAt } from "@topik/lib/topik/read-aloud/tally"

type ReadAloudScreenProps = {
  /** The TOPIK level held on the material list, one to six. */
  topikLevel: number
  speech: Speaker | null
  store?: ReadAloudStore
  /** Where the grammar lens's record is kept; absent, nothing is (Rem. 4.18). */
  lensRecord?: LensRecordStore
  /** The learner's takes in the grammar lens (Rem. 4.16); absent, none. */
  lensTakes?: LensTakes
  deck: ReadAloudDeck
  /** What the grammar lens asks about; `deck` when absent. */
  lensDeck?: ReadAloudDeck
  short?: boolean
  /** The host's session is paused (`useReadAloud`'s `paused`). */
  paused?: boolean
  onExit: () => void
  /** As `useReadAloud`'s. */
  initialBegin?: boolean
  /** Where a set that serves both opens; read once, on mount. */
  initialPractice?: SetPractice
  /** The affordance the set was opened as, whose places read-aloud tells (`useReadAloud`'s). */
  placesOf?: PlaceOf
  /** Test seam: the clock, which also dates the record. */
  now?: () => number
}

export const ReadAloudScreen = ({
  topikLevel,
  speech,
  store: given,
  lensRecord,
  lensTakes,
  deck,
  lensDeck = deck,
  short = false,
  paused,
  onExit,
  initialBegin,
  initialPractice = "read-aloud",
  placesOf,
  now = Date.now,
}: ReadAloudScreenProps): JSX.Element => {
  const level = readAloudLevelFor(topikLevel)
  // Read once: the drill keeps its own copy of the pace book from the first
  // tap, and the unfinished set is only a starting point.
  const [loaded] = useState(() => {
    const store = given ?? createReadAloudStore()
    const kept = store.progress(level, deck.id)
    return {
      store,
      paces: store.paces(),
      resume:
        kept &&
        drawnFrom(
          kept.queue.map((entry) => entry.item),
          deck,
          level
        )
          ? kept
          : null,
      record: store.record(),
      feedback: store.feedback(),
      tally: store.tally(),
    }
  })
  const [record, setRecord] = useState(loaded.record)
  const [feedback, setFeedback] = useState({
    value: loaded.feedback,
    kept: true,
  })
  const { store } = loaded
  // Two callbacks can run before a render (a rep ends and the next begins),
  // so the latest rows are held here, and the state is what the screen shows.
  // Home's rows may have joined the phone's since, so each change starts from
  // what is kept now (`store.tally`).
  const latest = useRef(loaded.tally)
  const [tally, setTally] = useState({ rows: loaded.tally, kept: true })
  const keep = (next: Tally): void => {
    latest.current = next
    setTally({ rows: next, kept: store.saveTally(next) })
  }
  const [practice, setPractice] = useState<SetPractice>(initialPractice)

  if (practice === "lens" || deck.practice === "lens") {
    return (
      <LensSession
        deck={lensDeck}
        level={level}
        speech={speech}
        short={short}
        paused={paused}
        now={now}
        record={lensRecord?.add}
        recordRoom={lensRecord}
        takes={lensTakes}
        {...(deck.practice === "lens"
          ? { onExit, exitLabel: "Stop the grammar lens" }
          : { onExit: () => setPractice("read-aloud") })}
      />
    )
  }

  return (
    <ReadAloudSession
      deck={deck}
      level={level}
      speech={speech}
      paces={loaded.paces}
      resume={loaded.resume}
      now={now}
      record={{ record, today: dayOf(new Date(now())) }}
      short={short}
      paused={paused}
      initialBegin={initialBegin}
      {...(placesOf ? { placesOf } : {})}
      onRecord={(event, day) => {
        setRecord(store.count(event, day))
        if (event.type !== "rep" || event.key === undefined) return
        const before = store.tally(latest.current)
        const next = noteRead(before, event.key)
        if (next !== before) keep(next)
      }}
      onShown={(key, at) => {
        const shown = new Date(at).toISOString()
        const before = store.tally(latest.current)
        keep(noteShown(before, key, showsAt(shown, store.tallyCleared())))
      }}
      onPace={(wordId, pace) => store.savePace(wordId, pace)}
      onProgress={(progress) => store.saveProgress(level, deck.id, progress)}
      tally={{
        rows: tally.rows,
        today: dayOf(new Date(now())),
        kept: tally.kept,
        onAsk: () => {
          const rows = store.tally(latest.current)
          latest.current = rows
          setTally(({ kept }) => ({ rows, kept }))
          return rows
        },
        onClear: () => {
          const cleared = store.clearTally(new Date(now()).toISOString())
          if (cleared) {
            latest.current = {}
            setTally({ rows: {}, kept: true })
          }
          return cleared
        },
      }}
      feedback={{
        ...feedback,
        onToggle: (key) => {
          const next = toggled(
            feedback.value,
            key,
            new Date(now()).toISOString()
          )
          const kept = store.saveFeedback(next)
          // What the phone holds is what the buttons show.
          setFeedback({ value: kept ? next : store.feedback(), kept })
        },
      }}
      lens={
        deck.practice === "read-aloud"
          ? undefined
          : {
              available: lensLines(lensDeck, level).length > 0,
              ...(lensRecord ? { room: lensRecord } : {}),
              onStart: () => setPractice("lens"),
            }
      }
      onExit={onExit}
    />
  )
}
