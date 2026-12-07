/**
 * Runs the read-aloud set machine in the browser (adaptive-learning canon
 * Def. 4.8, Cor. 4.6, Rem. 4.10).
 *
 * The machine is pure; this is what carries out its effects. A `wait`
 * becomes one timer, replacing any other; a `speak` goes to the speech
 * adapter, and the time from the audio starting to its end is reported back
 * as what the learner heard, which sets the echo. Counts and pace go to the
 * host's callbacks, dated by the learner's local day, and a hidden page or
 * a paused host session pauses the rep so it starts over when the page is
 * shown and the session plays (Prop. 6.4 (i)). Where the set was opened as
 * an affordance (`placesOf`, CLK14), ENGAGE's places runtime is told the
 * set's place after each step (`read-aloud/set-places`), and the app put
 * away (`hide`, `show`) or the drill gone (`watch`'s stop).
 *
 * Nothing starts until `begin`: a phone plays no audio before the learner's
 * first tap, and a drill that talks before being asked is its own way to lose
 * a learner. Where nothing here can speak the exercise is not offered
 * at all (Cor. 4.6), which is the host's to render from `audio`.
 */

import type { RefObject } from "react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { assertNever, dayOf } from "@some-ui/core-utils"
import type { EngagementEvent, PlaceOf, VisitPage } from "@some-ui/engagement"
import { createPlaces, engage, SCREEN_HANDOFF } from "@some-ui/engagement"
import type { Speaker, Urgency } from "@some-ui/speech"
import { holdOrShow, useHeld } from "@topik/lib/topik/adapter/hooks/use-held"
import { SPOKEN_LANGUAGE } from "@topik/lib/topik/core/spoken-language"
import type {
  ReadAloudDeck,
  ReadAloudLevel,
} from "@topik/lib/topik/read-aloud/content"
import type { PaceBook, PaceEntry } from "@topik/lib/topik/read-aloud/records"
import { serialDispatch } from "@topik/lib/topik/read-aloud/serial-dispatch"
import { buildSet } from "@topik/lib/topik/read-aloud/set-builder"
import type {
  QueueEntry,
  SetEffect,
  SetEvent,
  SetMachineState,
  SetProgress,
} from "@topik/lib/topik/read-aloud/set-machine"
import {
  createSetMachine,
  currentEntry,
  freshSet,
  progressOf,
  setMachineReducer,
} from "@topik/lib/topik/read-aloud/set-machine"
import type { ReadAloudPlace } from "@topik/lib/topik/read-aloud/set-places"
import { placeOfPhase } from "@topik/lib/topik/read-aloud/set-places"

export type ReadAloudRecordEvent =
  /** `key` names the sentence when the rep was one (Rem. 7.5). */
  { type: "rep"; creditMs: number; key?: string } | { type: "set" }

export type UseReadAloudOptions = {
  deck: ReadAloudDeck
  level: ReadAloudLevel
  speech: Speaker | null
  /** The stored pace book; the drill keeps its own copy once it starts. */
  paces?: PaceBook
  /** A set left unfinished in an earlier sitting, resumed at its next rep. */
  resume?: SetProgress | null
  /**
   * The host's session is paused (its stop screen, its own Pause): the rep
   * pauses, nothing the learner taps starts it, and it starts over once the
   * session plays with the page shown. Left on screen for two minutes, the
   * hold ends the sitting, as the learner's own pause does (Rem. 4.10).
   */
  paused?: boolean
  /** A counted rep or a finished set, and the local day it belongs to. */
  onRecord?: (event: ReadAloudRecordEvent, day: string) => void
  onPace?: (wordId: string, pace: PaceEntry) => void
  /** A sentence's rep began for the first time, and when (Rem. 7.5). */
  onShown?: (key: string, at: number) => void
  /** What is left of the set after every change, for resuming it later. */
  onProgress?: (progress: SetProgress | null) => void
  /**
   * The affordance the set was opened as (CLK14), whose places ENGAGE is
   * told as the set moves; absent, none is told. Read once, on mount.
   */
  placesOf?: PlaceOf
  /** Test seam: where ENGAGE's events go; the app's sink when absent. */
  engage?: (event: EngagementEvent) => void
  /** Test seams: the clock, and the key each new set is drawn with. */
  now?: () => number
  seedKey?: () => string
  /**
   * Begin on mount, with no start screen: the learner already chose this
   * set. Read once; it never begins a drill already on screen.
   */
  initialBegin?: boolean
}

/** The running wait: how long the current step lasts. */
type ReadAloudStep = { seq: number; ms: number } | null

export type ReadAloudVM = {
  state: SetMachineState
  /** False until `begin`; the host shows its start screen until then. */
  started: boolean
  /** Whether speech is supported here; without it the drill is not offered. */
  audio: boolean
  entry: QueueEntry | undefined
  step: ReadAloudStep
  /**
   * The step whose audio is audible now: set when playback starts, which a
   * server voice may reach well after the step does, so the glyphs can
   * follow the sound rather than the request for it.
   */
  playing: number | null
  /** No set can be drawn: the deck has nothing at or below this level. */
  empty: boolean
  begin: () => void
  stuck: () => void
  skip: () => void
  pause: () => void
  resume: () => void
  nextSet: () => void
  startSitting: () => void
}

