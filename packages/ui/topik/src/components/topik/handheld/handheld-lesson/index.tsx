/**
 * The handheld Topik renderer: the phone's drama (docs/makjang/README.md).
 *
 * Not the desktop session made smaller. The desktop session plays a whole
 * conversation, then quizzes it beside the transcript; this renderer plays a
 * scene tree as a webtoon instead (`DramaLesson`), with a toggle for its
 * scenes' sound in the header: one the learner pasted or kept, or one of the
 * operator's served trees (`adapter/tree-feed`), which only this renderer
 * lists. It plays scene trees only: conversation files stay the desktop's.
 *
 * Read-aloud reads the word sets the learner added from storage
 * (`read-aloud/added-sets`). A set not opened yet waits
 * under "Ready for you" and opens on its own words.
 *
 * What the reflections routine left on home (`adapter/routine-files`) is
 * listed under "From the routine", at the top, as feed cards
 * (`core/lesson-feed`): the first few, the ones not opened yet first, and
 * the rest a search away. A scene offers its read-aloud set and its grammar
 * lens set as two sessions: either press adds the pair as two picked files
 * are, and opens that set. Its sets are not listed again under "Ready for
 * you". A drama starts as a picked scene does. An opened one stays listed,
 * marked opened, since home's list is the only way back to it.
 *
 * "What are you hungry for?" (`PortionMenu`, `core/portion`) serves one
 * thing of the size asked for from all of the above: a bite or a snack is
 * read aloud from its set's lines alone, a meal opens as its card would,
 * and dessert plays.
 */

import type { JSX } from "react"
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { assertNever, cn, dayOf, CONTENT_CACHES } from "@some-ui/core-utils"
import type { PlaceOf } from "@some-ui/engagement"
import { pageVisit, watchVisit } from "@some-ui/engagement"
import {
  reportFailure,
  reportNotKept,
  toIntentError,
} from "@some-ui/intent-kit"
import { Button, KeepOnShelf, KeptShelf, toPage } from "@some-ui/shared"
import { noRoomWhile } from "@some-ui/voice-capture"
import { AskScene } from "@topik/components/topik/handheld/ask-scene"
import { CastSheet } from "@topik/components/topik/handheld/cast-sheet"
import { DramaLesson } from "@topik/components/topik/handheld/drama-lesson"
import { GenerateLesson } from "@topik/components/topik/handheld/generate-lesson"
import type {
  ReadyCard,
  StorageNote,
} from "@topik/components/topik/handheld/material-list"
import { MaterialList } from "@topik/components/topik/handheld/material-list"
import { PortionMenu } from "@topik/components/topik/handheld/portion-menu"
import {
  RoutineStatus,
  useHeldRuns,
} from "@topik/components/topik/handheld/routine-status"
import { ReadAloudScreen } from "@topik/components/topik/read-aloud/read-aloud-screen"
import { useSessionConfig } from "@topik/lib/topik/adapter/context/session-config-context"
import {
  homeSetText,
  onHomeOnly,
  withLeft,
} from "@topik/lib/topik/adapter/home-sets"
import { useLessonPrompt } from "@topik/lib/topik/adapter/hooks/use-lesson-prompt"
import { usePastedTree } from "@topik/lib/topik/adapter/hooks/use-pasted-tree"
import { useSceneVoice } from "@topik/lib/topik/adapter/hooks/use-scene-voice"
import type { LastDramaStore } from "@topik/lib/topik/adapter/last-drama-store"
import { createLastDramaStore } from "@topik/lib/topik/adapter/last-drama-store"
import { createLensRecordStore } from "@topik/lib/topik/adapter/lens-record-store"
import type { PastedLessonStore } from "@topik/lib/topik/adapter/pasted-lesson"
import {
  createPastedLessonStore,
  serializePastedTree,
  treeOfDocument,
} from "@topik/lib/topik/adapter/pasted-lesson"
import type { PortionOrderStore } from "@topik/lib/topik/adapter/portion-order"
import { createPortionOrderStore } from "@topik/lib/topik/adapter/portion-order"
import type { ReadAloudStore } from "@topik/lib/topik/adapter/read-aloud-store"
import { createReadAloudStore } from "@topik/lib/topik/adapter/read-aloud-store"
import type {
  ArrivedStore,
  OpenedStore,
} from "@topik/lib/topik/adapter/routine-files"
import {
  createArrivedStore,
  createOpenedStore,
  forgetRoutineCopies,
  openedKey,
} from "@topik/lib/topik/adapter/routine-files"
import { useHomeSets } from "@topik/lib/topik/adapter/server/home-sets-queries"
import { useRoutineFiles } from "@topik/lib/topik/adapter/server/routine-files-queries"
import { useTopikManifest } from "@topik/lib/topik/adapter/server/topik-metadata-queries"
import {
  useServedTree,
  useTreeFeed,
} from "@topik/lib/topik/adapter/server/tree-feed-queries"
import {
  LESSON_SHELF_WORDS,
  treeShelfKeyOf,
} from "@topik/lib/topik/adapter/shelf"
import type {
  SoundControl,
  ToneContextFactory,
} from "@topik/lib/topik/adapter/sound-port"
import {
  createSoundControl,
  feelingSound,
} from "@topik/lib/topik/adapter/sound-port"
import {
  createServedPointStore,
  pointsFor,
} from "@topik/lib/topik/adapter/tree-feed"
import { speakerVoice } from "@topik/lib/topik/adapter/voice-port"
import type { DramaLesson as Tree } from "@topik/lib/topik/core/drama"
import { titleOf } from "@topik/lib/topik/core/drama"
import type { DramaPointStore } from "@topik/lib/topik/core/drama-runtime"
import type { Seed } from "@topik/lib/topik/core/feed-card"
import {
  offerOfSet,
  placesOfSet,
  routineOffer,
  routinePlaces,
} from "@topik/lib/topik/core/lesson-engagement"
import type { LessonSession } from "@topik/lib/topik/core/lesson-feed"
import { lessonItems } from "@topik/lib/topik/core/lesson-feed"
import type { Dish } from "@topik/lib/topik/core/portion"
import {
  holdingsOf,
  holdsNew,
  openingOrder,
  portionDeck,
} from "@topik/lib/topik/core/portion"
import { missingOf, scenesToTry } from "@topik/lib/topik/core/routine-arrivals"
import { routineView } from "@topik/lib/topik/core/routine-status"
import { TOPIK_LEVELS } from "@topik/lib/topik/generation"
import { intakeTree } from "@topik/lib/topik/generation/tree-intake"
import type { AddedSet } from "@topik/lib/topik/read-aloud/added-sets"
import {
  addSet,
  countedUnderCap,
  inUseAgain,
  intakeSet,
  openSet,
  readySets,
  resolveSets,
  setLevel,
  setsInUse,
  setsLeaving,
  withoutSets,
  wordsKeptAfter,
  wordsLeaving,
} from "@topik/lib/topik/read-aloud/added-sets"
import type {
  ReadAloudDeck,
  SetPractice,
} from "@topik/lib/topik/read-aloud/content"
import { own } from "@topik/lib/topik/read-aloud/records"
import { SET_WORDS } from "@topik/lib/topik/read-aloud/set-words"
import type { Tally } from "@topik/lib/topik/read-aloud/tally"
import { ChevronLeft, Loader2, Music, Users } from "lucide-react"

