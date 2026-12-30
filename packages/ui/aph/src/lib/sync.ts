/**
 * One exchange with home for aph kept on home (`home.ts`): the outbox sent,
 * home's record read back into the store. Over a `send` port the app hands
 * in (its home link, apps/www `lib/home-link`), so this package makes no
 * request of its own and knows no address. The routes are paulgsc/server's
 * `routes/aph.rs`.
 *
 * In order:
 *
 * 1. the settings, when they changed here (`PUT /aph/settings`): home checks
 *    entries against its settings, so when it did not take them no entry
 *    goes;
 * 2. each waiting entry, once (`PUT /aph/entries/:id`): home answers with
 *    the entry as it now holds it, and the store lets go of its own copy
 *    only when that is the same entry, still unchanged here. A `422` is the
 *    entry refused, with why, and kept on the phone, to go again once home
 *    runs another version (RFA1). One home fails at keeps the ones after it:
 *    a later one can need it (one plain entry stands at a day's checkpoint),
 *    and home would refuse it before it;
 * 3. home's whole record (`GET /aph`), shown from then on, whether or not all
 *    of that went (STEP1, core-utils' `steps`).
 *
 * What an exchange learned is handed to the store as it ends, however it
 * ends: a throw part way (a stop, no answer) keeps what home already
 * confirmed, and everything else waiting.
 */
import type { HomeCall, HomeExchanged } from "@some-ui/core-utils"
import {
  inSteps,
  readAs,
  refusalOf,
  unexpectedAnswer,
} from "@some-ui/core-utils"
import { z } from "zod"

import type { HomeHeld, Outbox, Receipt } from "./home"
import type { AphStore } from "./store"
import { EntrySchema, HeldSchema, SettingsSchema } from "./stored"

const EntryAnswer = z.object({ entry: EntrySchema })
const SettingsAnswer = z.object({ settings: SettingsSchema })

type Mutable<T> = { -readonly [K in keyof T]: T[K] }
/** A `Receipt`, filled in as an exchange goes. */
type Learned = {
  -readonly [K in keyof Receipt]: Mutable<Receipt[K]>
}

/** Home's whole record (`GET /aph`), or how reading it ended. */
async function readHome(send: HomeCall): Promise<HomeHeld | HomeExchanged> {
  const answer = await send("GET", "/aph")
  if (answer.status === 401) return { kind: "forgotten" }
  const record = readAs(HeldSchema, answer.body)
  if (answer.status !== 200 || record === null) {
    return unexpectedAnswer("the record", answer.status)
  }
  return record
}

/** Steps 1 and 2. */
async function sendOut(
  box: Outbox,
  send: HomeCall,
  learned: Learned
): Promise<HomeExchanged> {
  if (box.settings !== null) {
    const answer = await send(
      "PUT",
      "/aph/settings",
      JSON.stringify(box.settings)
    )
    if (answer.status === 401) return { kind: "forgotten" }
    if (answer.status === 422) {
      return {
        kind: "failed",
        why: `home refused the settings: ${refusalOf(answer.body)}`,
      }
    }
    const settings = readAs(SettingsAnswer, answer.body)?.settings ?? null
    if (answer.status !== 200 || settings === null) {
      return unexpectedAnswer("the settings", answer.status)
    }
    learned.settings = settings
  }

  for (const entry of box.entries) {
    const answer = await send(
      "PUT",
      `/aph/entries/${encodeURIComponent(entry.id)}`,
      JSON.stringify(entry)
    )
    if (answer.status === 401) return { kind: "forgotten" }
    if (answer.status === 422) {
      learned.refused.push({ entry, why: refusalOf(answer.body) })
      continue
    }
    const held = readAs(EntryAnswer, answer.body)?.entry ?? null
    if (answer.status !== 200 || held === null) {
      return unexpectedAnswer("an entry", answer.status)
    }
    learned.held.push(held)
  }
  return { kind: "synced" }
}

/**
 * Home's record laid over the store, unless a send's receipt or another read
 * reached the store while it was out, so it may be older than what shows: then
 * it is asked for once more, since a request may wait its turn and which came
 * first isn't known, and dropped where that is overtaken too. That is judged
 * and the record applied in one step, with nothing awaited between, since two
 * answers can land together. `onRecord` runs just before, and false from it
 * leaves the store as it is.
 */
async function layLatest(
  store: AphStore,
  send: HomeCall,
  onRecord: () => boolean = () => true
): Promise<HomeExchanged> {
  const ask = async (isLast: boolean): Promise<HomeExchanged> => {
    const before = store.exchanges()
    const record = await readHome(send)
    if ("kind" in record) return record
    const isOvertaken = store.exchanges() !== before
    if (isOvertaken && !isLast) return ask(true)
    if (!onRecord() || isOvertaken) return { kind: "synced" }
    return store.pulled(record)
      ? { kind: "synced" }
      : { kind: "failed", why: "home's record breaks one of aph's rules" }
  }
  return ask(false)
}

/** Step 3. */
const readBack = (
  store: AphStore,
  send: HomeCall,
  learned: Learned,
  stands: () => boolean
): Promise<HomeExchanged> =>
  layLatest(store, send, () => {
    // `exchangeWithHome` drops what was learned, too.
    if (!stands()) return false
    // First, so what home just took is no longer laid over its record.
    store.sent(learned)
    learned.held = []
    learned.refused = []
    learned.settings = null
    return true
  })

async function exchange(
  store: AphStore,
  send: HomeCall,
  learned: Learned,
  stands: () => boolean
): Promise<HomeExchanged> {
  const box = store.outbox()
  if (box === null) return { kind: "synced" }
  return inSteps([
    (): Promise<HomeExchanged> => sendOut(box, send, learned),
    (): Promise<HomeExchanged> => readBack(store, send, learned, stands),
  ])
}

/**
 * Steps 1 to 3 through `send`. Throws what `send` throws. What was learned is
 * dropped once the phone no longer `stands` under the pairing it was sent by
 * (signed out, or paired anew, before the run ended): the home it has now may
 * hold none of it (LOA1).
 */
export async function exchangeWithHome(
  store: AphStore,
  send: HomeCall,
  stands: () => boolean
): Promise<HomeExchanged> {
  const by = store.outbox()?.by ?? null
  const learned: Learned = { settings: null, held: [], refused: [], by }
  try {
    return await exchange(store, send, learned, stands)
  } finally {
    const { settings, held, refused } = learned
    const isAny = settings !== null || held.length > 0 || refused.length > 0
    if (isAny && stands()) {
      store.sent(learned)
    }
  }
}

/**
 * Home's whole record read into the store, nothing sent (AR1): what aph's
 * screens ask while they are open, beside the queue, so home's history
 * shows while the drain waits. Before aph is kept on home, there is nothing
 * to read. A record that a send's receipt or another read overtook may be
 * older than what shows, so it is asked for once more, and dropped where that
 * is overtaken too. Throws what `send` throws.
 */
export async function readFromHome(
  store: AphStore,
  send: HomeCall
): Promise<HomeExchanged> {
  if (store.where().kind !== "home") return { kind: "synced" }
  return layLatest(store, send)
}
