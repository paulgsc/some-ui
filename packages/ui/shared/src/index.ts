export * from "./components"
//
export * from "./lib/short-window"
export { speakAbout, useSpeakAbout } from "./lib/speak-about"
export type { CodeLanguage, CodeToken } from "./lib/code-tokens"
export { tokenizeCode } from "./lib/code-tokens"
export type { ShelfItem, ShelfPort } from "./lib/shelf"
export { keepWithoutReplacing, plainShelfKey } from "./lib/shelf"
export type { Deck, PagerState, Turn } from "./lib/pager"
export { lockOf, offsetOf, SLOP_PX } from "./lib/pager"
export type { PagerRuntime } from "./lib/pager/runtime"
export { CLAIMS_POINTER, claimsAxis, createPager } from "./lib/pager/runtime"
export type { DrawOptions } from "./lib/draw-nodes"
export { drawNodes } from "./lib/draw-nodes"
export type { FramePort, LoopClock } from "./lib/loop-clock"
export {
  createLoopClock,
  FRAME_MS,
  LOOP_FPS,
  LOOP_MS,
  loopTimeAt,
  STILL_MS,
} from "./lib/loop-clock"
export type { DotMeaning } from "./lib/dot-meaning"
export { DOT_MEANINGS, dotClass } from "./lib/dot-meaning"
export type { Prompter, PrompterEvent } from "./lib/teleprompter"
export {
  bandOf,
  DEFAULT_PACE_WPM,
  heardOf,
  NO_PROMPTER,
  PACE_STEP_WPM,
  paceOf,
  phrasesOf,
  stepPace,
  stepPrompter,
  totalOf,
} from "./lib/teleprompter"
export type { Refusal, RoomPage, WayOut } from "./lib/refusal"
export { elsewhere, ROOM_PAGE_WORDS, toPage } from "./lib/refusal"
export type {
  AcrossEdge,
  ActEdge,
  Edge,
  NoEdge,
  OpenEdge,
  PreviewEdge,
  UpEdge,
} from "./lib/edges"
export type {
  AnyKind,
  CollectionKind,
  DeletePath,
  Filter,
  ManyAct,
  ManyDoes,
  Order,
  PageEdges,
  Picks,
  Plan,
  RowRole,
  Shown,
  ShownRow,
  View,
} from "./lib/collection"
export {
  allOrNone,
  declareKind,
  deletable,
  MANY_DOES,
  openingView,
  planAct,
  selectable,
  shownOf,
  toggled,
} from "./lib/collection"
export type {
  Figure,
  FigureKind,
  Measure,
  Narrowing,
  Part,
  PartGroup,
  PartValues,
} from "./lib/figure"
export {
  apartBy,
  declareFigures,
  inView,
  listOfFigure,
  measured,
  ownKey,
  pageOfView,
  partsOf,
  searchOfView,
  viewOfPage,
  viewOfSearch,
} from "./lib/figure"
export type { ManyRun } from "./lib/collection/runtime"
export { COLLECTION_WORDS } from "./lib/collection/words"
