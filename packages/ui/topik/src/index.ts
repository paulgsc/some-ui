export * from "./components"

/**
 * The applet's data seam, for hosts that own where the material lives.
 *
 * `KoreanStudyPage` takes `topikRepository`/`metadataRepository` overrides,
 * and those props are unusable from outside this package unless the
 * factories that build them are public too. `apps/www` uses them to resolve
 * the manifest per deployment - fetched from `public/topiks` where one is
 * served, empty on GitHub Pages, which ships no companion data.
 */
export {
  createTopikMetadataRepository,
  createTopikRepository,
} from "./lib/topik"
export type {
  ITopikMetadataRepository,
  ITopikRepository,
  TopikManifestFile,
} from "./lib/topik"

/** Conversation-lesson intake, for the operator's lesson CRM (a LAN workspace). */
export { intakeLesson } from "./lib/topik/generation/intake"
export type { Intake } from "./lib/topik/generation/intake"
export type { ConversationBatch, TopikMetadata } from "./lib/topik"
/** Scene-tree intake, for the lesson CRM. */
export {
  intakeTree,
  treeEntry,
  treeFindingRow,
  treeFixRequest,
  treeSummary,
} from "./lib/topik/generation/tree-intake"
export type {
  FindingRow,
  TreeEntryForm,
  TreeIntake,
} from "./lib/topik/generation/tree-intake"
/** The activity served scene trees are saved under, for the lesson CRM. */
export { TREE_ACTIVITY } from "./lib/topik/adapter/tree-feed"
export type { TreeFinding } from "./lib/topik/core/tree-audit"
/** The generator prompts, for the operator to hand a model a batch lesson. */
export {
  buildLessonPrompt,
  buildTreePrompt,
  DEFAULT_CONVERSATIONS,
  TOPIK_LEVELS,
} from "./lib/topik/generation"
export type { LessonFormat, TopikLevel } from "./lib/topik/generation"
/** The lesson's conversations as the study session's chat plays them. */
export { ConversationPreview } from "./components/topik/conversation-preview"

/**
 * Read-aloud content (canon Def. 4.8, Cor. 4.6): the deck format and its
 * load-time check. Public so a host or a script can check a served or
 * generated deck (canon Thm. 8.2).
 */
export {
  parseReadAloudDeck,
  READ_ALOUD_LEVELS,
} from "./lib/topik/read-aloud/content"
export type {
  ContentFinding,
  ContentFindingKind,
  ParsedDeck,
  ReadAloudDeck,
  ReadAloudLevel,
  ReadAloudLine,
  ReadAloudWord,
  WordOccurrence,
} from "./lib/topik/read-aloud/content"
export type {
  KoreanEntry,
  PhoneWordSets,
} from "./lib/topik/adapter/read-aloud-store"
export type {
  WordSetRow,
  WordSetsList,
} from "./lib/topik/read-aloud/added-sets"
export {
  cutByClear,
  JOINED_KINDS,
  joinFromHome,
} from "./lib/topik/adapter/read-aloud-home"
export {
  onReadAloudWritten,
  phoneWordSets,
  readAloudFeedbackForExport,
  readAloudForHome,
  readAloudPracticeRecord,
} from "./lib/topik/adapter/read-aloud-store"
export type { ReadAloudFeedback } from "./lib/topik/read-aloud/feedback"
export type { KoreanAtHome } from "./lib/topik/adapter/korean-at-home"
export type { LensRecordExport } from "./lib/topik/adapter/lens-record-store"
export {
  LENS_RECORD_MAX,
  lensRecordForExport,
  lensRecordKept,
  onLensRecordWritten,
} from "./lib/topik/adapter/lens-record-store"
export type {
  LensTakes,
  LensTakeSnapshot,
} from "./lib/topik/adapter/lens-takes"
export type { PracticeRecord } from "./lib/topik/read-aloud/records"

/** The quiz pane by stage; apps/www's panel-fit page mounts each stage directly. */
export { QuizPanel } from "./components/topik/quiz-panel"

/**
 * The phone's drama by state; apps/www's panel-fit page mounts it at a beat,
 * an open choice and an ending, through a resume point, and the record that
 * ending leaves, so it shows its review, with the ask an ending offers.
 */
export { DramaLesson } from "./components/topik/handheld/drama-lesson"
export { AskScene } from "./components/topik/handheld/ask-scene"
export { lastDramaOf } from "./lib/topik/core/last-drama"

/** The read-aloud cards; apps/www's panel-fit page mounts them directly. */
export { PoolNote } from "./components/topik/read-aloud/pool-note"
export { RepCard } from "./components/topik/read-aloud/rep-card"
export { SetCard } from "./components/topik/read-aloud/set-card"

/** The handheld start screen, with the routine's feed; the panel-fit page mounts it. */
export { MaterialList } from "./components/topik/handheld/material-list"
export type { LessonItem } from "./lib/topik/core/lesson-feed"

/** The routine's marks and how it stands, for the Android app's status page. */
export {
  RoutineLegend,
  RoutineMarks,
  routineTone,
  useRoutineStatus,
} from "./components/topik/handheld/routine-status"
export type {
  RoutineShape,
  RoutineView,
  VoiceShape,
} from "./lib/topik/core/routine-status"

/** "What are you hungry for?"'s two screens; the panel-fit page mounts them. */
export {
  PortionAsk,
  PortionServed,
} from "./components/topik/handheld/portion-menu"
export type { Dish } from "./lib/topik/core/portion"
export type {
  SceneAsk,
  SceneAskSnapshot,
} from "./lib/topik/adapter/next-scene-ask"
/** The shop (KP4), which the ui-fit phone page mounts on its own. */
export { ShopScreen } from "./components/topik/handheld/shop"
export type { Lookup } from "./lib/topik/shop"
export type { Heard, ShopPort } from "./lib/topik/shop/runtime"
export type {
  SceneNote,
  SceneVoice,
  SceneVoiceSnapshot,
} from "./lib/topik/adapter/scene-voice"

/** How much of each bounded record is kept; Settings shows it (SM2, #2121). */
export type { TopikKeptCounts } from "./lib/topik/adapter/kept-counts"
export { topikKeptCounts } from "./lib/topik/adapter/kept-counts"
