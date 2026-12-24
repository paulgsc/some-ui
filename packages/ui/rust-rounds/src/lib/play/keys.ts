/**
 * The keys of Rust Rounds' kept records on the phone, apart from their
 * readers, so the Practice Home card's entry (`src/entry.ts`) names them
 * without loading the formats' schemas.
 */
export const LOG_KEY = "some-ui:rust-rounds.log"
export const HELD_KEY = "some-ui:rust-rounds.held"
export const PLACE_KEY = "some-ui:rust-rounds.place"
/** The homes sittings have left this phone for (HS8, `./store`'s `noteLeft`). */
export const LET_GO_KEY = "some-ui:rust-rounds.let-go"

/** The weeks the phone holds (RR13, `lib/weeks`). */
export const WEEKS_KEY = "some-ui:rust-rounds.weeks"
/** The weeks' published readings the phone keeps (RR40, `lib/readings`). */
export const READINGS_KEY = "some-ui:rust-rounds.readings"
/** The routine's replies the phone keeps, the open week's and the last's (RR40, `lib/replies`). */
export const REPLIES_KEY = "some-ui:rust-rounds.replies"
/** The weeks sent (RR13, `lib/week-play/store`). */
export const WEEK_SENT_KEY = "some-ui:rust-rounds.week-sent"
/** The week's takes, on apps/www's desk (`lib/rust-rounds`'s `rustWeekDesk`). */
export const WEEK_TAKES_KEY = "some-ui:rust-rounds.week-takes"
