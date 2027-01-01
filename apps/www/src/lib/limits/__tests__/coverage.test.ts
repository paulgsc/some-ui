/**
 * No limit in code without a row on a Settings page (SM2, #2121): every
 * bound the scan below finds is a source of a row in `LIMIT_ROWS`, or is
 * listed in `NOT_SHOWN` with why; and every source and listing names a bound
 * the scan still finds, so neither list outlives the code.
 *
 * The scan reads the stores' code (`apps/www/src/lib` and each
 * `packages/ui/<pkg>/src/lib`) for the three shapes a bound takes there:
 *
 * - the limit a `boundedList(key, limit, …)` or `heldList({ max })` is given;
 * - the `maxBytes` an audio shelf (`savingShelf`, `blobShelf`) is given,
 *   unless it is uncapped (`Number.POSITIVE_INFINITY`);
 * - a constant named as a bound: `MAX_…`, or ending `_LIMIT`, `_KEPT`,
 *   `_CAP`, `_BUDGET`, `_DAYS`, `_TTL_MS`, `_MAX` or `_MAX_BYTES`;
 * - each content kind's cap in core-utils' `CONTENT_CACHES` (#3983), read
 *   from the table itself, so a new kind needs a row;
 * - each copy of home's in `COPIES`' (HOME-STATE, #4050), from the table too.
 *
 * What it cannot see: a bound written as a bare number, or under a name of
 * another shape, in a store that keeps its own list. No test can tell a
 * number that bounds what is kept from any other number, so that stays
 * review's: name a new bound in one of the shapes above.
 */
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

import { CONTENT_CACHES } from "@some-ui/core-utils"

import { COPIES } from "@/lib/home-link/copy-keys"
import { LIMIT_ROWS } from "@/lib/limits"

/** Where every content cache names its cap (`ContentKind`, #3983). */
const CONTENT_CACHE = "packages/core-utils/src/lib/content-cache.ts"

/** Where every copy of home's names its bytes. */
const COPY_KEYS = "apps/www/src/lib/home-link/copy-keys.ts"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../../../..")

const ONE_ITEM = "A bound on one item's size, not on how much is kept."
const TIME = "A time, pace or window in use, not a bound on what is kept."
const NOT_A_BOUND = "A name the scan matches that bounds nothing."
const DESK =
  "Each desk's room for audio: as many full-length takes as its cap, which the desk's own row shows."

const COPY =
  "A copy of what home holds that this phone lacks (HOME-STATE, #4050): never the record, which home keeps."