type HandheldLessonProps = {
  /** Landscape phone: two columns, compact chrome. */
  short?: boolean
  /** The host's session is paused: read-aloud holds (`useReadAloud`). */
  paused?: boolean
  /** Injected in tests and stories; defaults to `localStorage`. */
  lastDrama?: LastDramaStore
  /** Injected in tests and stories; defaults to `sessionStorage`. */
  pastedStore?: PastedLessonStore
  /** Injected in tests and stories; defaults to `localStorage`. */
  readAloudStore?: ReadAloudStore
  /** Injected in tests; defaults to `localStorage`. */
  soundControl?: SoundControl
  /** Injected in tests; defaults to the browser's `AudioContext`. */
  tones?: ToneContextFactory | null
  /** Injected in tests; defaults to `localStorage`. */
  servedPoints?: DramaPointStore
  /** Injected in tests: the clock that dates an added set. */
  now?: () => Date
  /** Injected in tests; defaults to `localStorage`. */
  routineOpened?: OpenedStore
  /** Which scenes came onto the phone with home's answer (C2509); tests' own. */
  routineArrived?: ArrivedStore
  /** Injected in tests; defaults to `localStorage`. */
  portionOrder?: PortionOrderStore
  /**
   * "next": open on the next lesson, as its card's press would: the newest
   * the routine left that isn't opened, else the newest word set added and
   * not opened. With neither, the list. "menu": open on "What are you
   * hungry for?". Read once, on mount.
   */
  initialOpen?: LessonOpening
}

/**
 * A routine scene that arrived unasked and couldn't be kept (quota, privacy
 * mode): the owner asked for nothing, so it is said to the log, not the
 * screen, and the scene is tried again next time (C2509).
 */
function reportArrivalNotKept(): void {
  reportFailure({
    port: "word sets (routine arrival)",
    error: {
      ...toIntentError(new Error("saveSets refused")),
      summary: "This phone couldn't keep a routine scene's word sets.",
    },
  })
}