type Snapshot = {
  state: SetMachineState
  step: ReadAloudStep
  playing: number | null
  empty: boolean
}

type Runner = {
  dispatch: (event: SetEvent) => void
  begin: () => void
  /** The page was hidden: the rep pauses, and starts over when shown. */
  hide: () => void
  /** The host's session paused, the page shown: a pause on screen. */
  hold: () => void
  show: () => void
  /** Unmounting: pause the rep, then stop every timer and utterance. */
  dispose: () => void
  /**
   * Tells the set's place while `page` shows it, from now; returns the stop,
   * which leaves the place, as the drill goes.
   */
  watch: (page: VisitPage) => () => void
  now: () => number
}

function createRunner(
  options: () => UseReadAloudOptions,
  render: (snapshot: Snapshot) => void
): Runner {
  let state = createSetMachine(options().level)
  let step: ReadAloudStep = null
  /** When the current step's first wait runs out; a renewal never passes it. */
  let deadline: { seq: number; at: number } | null = null
  let playing: number | null = null
  let empty = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let utterance: AbortController | null = null

  const now = (): number => options().now?.() ?? Date.now()

  // The set's place, for the affordance it was opened as (CLK14).
  const { placesOf, engage: tell = engage } = options()
  const places =
    placesOf === undefined
      ? null
      : createPlaces<ReadAloudPlace>(
          placesOf,
          () => new Date(now()),
          tell,
          SCREEN_HANDOFF
        )
  let place: ReadAloudPlace | null = null
  /** Whether a step's place is told: not while the drill is being disposed. */
  let telling = true

  const clearTimer = (): void => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  const stopSpeech = (): void => {
    utterance?.abort()
    utterance = null
    options().speech?.stop()
  }

  const drawSet = (): void => {
    const { deck, level, seedKey } = options()
    const items = buildSet(deck, {
      level,
      seedKey: seedKey?.() ?? `${now()}`,
      shown: state.shown,
    })
    if (items.length === 0) {
      // Nothing at or below this level: say so rather than wait for a set
      // that cannot come.
      empty = true
      render({ state, step, playing, empty })
      return
    }
    dispatch({
      type: "begin-set",
      at: now(),
      level,
      progress: freshSet(items),
      paces: state.paces,
    })
  }

  const speak = (
    seq: number,
    text: string,
    playingMs: number,
    urgency: Urgency
  ): void => {
    const { speech } = options()
    if (!speech?.available) return
    utterance?.abort()
    const controller = new AbortController()
    utterance = controller
    const asked = now()
    let started: number | null = null
    void speech
      .say(text, {
        language: SPOKEN_LANGUAGE,
        urgency,
        signal: controller.signal,
        onStart: () => {
          started = now()
          if (utterance !== controller) return
          playing = seq
          // The first wait allowed for synthesis; from here the fallback
          // runs from the sound itself, so a slow voice is not cut off. It
          // never runs past the first wait's deadline, so the step stays
          // within the bound the machine declared (Rem. 4.10).
          if (state.seq === seq && deadline?.seq === seq) {
            const ms = Math.min(playingMs, deadline.at - now())
            if (ms > 0) {
              clearTimer()
              timer = setTimeout(() => {
                timer = null
                dispatch({ type: "elapsed", at: now(), seq })
              }, ms)
              step = { seq, ms }
            }
          }
          render({ state, step, playing, empty })
        },
      })
      .then((outcome) => {
        if (utterance !== controller) return
        utterance = null
        // Anything but a heard line leaves the step to its fallback wait,
        // so the rep still ends (Rem. 4.10).
        if (outcome.kind !== "heard") return
        const end = now()
        dispatch({
          type: "spoken",
          at: end,
          seq,
          heardMs: end - (started ?? asked),
        })
      })
  }

  const run = (effect: SetEffect): void => {
    const { onRecord, onPace, onShown } = options()
    switch (effect.type) {
      case "wait": {
        clearTimer()
        const { seq, ms } = effect
        timer = setTimeout(() => {
          timer = null
          dispatch({ type: "elapsed", at: now(), seq })
        }, ms)
        step = { seq, ms }
        deadline = { seq, at: now() + ms }
        return
      }
      case "speak": {
        speak(effect.seq, effect.text, effect.playingMs, effect.urgency)
        return
      }
      case "stop-speech": {
        stopSpeech()
        return
      }
      case "count-rep": {
        onRecord?.(
          { type: "rep", creditMs: effect.creditMs, key: effect.key },
          dayOf(new Date(now()))
        )
        return
      }
      case "note-shown": {
        onShown?.(effect.key, now())
        return
      }
      case "count-set": {
        onRecord?.({ type: "set" }, dayOf(new Date(now())))
        return
      }
      case "save-pace": {
        onPace?.(effect.wordId, effect.pace)
        return
      }
      case "request-set": {
        drawSet()
        return
      }
      default: {
        return assertNever(effect)
      }
    }
  }

  const dispatch = serialDispatch(
    (event: SetEvent) => {
      const transition = setMachineReducer(state, event)
      if (transition.state === state) return
      // A new step has no clock, and no audio, until its own effects start them.
      if (transition.state.seq !== state.seq) {
        step = null
        playing = null
      }
      state = transition.state
      place = placeOfPhase(state.phase, place)
      if (telling) places?.at(place)
      for (const effect of transition.effects) run(effect)
      options().onProgress?.(progressOf(state))
    },
    () => render({ state, step, playing, empty })
  )

  return {
    dispatch,
    now,
    begin: (): void => {
      const { resume, level } = options()
      if (resume && resume.queue.length > 0) {
        dispatch({
          type: "begin-set",
          at: now(),
          level,
          progress: resume,
          paces: options().paces ?? {},
        })
        return
      }
      state = { ...state, paces: options().paces ?? {} }
      drawSet()
    },
    // The places are put away before the rep, and shown after it: a sitting
    // that ends as it is put away is no visit to time-up, and shown again,
    // the rep's own place (its letters) is the one taken, with no visit to
    // where it was put away.
    hide: (): void => {
      places?.hidden(true)
      dispatch({ type: "hidden", at: now() })
    },
    hold: (): void => {
      dispatch({ type: "held", at: now() })
      places?.hidden(false)
    },
    show: (): void => {
      dispatch({ type: "shown", at: now() })
      places?.hidden(false)
    },
    dispose: (): void => {
      // The drill is going: what its pause does (a sitting past its bound
      // ends) is no place shown. The last one shown is left by `watch`'s stop.
      telling = false
      dispatch({ type: "hidden", at: now() })
      clearTimer()
      stopSpeech()
    },
    watch: (page): (() => void) => {
      if (places === null) return (): void => undefined
      telling = true
      // Hidden and shown again through `hide` and `show` (`useHeld`), never
      // a listener of its own, which would show the place before the rep.
      places.hidden(page.visibilityState === "hidden")
      // Back on screen after a stop (a remount): the place it was left in.
      places.at(place)
      return (): void => {
        places.at(null)
      }
    },
  }
}

