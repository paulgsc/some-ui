/**
 * A note said instead of typed (STUDIO ST5): the words as they are heard,
 * then kept as a note at the moment it was begun, said again, or let go.
 *
 * Its own file so the notice it says while finishing (WT1, #3972 row 18)
 * exempts only the Say button it holds, and Watch's other controls stay
 * counted by `pnpm check:waits`.
 */
import type { JSX } from "react"
import { waiting } from "@some-ui/intent-kit"
import { Button, Notice, WaitingNotice } from "@some-ui/shared"
import type { Dispatch } from "@soundbites/components/studio/parts"
import { WORDS } from "@soundbites/components/studio/parts"
import type { WatchScreen } from "@soundbites/lib/studio/state"
import { Mic, Square } from "lucide-react"

/** The words so far, then what is under way below them. */
const SoFar = ({
  words,
  under,
}: {
  words: string
  under: string
}): JSX.Element =>
  words === "" ? (
    <span className="text-muted-foreground">{under}</span>
  ) : (
    <>
      <p>{words}</p>
      <p className="text-muted-foreground">{under}</p>
    </>
  )

export const SpokenNote = ({
  speaking,
  atMs,
  canStart,
  dispatch,
  start,
  keep,
}: {
  speaking: WatchScreen["speaking"]
  atMs: number
  canStart: boolean
  dispatch: Dispatch
  /** What its buttons say, when the words are for a scene's idea. */
  start?: string
  keep?: string
}): JSX.Element => {
  const words = WORDS.watch
  const listening = speaking?.phase === "listening"
  // Finishing waits on the recognizer, which only its listener bounds:
  // Not now takes the words heard so far (`finishLetGo`).
  const finishing =
    speaking?.phase === "finishing"
      ? waiting(words.finishing, () => dispatch({ type: "finishLetGo" }))
      : null
  // One button in one place: Say, then Done talking while listening, held
  // while the words are finished and looked over.
  return (
    <>
      {listening ? (
        <Button size="lg" onClick={() => dispatch({ type: "speakStopped" })}>
          <Square aria-hidden />
          {words.stop}
        </Button>
      ) : (
        <Button
          variant="outline"
          size="lg"
          disabled={!canStart || speaking !== null}
          onClick={() => dispatch({ type: "speakPressed" })}
        >
          <Mic aria-hidden />
          {start ?? words.say(atMs)}
        </Button>
      )}
      {listening && (
        <Notice>
          {speaking.words === "" ? (
            <span className="text-muted-foreground">
              {speaking.ready ? words.listening : words.gettingReady}
            </span>
          ) : (
            <p>{speaking.words}</p>
          )}
        </Notice>
      )}
      <WaitingNotice waiting={finishing}>
        {finishing !== null && (
          <SoFar words={speaking?.words ?? ""} under={finishing.said} />
        )}
      </WaitingNotice>
      {speaking?.phase === "heard" && (
        <Notice>
          <div className="flex flex-col gap-2">
            <p>{speaking.words}</p>
            <Button onClick={() => dispatch({ type: "spokenKept" })}>
              {keep ?? words.keepSaid(speaking.atMs)}
            </Button>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => dispatch({ type: "spokenAgain" })}
              >
                {words.again}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => dispatch({ type: "spokenDropped" })}
              >
                {words.drop}
              </Button>
            </div>
          </div>
        </Notice>
      )}
    </>
  )
}