/** Each set as a card on the list, read as the drill reads it (`decks`). */
function setCardsOf(
  sets: ReadonlyArray<AddedSet>,
  decks: ReadonlyMap<string, ReadAloudDeck>
): Array<ReadyCard> {
  return sets.flatMap(({ deck }) => {
    const own = decks.get(deck.id)
    return own
      ? [
          {
            id: deck.id,
            title: deck.title,
            words: own.words.length,
            lines: own.lines.length,
            level: setLevel(own),
            ...(deck.from === undefined ? {} : { from: deck.from }),
            ...(deck.practice === undefined ? {} : { practice: deck.practice }),
            ...(deck.context === undefined ? {} : { context: deck.context }),
          },
        ]
      : []
  })
}

/** Whether home is known to hold a set, so it may leave: one reading. */
const heldAtHome = (store: ReadAloudStore): ((set: AddedSet) => boolean) => {
  const atHome = store.atHome()
  return (set) => atHome(set) === "held"
}

/** Where the handheld lesson opens (`HandheldLesson`'s `initialOpen`). */
export type LessonOpening = "next" | "menu"

export const HandheldLesson = ({
  short = false,
  paused,
  lastDrama,
  pastedStore,
  readAloudStore,
  soundControl,
  tones,
  servedPoints,
  now = (): Date => new Date(),
  routineOpened,
  routineArrived,
  portionOrder,
  initialOpen,
}: HandheldLessonProps): JSX.Element => {
  const [held] = useState(() => pastedStore ?? createPastedLessonStore())
  const drama = usePastedTree(held)
  const [last] = useState(() => lastDrama ?? createLastDramaStore())
  const lessonPrompt = useLessonPrompt(last)
  // Writing one's own drama: from a card's seed, from nothing, or from a
  // picked file that did not play.
  const [generating, setGenerating] = useState<{
    seed?: Seed
    reply?: string
  } | null>(null)
  const {
    speaker,
    shelf,
    treeFeed,
    routineFeed,
    homeSets,
    metadataRepository,
    sceneAsk,
    shopHome,
    sceneVoice,
    sceneFileHint,
    wordSetHint,
    recordsLens,
    koreanAtHome,
    lensTakes,
  } = useSessionConfig()
  const draft = useSceneVoice(sceneVoice)
  const feed = useTreeFeed(treeFeed)
  // Keys are one namespace, so a tree the lessons' manifest also lists is a
  // lesson: a server from before `?activity=` (paulgsc/server#417) answers
  // the trees' manifest with its lessons. Those are not listed as dramas. A
  // lessons' manifest that fails to load guards nothing, and hides nothing.
  const lessons = useTopikManifest(metadataRepository, {
    enabled: treeFeed !== undefined,
  })
  const listed = lessons.data?.topiks ?? (lessons.isError ? [] : undefined)
  const dramas =
    feed.data && listed
      ? feed.data.filter(({ key }) => !listed.some((item) => item.key === key))
      : []
  // The served tree chosen from the list, by key; its intake loads below.
  const [servedKey, setServedKey] = useState<string | null>(null)
  const served = useServedTree(treeFeed, servedKey)
  const [servedPlace] = useState(() => servedPoints ?? createServedPointStore())
  const voice = useMemo(() => speakerVoice(speaker), [speaker])
  const [control] = useState(() => soundControl ?? createSoundControl())
  const sound = useMemo(
    () => feelingSound({ control, speaker, tones }),
    [control, speaker, tones]
  )
  const soundState = useSyncExternalStore(
    control.subscribe,
    control.state,
    control.state
  )
  const heldLevel =
    TOPIK_LEVELS.find((level) => level === lessonPrompt.level) ?? 1
  const startTree = (tree: Tree): void => {
    setGenerating(null)
    drama.start(tree)
  }
  // A picked file's text goes through the intake, as a paste does (MK4).
  const openSceneText = (text: string): void => {
    const intake = intakeTree(text)
    if (intake.status === "checked" && intake.findings.length === 0) {
      startTree(intake.lesson)
    } else {
      setGenerating({ reply: text })
    }
  }
  const leaveServed = (): void => setServedKey(null)
  const [readAloud] = useState(
    () =>
      readAloudStore ?? createReadAloudStore(undefined, koreanAtHome?.entries)
  )
  // Made once; whether it is kept is the host's call, at each render.
  const [lensRecord] = useState(() =>
    createLensRecordStore(undefined, koreanAtHome)
  )
  const [added, setAdded] = useState(() => readAloud.sets())
  // The words of sets that left the phone, each id still its own (C2416).
  const [keptWords, setKeptWords] = useState(() => readAloud.keptWords())
  // The sets that left this phone to make room while the lesson is open
  // (KH4): home held each as it left.
  // Kept with the pairing they left under: a new pairing's home may hold
  // none of them, so they show only while it is the one this phone holds.
  const [leftUnder, setLeftUnder] = useState<{
    key: string
    sets: ReadonlyArray<AddedSet>
  } | null>(null)
  const homeKey = homeSets?.key ?? null
  const leftHere = useMemo(
    () =>
      leftUnder !== null && leftUnder.key === homeKey ? leftUnder.sets : [],
    [leftUnder, homeKey]
  )
  const resolved = useMemo(
    () => resolveSets(added, keptWords),
    [added, keptWords]
  )
  // The sets not set aside (MD7): what Read aloud, the menu and the count read.
  const inUse = useMemo(() => setsInUse(added), [added])
  const [setNote, setSetNote] = useState<StorageNote | null>(null)
  const keepSets = (next: typeof added): void => {
    if (!readAloud.saveSets(next)) reportNotKept("opened")
    setAdded(next)
  }
  // Each text through the intake in turn, onto what the phone holds: all of
  // them are added, or none and `say` says why. `keep` is the rest of the
  // scene being opened (`setsLeaving`).
  const addSetTexts = (
    texts: ReadonlyArray<string>,
    say: (note: StorageNote) => void,
    keep: ReadonlyArray<string> = [],
    // Brought by home's answer, not picked (C2509): only a set leaving for
    // it is said; one that doesn't fit, or can't be read, waits quietly on
    // its card until it is opened.
    arriving = false
  ): typeof added | null => {
    // What the phone holds now, not this render's copy: home's answer and an
    // open asked for may land in one pass, and each writes after the other.
    const added = readAloud.sets()
    const keptWords = readAloud.keptWords()
    // Judged together first, so a group that doesn't fit says what the phone
    // holds now, not after its first set.
    const incoming = new Set(
      texts.flatMap((text) => {
        const intake = intakeSet(text, added, keptWords)
        return intake.ok ? [intake.deck.id] : []
      })
    )
    const fresh = [...incoming].filter(
      (id) => !added.some((set) => set.deck.id === id)
    ).length
    const atHome = readAloud.atHome()
    const leavingWith = (
      leaves: (set: AddedSet) => boolean
    ): ReturnType<typeof setsLeaving> =>
      setsLeaving(added, fresh, new Set([...incoming, ...keep]), leaves)
    const leaving = leavingWith(heldAtHome(readAloud))
    if (leaving === null) {
      if (arriving) return null
      const why =
        noRoomWhile<AddedSet>(
          (leaves) => leavingWith(leaves) !== null,
          atHome
        ) ?? "untilHome"
      say({
        // The way out is home's copy: Settings › Home, pairing or Send now.
        tone: "full",
        refusal: toPage(
          SET_WORDS.noRoom[why](CONTENT_CACHES.wordSets.cap),
          "sendHome"
        ),
      })
      return null
    }
    let next = added
    const titles: Array<string> = []
    let dropped = 0
    for (const text of texts) {
      const intake = intakeSet(text, next, keptWords)
      if (!intake.ok) {
        if (!arriving) say({ tone: "problem", text: intake.error })
        return null
      }
      next = addSet(next, intake.deck, now().toISOString())
      titles.push(intake.deck.title)
      dropped += intake.dropped
    }
    // Only a set picked again drops words, and their paces with them, once
    // the sets are kept; a set leaving to make room keeps its words (C2416).
    const gone = wordsLeaving(added, next, keptWords)
    const pacesBefore = readAloud.paces()
    const leavingAll = [...leaving.setAside, ...leaving.room]
    if (leavingAll.length > 0) {
      const ids = new Set(leavingAll.map((set) => set.deck.id))
      const words = wordsKeptAfter(next, ids, keptWords)
      next = withoutSets(next, ids)
      if (!readAloud.saveSetsKeepingWords(next, words)) {
        if (arriving) reportArrivalNotKept()
        else say({ tone: "problem", text: SET_WORDS.notKept })
        return null
      }
      setKeptWords(words)
      setAdded(next)
      // Home held each as it left: "Kept on home" lists it before home's
      // next answer does.
      if (homeKey !== null) {
        setLeftUnder((before) => ({
          key: homeKey,
          sets: withLeft(
            before !== null && before.key === homeKey ? before.sets : [],
            leavingAll
          ),
        }))
      }
    } else {
      if (!readAloud.saveSets(next)) {
        // Not kept: nothing shows as added, and a scene brought in is tried
        // again next time (C2509).
        if (arriving) reportArrivalNotKept()
        else say({ tone: "problem", text: SET_WORDS.notKept })
        return null
      }
      setAdded(next)
    }
    if (gone.size > 0) {
      readAloud.prunePaces(
        Object.keys(readAloud.paces()).filter((id) => !gone.has(id))
      )
    }
    // A set picked again that drops a word, or names its id as another
    // word, takes that word's pace, when it had one.
    if (arriving && leavingAll.length === 0) return next
    say({
      tone: "done",
      text: SET_WORDS.added({
        titles,
        unread: dropped,
        room: leaving.room.map((set) => set.deck.title),
        setAside: leaving.setAside.map((set) => set.deck.title),
        pacesGone: [...gone].filter(
          (id) => (own(pacesBefore, id)?.seen ?? 0) > 0
        ).length,
      }),
    })
    return next
  }
  const openSetText = (text: string): void => {
    addSetTexts([text], setSetNote)
  }
  // The read-aloud drill takes the whole screen, header included; leaving it
  // returns to the material list it was opened from. `set` is the added set
  // it reads on its own, or null for every word the phone has.
  // `lines`: a bite or a snack, read from those lines of the set alone.
  // `practice`: the session it opens on, where the set serves both.
  // `places`: the affordance the set was opened as, whose places it is read
  // in (CLK14), however it was opened; none for every word as one.
  const [reading, setReading] = useState<{
    set: string | null
    begin?: boolean
    lines?: ReadonlyArray<string>
    practice?: SetPractice
    places?: PlaceOf | null
  } | null>(null)
  const routine = useRoutineFiles(routineFeed)
  const [opened] = useState(() => routineOpened ?? createOpenedStore())
  const [openedKeys, setOpenedKeys] = useState(opened.opened)
  const heldRuns = useHeldRuns(routineFeed?.runs, routineFeed?.key ?? "")
  const [routineNote, setRoutineNote] = useState<StorageNote | null>(null)
  // What home's Korean record holds that left this phone (KH4): "Kept on
  // home", each brought back as a set picked from storage comes in.
  const fromHome = useHomeSets(homeSets)
  const homeOnly = useMemo(
    () => onHomeOnly([...leftHere, ...(fromHome.data ?? [])], added),
    [leftHere, fromHome.data, added]
  )
  const homeDecks = useMemo(
    () => resolveSets([...added, ...homeOnly], keptWords).sets,
    [added, homeOnly, keptWords]
  )
  const [homeNote, setHomeNote] = useState<StorageNote | null>(null)
  // Opened on this phone or, as home says, another (C2860).
  const openedAnywhere = useMemo(
    () => new Set([...openedKeys, ...(heldRuns?.opened ?? [])]),
    [openedKeys, heldRuns]
  )
  const routineItems = useMemo(
    () => lessonItems(routine.data ?? [], openedAnywhere, added),
    [routine.data, openedAnywhere, added]
  )
  // A scene home's answer brings joins the phone's 50 at once (KH6, C2509),
  // so what the routine brought is on the phone away from home: on the
  // paired phone only (`homeSets`), a scene this phone hasn't opened (one
  // opened on another phone comes in here too) and never come in
  // before (`routineArrived`, kept on the phone, so one that left to make
  // room stays left), newest first, each whole or not at all, making room as
  // a pick does and said only when a set leaves for it. One home holds too
  // few to make room for waits on its card, and is tried again next time.
  const [arrivedStore] = useState(() => routineArrived ?? createArrivedStore())
  // What a build before KH6 kept of home's routine answers goes once, as the
  // lesson first shows (C2510); idempotent, so a second mount does nothing.
  useEffect(() => {
    forgetRoutineCopies()
  }, [])
  const triedHere = useRef(new Set<string>())
  const takeArrivals = useEffectEvent((): void => {
    const fresh = scenesToTry(
      routine.data ?? [],
      arrivedStore.arrived(),
      openedKeys,
      triedHere.current
    )
    for (const { key } of fresh) triedHere.current.add(key)
    // Each judged against what the phone holds once the one before came in.
    fresh.forEach(({ key, texts }) => {
      const scene = missingOf(texts, readAloud.sets(), readAloud.keptWords())
      // One that can't come in now (a set this build can't read, or one
      // whose words clash with what the phone holds) is tried again the next
      // time the lesson opens; one wholly here already is done with.
      if (scene === null) return
      if (scene.missing.length === 0) {
        arrivedStore.markArrived([key])
        return
      }
      if (addSetTexts(scene.missing, setRoutineNote, scene.ids, true) !== null)
        arrivedStore.markArrived([key])
    })
  })
  // Never while a drill reads: making room could take the set it reads
  // (every set, for every word). What arrived meanwhile comes in once it
  // ends.
  const drilling = reading !== null
  useEffect(() => {
    if (routine.data !== undefined && homeSets !== undefined && !drilling)
      takeArrivals()
  }, [routine.data, homeSets, drilling])
  // "Ready for you": the sets added and not opened, but for a routine
  // scene's, which are on its card under "From the routine".
  const readyOnList = useMemo(
    () =>
      readySets(added).filter(
        ({ deck }) =>
          !routineItems.some((item) =>
            item.sessions.some((session) => session.id === deck.id)
          )
      ),
    [added, routineItems]
  )
  // What the list offers, and which the owner takes (ENG3, `createVisit`),
  // stamped by the device's clock as each happens.
  const [visit] = useState(() => pageVisit(document))
  // A pair's sets the phone already holds are left as they are, record and
  // all; the rest are added, and the pair opens on `session`, else its first.
  const openRoutineScene = (
    decks: ReadonlyArray<unknown>,
    session: LessonSession | undefined
  ): boolean => {
    // What the phone holds now (`addSetTexts` says why).
    const added = readAloud.sets()
    const keptWords = readAloud.keptWords()
    const texts = decks.map((deck) => JSON.stringify(deck))
    const ids = texts.map((text) => {
      const intake = intakeSet(text, added, keptWords)
      return intake.ok ? intake.deck.id : null
    })
    const missing = texts.filter(
      (_, at) => !added.some((set) => set.deck.id === ids[at])
    )
    // Opening its scene again is reading it again: a set aside of the pair
    // comes back in use, record and all.
    const kept = ids.flatMap((id) => (id === null ? [] : [id]))
    let held = added
    if (missing.length > 0) {
      const next = addSetTexts(missing, setRoutineNote, kept)
      if (next === null) return false
      held = next
    }
    held = kept.reduce(inUseAgain, held)
    const chosen = session?.id ?? ids[0]
    if (chosen == null) return false
    keepSets(openSet(held, chosen, now().toISOString()))
    setReading({
      set: chosen,
      begin: true,
      ...(session ? { practice: session.practice } : {}),
      places: routinePlaces(),
    })
    return true
  }
  /**
   * Opens a scene on the set `setId`, else its read-aloud set; a drama plays.
   * Taken as its card on the list, unless `fromList` is false (the menu's
   * portion, which is the menu's to say).
   */
  const openRoutine = (key: string, setId?: string, fromList = true): void => {
    const file = routine.data?.find((candidate) => openedKey(candidate) === key)
    if (file === undefined) return
    setRoutineNote(null)
    if (file.kind === "scene") {
      const sessions =
        routineItems.find((item) => item.key === key)?.sessions ?? []
      const session =
        sessions.find((one) => one.id === setId) ??
        sessions.find((one) => one.practice === "read-aloud")
      if (!openRoutineScene(file.decks, session)) return
      if (fromList)
        visit.take(routineOffer({ key, kind: file.kind }, session?.practice))
    } else {
      startTree(file.tree)
      if (fromList)
        visit.take(routineOffer({ key, kind: file.kind }, undefined))
    }
    opened.markOpened(key)
    const nowOpened = opened.opened()
    setOpenedKeys(nowOpened)
    // Every listed one opened, so a filing lost on the way is told again.
    routineFeed?.tellOpened?.(
      (routine.data ?? []).map(openedKey).filter((one) => nowOpened.has(one))
    )
  }
  const canRead = speaker?.available === true
  /**
   * Reads an added set from its start; taken as what the list offers it as
   * (`offerOfSet`), unless `fromList` is false.
   */
  const openAddedSet = (id: string, fromList = true): void => {
    if (fromList) visit.take(offerOfSet(routineItems, id))
    keepSets(openSet(readAloud.sets(), id, now().toISOString()))
    setReading({ set: id, begin: true, places: placesOfSet(routineItems, id) })
  }
  /** Brings a set back from home onto the phone, and opens it. */
  const openHomeSet = (id: string): void => {
    const set = homeOnly.find((candidate) => candidate.deck.id === id)
    if (set === undefined) return
    setHomeNote(null)
    const next = addSetTexts([homeSetText(set)], setHomeNote, [id])
    if (next === null) return
    keepSets(openSet(next, id, now().toISOString()))
    setReading({ set: id, begin: true, places: placesOfSet(routineItems, id) })
  }
  /** Opens the next lesson; false when there is none to open. */
  const openNext = (): boolean => {
    const fromRoutine = routineItems.find(
      (item) => !item.opened && (item.kind === "drama" || canRead)
    )
    if (fromRoutine) {
      openRoutine(fromRoutine.key)
      return true
    }
    const ready = readySets(added).at(0)
    if (ready === undefined || !canRead) return false
    openAddedSet(ready.deck.id)
    return true
  }
  // The press the host already made, answered once, a double mount
  // included: the second would open the one after it. With nothing to open
  // yet, it waits for the first look at home to settle, then tries once more.
  const opening = useRef(initialOpen)
  const looking = routine.isFetching
  const openAsked = useEffectEvent((): void => {
    if (opening.current !== "next") return
    if (openNext() || !looking) opening.current = undefined
  })
  useEffect(() => {
    openAsked()
  }, [looking])
  const [castOpen, setCastOpen] = useState(false)
  // "What are you hungry for?", open with read-aloud's record as it stood
  // when it opened: what is served is judged against that.
  const [orders] = useState(() => portionOrder ?? createPortionOrderStore())
  const [menu, setMenu] = useState<{ tally: Tally } | null>(() =>
    initialOpen === "menu" ? { tally: readAloud.tally() } : null
  )
  const openMenu = (): void => setMenu({ tally: readAloud.tally() })
  const startDish = (dish: Dish): void => {
    setMenu(null)
    switch (dish.portion) {
      case "bite":
      case "snack": {
        setReading({
          set: dish.setId,
          begin: true,
          lines: dish.lines.map((line) => line.id),
          places: placesOfSet(routineItems, dish.setId),
        })
        return
      }
      case "meal": {
        if (dish.start.from === "routine") {
          openRoutine(dish.start.key, undefined, false)
        } else {
          openAddedSet(dish.start.id, false)
        }
        return
      }
      case "dessert": {
        if (dish.start.from === "routine")
          openRoutine(dish.start.key, undefined, false)
        else drama.play()
        return
      }
      default: {
        assertNever(dish)
      }
    }
  }

  // A visit ends when the lesson closes or the app goes to the back
  // (`watchVisit`); the list shows on it what it shows (`MaterialList`). In
  // development's StrictMode the double mount ends one visit at once: every
  // card is passed over, then offered again.
  useEffect(() => watchVisit(visit, document), [visit])

  if (reading) {
    const set =
      reading.set === null ? undefined : resolved.sets.get(reading.set)
    const own = set && reading.lines ? portionDeck(set, reading.lines) : set
    const deck = own ?? resolved.all
    return (
      <div
        data-slot="topik-handheld"
        data-short={short || undefined}
        className="flex size-full min-h-0 flex-col"
      >
        <ReadAloudScreen
          key={deck.id}
          topikLevel={own ? setLevel(own) : lessonPrompt.level}
          speech={speaker}
          store={readAloud}
          lensRecord={recordsLens ? lensRecord : undefined}
          lensTakes={lensTakes}
          deck={deck}
          lensDeck={own ?? resolved.lens}
          short={short}
          paused={paused}
          onExit={() => setReading(null)}
          initialBegin={reading.begin === true}
          {...(reading.practice ? { initialPractice: reading.practice } : {})}
          {...(reading.places ? { placesOf: reading.places } : {})}
        />
      </div>
    )
  }

  const servedTree =
    servedKey !== null && served.data?.status === "checked"
      ? served.data.lesson
      : null
  const playing = drama.playing ? drama.tree : servedTree
  const leave = drama.playing ? drama.leave : leaveServed

  const title = playing
    ? titleOf(playing)
    : servedKey !== null
      ? "Loading..."
      : generating
        ? "New drama"
        : "Korean listening"

  const header = (
    <header className="shrink-0">
      <div
        className={cn("flex items-center gap-2 px-2", short ? "h-11" : "h-14")}
      >
        {playing || servedKey !== null || generating || menu ? (
          <Button
            variant="ghost"
            size="icon"
            className="size-11 shrink-0"
            onClick={
              playing || servedKey !== null
                ? leave
                : generating
                  ? (): void => setGenerating(null)
                  : (): void => setMenu(null)
            }
            aria-label="Back to materials"
          >
            <ChevronLeft className="size-6" />
          </Button>
        ) : (
          <span className="w-2" />
        )}
        <div className="min-w-0 flex-1">
          <h1
            lang={playing ? "ko" : undefined}
            className="truncate text-base font-semibold"
          >
            {title}
          </h1>
        </div>
        {playing && (
          <Button
            variant="ghost"
            className="h-11 shrink-0 gap-1 px-2"
            onClick={() => setCastOpen(true)}
          >
            <Users className="size-5" />
            <span lang="ko">등장인물</span>
          </Button>
        )}
        {playing && sound && soundState !== "withdrawn" && (
          <Button
            variant={soundState === "on" ? "secondary" : "ghost"}
            className={cn(
              "h-11 shrink-0 gap-1 rounded-full px-3",
              soundState === "off" && "text-muted-foreground"
            )}
            aria-pressed={soundState === "on"}
            onClick={() => control.set(soundState !== "on")}
          >
            <Music className="size-5" />
            <span lang="ko">효과음</span>
            <span lang="ko" aria-hidden="true" className="text-xs">
              {soundState === "on" ? "켬" : "끔"}
            </span>
          </Button>
        )}
      </div>
    </header>
  )

  const body = ((): JSX.Element => {
    if (playing) {
      return (
        <DramaLesson
          // A served tree reloaded under its id is new content: the drama
          // starts again from its kept place rather than read the new tree
          // with the old runtime.
          key={
            drama.playing ? playing.id : `${playing.id}:${served.dataUpdatedAt}`
          }
          lesson={playing}
          voice={voice}
          sound={sound}
          points={
            drama.playing || servedKey === null
              ? held.points
              : pointsFor(servedPlace, servedKey)
          }
          last={last}
          ending={
            sceneAsk && (
              <AskScene
                asks={sceneAsk}
                label="다음 화 쓰기"
                labelLang="ko"
                prompt={() => lessonPrompt.prompt({ level: heldLevel })}
                onAsked={lessonPrompt.handedOff}
              />
            )
          }
          short={short}
          onLeave={leave}
        />
      )
    }
    if (servedKey !== null) {
      const failed =
        served.isError ||
        (served.data !== undefined && served.data.status !== "checked")
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          {failed ? (
            <>
              <p className="text-destructive text-sm">
                {served.isError
                  ? "Couldn't load this drama."
                  : "This drama can't be played."}
              </p>
              <Button
                variant="outline"
                className="h-11 rounded-xl"
                onClick={leaveServed}
              >
                Back to materials
              </Button>
            </>
          ) : (
            <Loader2 className="text-muted-foreground size-6 animate-spin" />
          )}
        </div>
      )
    }
    if (menu) {
      const held = holdingsOf({
        added: inUse,
        sets: resolved.sets,
        routine: routine.data ?? [],
        opened: openedAnywhere,
        pasted: drama.tree ? titleOf(drama.tree) : null,
        canRead,
      })
      return (
        <PortionMenu
          held={held}
          tally={menu.tally}
          now={now()}
          initialOrder={openingOrder(orders.last(), holdsNew(held, menu.tally))}
          onOrdered={orders.save}
          onStart={startDish}
          {...(shopHome ? { shop: shopHome } : {})}
          short={short}
        />
      )
    }
    if (generating) {
      return (
        <GenerateLesson
          initialSeed={generating.seed}
          initialReply={generating.reply}
          defaultLevel={heldLevel}
          buildPrompt={lessonPrompt.prompt}
          onPromptHandedOff={lessonPrompt.handedOff}
          onStartTree={startTree}
          sceneAsk={sceneAsk}
          sceneVoice={sceneVoice}
          short={short}
          kept={
            shelf ? (
              <KeptShelf
                shelf={shelf}
                words={LESSON_SHELF_WORDS}
                replay={{ read: treeOfDocument, play: startTree }}
              />
            ) : undefined
          }
        />
      )
    }
    return (
      <MaterialList
        level={lessonPrompt.level}
        onLevel={lessonPrompt.chooseLevel}
        pastedTree={
          drama.tree
            ? {
                lesson: drama.tree,
                onPlay: drama.play,
                onForget: drama.forget,
              }
            : null
        }
        dramas={dramas}
        onPlay={setServedKey}
        onSeed={(seed) => setGenerating({ seed })}
        onSceneText={openSceneText}
        sceneFileHint={sceneFileHint}
        loading={!feed.isError && (feed.isLoading || lessons.isLoading)}
        error={feed.isError ? "Couldn't load the dramas." : null}
        // QO1: joins a reload already on its way. The default cancels it and
        // starts another, and `feed.list` never reads the cancel.
        onReload={() => void feed.refetch({ cancelRefetch: false })}
        onCreate={() => setGenerating({})}
        draftNotes={draft?.notes.length ?? 0}
        keep={
          shelf && drama.tree ? (
            <KeepOnShelf
              key={drama.tree.id}
              shelf={shelf}
              words={LESSON_SHELF_WORDS}
              shelfKey={treeShelfKeyOf(drama.tree)}
              body={serializePastedTree(drama.tree)}
            />
          ) : undefined
        }
        // Read-aloud's audio is the rep: with no voice here it is not
        // offered at all (canon Cor. 4.6).
        onReadAloud={
          canRead ? (): void => setReading({ set: null }) : undefined
        }
        addedSets={inUse.length}
        // Just what the cap counts (`countedUnderCap`), so the two agree.
        onPhoneSets={countedUnderCap(added, heldAtHome(readAloud)).rest.length}
        readySets={setCardsOf(readyOnList, resolved.sets)}
        {...(homeSets
          ? {
              keptOnHome: setCardsOf(homeOnly, homeDecks),
              onOpenFromHome: openHomeSet,
              homeNote,
              away: homeSets.away,
            }
          : {})}
        onOpenSet={(id) => {
          openAddedSet(id)
        }}
        onSetText={openSetText}
        setFileHint={wordSetHint}
        setNote={setNote}
        onOrder={openMenu}
        fromRoutine={routineItems}
        // What home named may hold one this phone can't read; none is known
        // to it before home answers with its runs.
        routineNamed={Math.max(routineItems.length, heldRuns?.listed.size ?? 0)}
        routineNote={routineNote}
        onOpenRoutine={openRoutine}
        visit={visit}
        {...(heldRuns === null || heldRuns.lookedAt === null
          ? {}
          : {
              routineStatus: (
                <RoutineStatus
                  view={routineView(heldRuns, openedKeys, now(), dayOf(now()))}
                  held={heldRuns}
                  today={dayOf(now())}
                />
              ),
            })}
      />
    )
  })()

  return (
    <div
      data-slot="topik-handheld"
      data-short={short || undefined}
      className="flex size-full min-h-0 flex-col"
    >
      {header}
      {body}
      {playing && (
        <CastSheet
          lesson={playing}
          open={castOpen}
          onOpenChange={setCastOpen}
        />
      )}
    </div>
  )
}