/**
 * A learner's action, sent from an event handler, never during render. The
 * hold is applied again after it: under the session's own Pause the drill's
 * controls stay reachable, and Start or Resume must not run it.
 */
function send(
  runnerRef: RefObject<Runner | null>,
  paused: boolean | undefined,
  type: "stuck" | "skip" | "pause" | "resume" | "next-set" | "start-sitting"
): void {
  const runner = runnerRef.current
  if (!runner) return
  runner.dispatch({ type, at: runner.now() })
  holdOrShow(runner, paused)
}

export function useReadAloud(options: UseReadAloudOptions): ReadAloudVM {
  const latest = useRef(options)
  useLayoutEffect(() => {
    latest.current = options
  })

  const [snapshot, setSnapshot] = useState<Snapshot>(() => ({
    playing: null,
    empty: false,
    state: createSetMachine(options.level),
    step: null,
  }))
  // Made on mount, never during render: it reads the latest options, and it
  // outlives React's development double mount.
  const runnerRef = useRef<Runner | null>(null)
  const [started, setStarted] = useState(options.initialBegin === true)

  // A hidden page or a paused session interrupts the rep; with neither, it
  // starts over. The same pair covers an unmount: whatever was running
  // stops, and the set's progress, current rep included, is what the host
  // last received.
  useEffect(() => {
    const made = runnerRef.current === null
    const runner = (runnerRef.current ??= createRunner(
      () => latest.current,
      setSnapshot
    ))
    const unwatch = runner.watch(document)
    if (made && latest.current.initialBegin === true) {
      runner.begin()
      holdOrShow(runner, latest.current.paused)
    }
    return (): void => {
      runner.dispose()
      unwatch()
    }
  }, [])
  // After the effect above: a remount picks the rep up again, or holds it.
  useHeld(runnerRef, options.paused)

  return {
    state: snapshot.state,
    started,
    audio: options.speech?.available === true,
    entry: currentEntry(snapshot.state),
    step: snapshot.step,
    playing: snapshot.playing,
    empty: snapshot.empty,
    begin: (): void => {
      const runner = runnerRef.current
      if (started || !runner) return
      setStarted(true)
      runner.begin()
      holdOrShow(runner, latest.current.paused)
    },
    stuck: (): void => send(runnerRef, latest.current.paused, "stuck"),
    skip: (): void => send(runnerRef, latest.current.paused, "skip"),
    pause: (): void => send(runnerRef, latest.current.paused, "pause"),
    resume: (): void => send(runnerRef, latest.current.paused, "resume"),
    nextSet: (): void => send(runnerRef, latest.current.paused, "next-set"),
    startSitting: (): void =>
      send(runnerRef, latest.current.paused, "start-sitting"),
  }
}