/** Bounds no Settings page shows, each with why. */
const NOT_SHOWN: Readonly<Record<string, string>> = {
  "packages/ui/game-week/src/lib/room.ts#BITES_WAITING_MS_MAX":
    "The game bites' limit on audio waiting for home (GWR1, #2264): its row on Settings' limits waits on #3977's limits table and the owner's say on it (#3984).",
  "apps/www/src/lib/clock/record.ts#MAX_APPS":
    "A bound on one stretch of phone use (C2256): a stretch naming more than 24 apps doesn't read, as home holds none, and the phone names at most the 24 it used most (UsageSignal.MAX_APPS). Not a bound on how many stretches are kept.",
  "apps/www/src/lib/clock/usage.ts#USAGE_DAYS": TIME,
  [`${COPY_KEYS}#COPIES.clock`]: COPY,
  [`${COPY_KEYS}#COPIES.leetype`]: COPY,
  [`${COPY_KEYS}#COPIES.studySessions`]: COPY,
  [`${COPY_KEYS}#COPIES.roundLog`]: COPY,
  [`${COPY_KEYS}#COPIES.workWeeks`]: COPY,
  [`${COPY_KEYS}#COPIES.shelf`]: COPY,
  "apps/www/src/lib/device-backend/shelf-cache/index.ts#CACHE_MAX_BYTES": COPY,
  [`${COPY_KEYS}#COPIES.episodeNotes`]: COPY,
  [`${COPY_KEYS}#COPIES.reflections`]: COPY,
  "apps/www/src/lib/session-reflection/index.ts#LET_GO_KEPT":
    "How many written reflections let go here the phone remembers by id, so home's copy doesn't bring them back (C2877): never the record, which home keeps.",
  [`${COPY_KEYS}#COPIES.sessionNotes`]: COPY,
  "apps/www/src/lib/session-reflection/index.ts#ANSWERS_LET_GO_KEPT":
    "How many sets of quick answers let go here the phone remembers by id, so home's copy doesn't bring them back (NRB1): never the record, which home keeps.",
  "apps/www/src/lib/study-sessions/let-go.ts#SESSIONS_LET_GO_KEPT":
    "How many finished study sessions let go here the phone remembers, by when each was made, so home's copy doesn't bring them back (C3004): never the record, which home keeps.",
  "apps/www/src/lib/device-backend/sessions-left/index.ts#LEFT_KEPT":
    "How many study sessions that left the phone, for home or let go by hand, it remembers by their ids (SOL1, SLG1), never the record, which home keeps: past it one shows as another phone's.",
  [`${COPY_KEYS}#COPIES.roundPlayed`]:
    "Home's answer over every sitting of Rust Rounds' cards (HS8, #4277), never the record: past it the cards' menu says what this phone can't tell (WORDS.newNotKnown).",
  "apps/www/src/lib/clock/record.ts#WORD_MAX":
    "Home's own bound on one word of a Clock record (paulgsc/server MAX_WORD_UNITS): an id, a mode's path, and a mode's name, said by the refusal that meets it (MODE_WORDS, long-name). A bound on one word, not on how much is kept.",
  "apps/www/src/lib/clock/mode-basket.ts#RING_MAX":
    "How many modes a ring of Clock's dial holds: the shape of the tree in code, not a bound on what is kept.",
  "apps/www/src/lib/held-list/index.ts#max":
    "The limit its store gives it, listed where the store does.",
  "apps/www/src/lib/takes-desk/index.ts#max": DESK,
  "apps/www/src/lib/takes-desk/index.ts#maxBytes(options.limits)": DESK,
  "apps/www/src/lib/take-conveyor/model.ts#LABELS_MAX": ONE_ITEM,
  "apps/www/src/lib/cooking/board.ts#TRAINS_MAX":
    "How many trains the Cooking page draws at once (C1118): nothing is kept or dropped, and a run with more says so on the page.",
  "apps/www/src/lib/snips-desk/index.ts#NOTE_MAX": ONE_ITEM,
  "apps/www/src/lib/home-link/copy-keys.ts#COPIES.quickfirePicks":
    "A copy of the picks home holds: the oldest go from the copy, never from home.",
  "packages/ui/topik/src/lib/topik/shop/index.ts#WORDS_MAX":
    "Home's own bound on one hunch's words (server hunch::MAX_WORDS_CHARS): longer words heard are cut to it, as home cuts them, and the field takes no more.",
  "apps/www/src/lib/phone-name/index.ts#NAME_MAX":
    "Home's own bound on a phone's name (C498), said where the name is typed: under the pairing form's field (PAIR_FORM.nameRefused) and the lan web's Rename field (PHONES.nameHint).",
  "apps/www/src/lib/cards-essay-key.ts#MAX_ESSAY_KEY":
    "Not a bound on anything the person makes: home names each cards essay, and a key past home's own longest opens no page, as home would serve none.",
  "packages/ui/soundbites/src/lib/policy.ts#SOUNDBITE_LIMIT":
    "Soundbites: its own screen shows how many of six are kept, beside the recorder, and which one the next replaces.",
  "packages/ui/soundbites/src/lib/policy.ts#SOUNDBITES_MAX_BYTES":
    "Soundbites' room for audio: six full minutes, which its count of six shows on its own screen.",
  "packages/ui/soundbites/src/lib/policy.ts#JOURNAL_TAKES_MAX_BYTES":
    "Studio's takes: its own screen shows the time used against its budget.",
  "apps/www/src/lib/home-link/deleted-here.ts#DELETED_HERE_MAX":
    "Which recordings deleted for good this phone still has a copy of to let go (DHG1): each goes with its copy, and 5,000 is far past what a phone holds. Never a record the person keeps.",
  "apps/www/src/lib/home-link/refused-records.ts#TOLD_CAP":
    "Which refusals of home's the app has said once: forgetting one means being told again, never a record the person keeps.",
  "apps/www/src/lib/home-link/shelf-removals.ts#PAIRINGS_KEPT":
    "Of how many pairings the phone keeps which shelf items were removed by hand: an older one's no run would send, and home still has the item (SHF1).",
  "apps/www/src/lib/session-stop/index.ts#NOTES_KEPT":
    "How many stops and counts stay here once home holds them: past it one leaves only for home's copy, and one home lacks stays (SS3).",
  "apps/www/src/lib/voice-home/model.ts#ASIDE_ANSWERED_MAX":
    "Which set-aside notes home has answered: forgetting one costs one more ask of home, never a mark.",
  "apps/www/src/lib/voice-home/model.ts#ASIDE_OWED_MAX":
    "Marks owed home that a note was set aside, once the note has left the phone: past it the oldest goes unsaid, on purpose, as no ordinary use was found to reach it (#2122); not a record the person keeps.",
  "packages/ui/soundbites/src/lib/policy.ts#SOUNDBITE_TAKE_MAX_BYTES": ONE_ITEM,
  "apps/www/src/lib/leetype-takes/index.ts#MAX_MS": ONE_ITEM,
  "apps/www/src/lib/idea-takes/index.ts#MAX_MS": ONE_ITEM,
  "apps/www/src/lib/library-takes/index.ts#MAX_MS": ONE_ITEM,
  "apps/www/src/lib/episode-feedback/video-notes/takes.ts#MAX_MS": ONE_ITEM,
  "apps/www/src/lib/pinch-zoom/model.ts#MAX_SCALE": NOT_A_BOUND,
  "apps/www/src/lib/session-reflection/policy.ts#REFLECTION_TEXT_MAX": ONE_ITEM,
  "apps/www/src/lib/clock/records.ts#CLOCK_NOTE_MAX": ONE_ITEM,
  "apps/www/src/lib/clock/plan.ts#LABEL_NOTE_MAX": ONE_ITEM,
  "apps/www/src/lib/clock/sittings-asks.ts#WINDOW_DAYS": TIME,
  "apps/www/src/lib/clock/sittings-asks.ts#ASKED_MAX":
    "Home's own bound on how many affordances one read of the sittings names: more are asked in groups of it, and nothing is refused or dropped.",
  "apps/www/src/lib/file-host-config/client.ts#DETAIL_LIMIT": ONE_ITEM,
  "packages/ui/aph/src/lib/draft.ts#MAX_DIGITS": ONE_ITEM,
  "packages/ui/auth/src/lib/schemas.ts#MAX_PASSWORD_LENGTH": ONE_ITEM,
  "packages/ui/burn-ins/src/lib/captions/timing.ts#MAX_ROWS": ONE_ITEM,
  "packages/ui/burn-ins/src/lib/title-bar.ts#MAX_CHIPS": ONE_ITEM,
  "packages/ui/interview-week/src/lib/faults/read.ts#READ_WORDS_MAX": ONE_ITEM,
  "packages/ui/interview-week/src/lib/faults/words.ts#WORDS_MAX": ONE_ITEM,
  "packages/ui/interview-week/src/lib/week/index.ts#SLUG_MAX": ONE_ITEM,
  "packages/ui/interview-week/src/lib/reading/owed.ts#REASONS_DAYS":
    "How long the Quickfire routine looks for a reading asked for in a card's reason (C3158). The phone keeps nothing by it.",
  "packages/ui/interview-week/src/lib/reading/owed.ts#UNHEARD_DAYS":
    "How long the Quickfire routine waits for a reflection to be heard again (C3158). The phone keeps nothing by it.",
  "packages/ui/interview-week/src/lib/week/index.ts#QUESTIONS_MAX": ONE_ITEM,
  "packages/ui/interview-week/src/lib/week/index.ts#CARDS_MAX": ONE_ITEM,
  "packages/ui/interview-week/src/lib/week/index.ts#RESEARCH_MAX": ONE_ITEM,
  "packages/ui/interview-week/src/lib/monday/window.ts#FACTS_DAYS": TIME,
  "packages/ui/interview-week/src/lib/monday/window.ts#FETCH_DAYS": TIME,
  "packages/ui/game-week/src/lib/bite.ts#MAX_LINE_CHARS": ONE_ITEM,
  "packages/ui/leetype/src/lib/leetype/exercises/totality.ts#MAX_OBLIGATIONS_PER_ROUTE":
    ONE_ITEM,
  "packages/ui/leetype/src/lib/leetype/exercises/corpus-lint.ts#MAX_PRESENTABLE_DIFFS":
    ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/lint/index.ts#LINE_WIDTH_CAP": ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/lint/index.ts#PROGRAM_LINE_CAP": ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/formats/index.ts#MAX_ID_CHARS": ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/formats/week.ts#SPEAK_TO_MAX": ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/formats/week.ts#TICKETS_MAX": ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/formats/week.ts#FORKS_MAX": ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/formats/week.ts#OPTIONS_MAX": ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/formats/week.ts#ACADEMY_MAX": ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/week-check/index.ts#WEEK_V1_MAX_BYTES":
    ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/week-check/index.ts#WEEK_V2_MAX_BYTES":
    ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/monday/values.ts#REPLY_PARAGRAPHS_MAX":
    ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/monday/values.ts#REPLY_BYTES_MAX": ONE_ITEM,
  "packages/ui/rust-rounds/src/lib/week-play/paste.ts#PASTE_MAX": ONE_ITEM,
  "packages/ui/soundbites/src/lib/idea/model.ts#TITLE_MAX": ONE_ITEM,
  "packages/ui/soundbites/src/lib/idea/model.ts#TYPED_MAX": ONE_ITEM,
  "packages/ui/soundbites/src/lib/library/model.ts#SEARCH_MAX": ONE_ITEM,
  "packages/ui/topik/src/lib/topik/core/last-drama/index.ts#NEXT_MAX": ONE_ITEM,
  "packages/ui/topik/src/lib/topik/core/last-drama/index.ts#HOOK_MAX": ONE_ITEM,
  "packages/ui/topik/src/lib/topik/core/morph-diff/index.ts#MAX_DIFF_LENGTH":
    ONE_ITEM,
  "packages/ui/topik/src/lib/topik/read-aloud/lens/items/index.ts#MAX_PROBES":
    ONE_ITEM,
  "apps/www/src/lib/pull-refresh/model.ts#MAX_PX": TIME,
  "apps/www/src/lib/tenant/transfer-lock/index.ts#LEASE_TTL_MS": TIME,
  "apps/www/src/lib/jobs/briefs.ts#CALLED_OFF_DAYS": TIME,
  "apps/www/src/lib/jobs/course.ts#NO_REPLY_DAYS": TIME,
  "apps/www/src/lib/jobs/voice-forms.ts#MAX_ANSWER_VOICE":
    "How many recordings one no names; any before them go home beside it.",
  "apps/www/src/lib/jobs/model.ts#UNTOUCHED_MAX":
    "Home's own bound on the days a decisions file's share names (paulgsc/server#1792): a share of more names none, and the file still says them all. Not a bound on what is kept.",
  "apps/www/src/lib/loc-report/collect.ts#WINDOW_DAYS": TIME,
  "packages/ui/aph/src/lib/model.ts#BACKFILL_DAYS": TIME,
  "packages/ui/topik/src/lib/topik/core/portion/index.ts#DUE_DAYS": TIME,
  "packages/ui/topik/src/lib/topik/read-aloud/timing/index.ts#MAX_TURN_MS":
    TIME,
  "packages/ui/topik/src/lib/topik/read-aloud/timing/index.ts#MAX_SPEECH_MS":
    TIME,
  "packages/ui/topik/src/lib/topik/read-aloud/timing/index.ts#MAX_ECHO_MS":
    TIME,
  "packages/ui/topik/src/lib/topik/read-aloud/timing/index.ts#MAX_SCREEN_MS":
    TIME,
  "packages/ui/topik/src/lib/topik/read-aloud/timing/index.ts#PACE_MAX": TIME,
  "packages/ui/topik/src/lib/topik/read-aloud/set-machine/index.ts#MAX_RETURNS":
    TIME,
  "apps/www/src/lib/jobs/runtime.ts#DRAFT_NOT_KEPT": NOT_A_BOUND,
  "apps/www/src/lib/jobs/runtime.ts#NOT_KEPT": NOT_A_BOUND,
  "apps/www/src/lib/home-link/kept-model.ts#INITIAL_KEPT": NOT_A_BOUND,
  "apps/www/src/lib/home-link/write-order.ts#MOST_KEPT": NOT_A_BOUND,
  "packages/ui/game-week/src/lib/bite.ts#MAX_OFFSET_MS":
    "The clock offset a bite carries home, within what home takes: a range on one field, not a bound on what is kept.",
  "apps/www/src/lib/studio-index/words.ts#FEED_KEPT": NOT_A_BOUND,
  "packages/ui/rust-rounds/src/lib/home/index.ts#NOT_KEPT": NOT_A_BOUND,
  "packages/ui/rust-rounds/src/lib/weeks/index.ts#NOT_KEPT": NOT_A_BOUND,
  "packages/ui/soundbites/src/lib/studio/words.ts#NOTHING_KEPT": NOT_A_BOUND,
  "packages/ui/leetype/src/lib/leetype/authored-rounds/index.ts#COUNT_AT_LEAST_MAX":
    NOT_A_BOUND,
}

const NAMED =
  /^(?:export )?const ((?:MAX_[A-Z0-9_]+)|(?:[A-Z][A-Z0-9_]*(?:_LIMIT|_KEPT|_CAP|_BUDGET|_DAYS|_TTL_MS|_MAX|_MAX_BYTES)))\b/gm
const LISTED = /\bboundedList\(\s*[^,]+?,\s*([\w.]+)/g
const HELD = /\bheldList\(\{[^}]*?\b(?:max:\s*)?((?<=max:\s*)[\w.]+|max),/g
const SHELVED =
  /\b(?:savingShelf|blobShelf)\(\{[^}]*?maxBytes:\s*([\w.]+(?:\([^)]*\))?)/g

function sourceFiles(dir: string): Array<string> {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter(
      (file) =>
        /\.tsx?$/.test(file) &&
        !/(^|\/)(__tests__|node_modules)\//.test(file) &&
        !/\.test\.tsx?$/.test(file)
    )
    .map((file) => join(dir, file))
}

function scannedDirs(): Array<string> {
  const ui = join(ROOT, "packages/ui")
  return [
    join(ROOT, "apps/www/src/lib"),
    ...readdirSync(ui)
      .map((pkg) => join(ui, pkg, "src/lib"))
      .filter((dir) => {
        try {
          return readdirSync(dir).length > 0
        } catch {
          return false
        }
      }),
  ]
}

/** Each content kind's cap, as `<path>#CONTENT_CACHES.<kind>`. */
const contentCaps = (): Array<string> =>
  Object.keys(CONTENT_CACHES).map(
    (kind) => `${CONTENT_CACHE}#CONTENT_CACHES.${kind}`
  )

/** Each copy of home's, as `<path>#COPIES.<id>`. */
const copyCaps = (): Array<string> =>
  Object.keys(COPIES).map((id) => `${COPY_KEYS}#COPIES.${id}`)

/** Every bound the scan finds, as `<path>#<name>`. */
function boundsInCode(): Set<string> {
  const found = new Set<string>([...contentCaps(), ...copyCaps()])
  for (const file of scannedDirs().flatMap(sourceFiles)) {
    const text = readFileSync(file, "utf8")
    const path = relative(ROOT, file)
    for (const pattern of [NAMED, LISTED, HELD, SHELVED]) {
      for (const match of text.matchAll(pattern)) {
        const name = match[1]
        if (name !== "Number.POSITIVE_INFINITY") {
          found.add(`${path}#${name}`)
        }
      }
    }
  }
  return found
}

describe("every limit in code has a row", () => {
  const found = boundsInCode()
  const shown = new Set(LIMIT_ROWS.flatMap((row) => row.sources))

  it("scans the stores", () => {
    expect(found.size).toBeGreaterThan(30)
    expect(found).toContain(
      "apps/www/src/lib/session-reflection/index.ts#SHARED_LIMIT"
    )
  })

  it("shows each bound it finds, or says why not", () => {
    const unlisted = [...found].filter(
      (key) => !shown.has(key) && !Object.hasOwn(NOT_SHOWN, key)
    )
    expect(unlisted).toEqual([])
  })

  it("lists no bound the code no longer has", () => {
    const gone = [...shown, ...Object.keys(NOT_SHOWN)].filter(
      (key) => !found.has(key)
    )
    expect(gone).toEqual([])
  })

  it("shows every content kind's cap on a row", () => {
    for (const cap of contentCaps()) expect(shown).toContain(cap)
  })

  it("lists a bound once: shown or not", () => {
    expect([...shown].filter((key) => Object.hasOwn(NOT_SHOWN, key))).toEqual(
      []
    )
  })
})
