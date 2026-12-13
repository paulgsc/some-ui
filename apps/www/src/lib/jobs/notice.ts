/**
 * Whether home tells this phone of something, per kind of notice (RUN5,
 * #2068; #3789), as a value: what the person wants of each kind, the one
 * token the phone's push service gave it, and which token home holds for
 * each kind (paulgsc/server `PUT` and `DELETE /jobs/notice`, RUN4). Pure:
 * `./runtime` asks the push service for a token, and `./home` files what
 * `noticeFiling` says, so the record never says home holds a token it was
 * not told.
 *
 * The kinds are a closed family (`NOTICE_KINDS`): the morning run is in, and
 * a reply waits on me. One permission ask and one token serve every kind.
 * The token names this install of the app to Google; it lives in the Jobs
 * record so a reload need not ask again, and goes nowhere but home.
 */
import { assertNever } from "@some-ui/core-utils"

/** What home can tell this phone of, in the order Settings shows them. */
export const NOTICE_KINDS = ["run", "reply"] as const

export type NoticeKind = (typeof NOTICE_KINDS)[number]

/** One kind of notice. */
export type NoticeOfKind = {
  /** The person turned it on. */
  readonly wanted: boolean
  /** The token home holds for this kind, as home last answered. */
  readonly filed: string | null
  /**
   * Home answered that it doesn't offer this kind yet (a home from before
   * it). Asked again each time Jobs reaches home, until it files.
   */
  readonly unoffered: boolean
}

export type NoticeState = {
  /** This phone's token, once the push service gave one. */
  readonly token: string | null
  readonly kinds: Readonly<Record<NoticeKind, NoticeOfKind>>
}

const OFF: NoticeOfKind = { wanted: false, filed: null, unoffered: false }

export const NO_NOTICE: NoticeState = {
  token: null,
  kinds: { run: OFF, reply: OFF },
}

export type NoticeAction =
  | { type: "notice-wanted"; kind: NoticeKind; wanted: boolean }
  /** The push service's token, or none (home refused it as no token). */
  | { type: "notice-token"; token: string | null }
  /** Home answered: it holds `token` for `kind`, or none. */
  | { type: "notice-filed"; kind: NoticeKind; token: string | null }
  /** Home answered: it holds nothing under `token`, of any kind. */
  | { type: "notice-withdrawn"; token: string }
  /** Home answered that it doesn't offer `kind` yet: it holds none of it. */
  | { type: "notice-unoffered"; kind: NoticeKind }

function withKind(
  n: NoticeState,
  kind: NoticeKind,
  next: NoticeOfKind
): NoticeState {
  const was = n.kinds[kind]
  return was.wanted === next.wanted &&
    was.filed === next.filed &&
    was.unoffered === next.unoffered
    ? n
    : { ...n, kinds: { ...n.kinds, [kind]: next } }
}

export function stepNotice(n: NoticeState, a: NoticeAction): NoticeState {
  switch (a.type) {
    case "notice-wanted": {
      // Turned off or on again, what home said of the kind before is asked
      // afresh.
      const was = n.kinds[a.kind]
      return was.wanted === a.wanted
        ? n
        : withKind(n, a.kind, { ...was, wanted: a.wanted, unoffered: false })
    }
    case "notice-token": {
      return n.token === a.token ? n : { ...n, token: a.token }
    }
    case "notice-filed": {
      return withKind(n, a.kind, {
        ...n.kinds[a.kind],
        filed: a.token,
        unoffered: false,
      })
    }
    case "notice-withdrawn": {
      return NOTICE_KINDS.reduce(
        (m, kind) =>
          m.kinds[kind].filed === a.token
            ? withKind(m, kind, { ...m.kinds[kind], filed: null })
            : m,
        n
      )
    }
    case "notice-unoffered": {
      return withKind(n, a.kind, {
        ...n.kinds[a.kind],
        filed: null,
        unoffered: true,
      })
    }
    default: {
      return assertNever(a)
    }
  }
}

/**
 * One request home is owed, or none. `kind` is the kind it settles; a
 * `DELETE` of `null` takes back every kind home holds under the token.
 */
export type NoticeFiling =
  | {
      readonly method: "PUT"
      readonly token: string
      readonly kind: NoticeKind
    }
  | {
      readonly method: "DELETE"
      readonly token: string
      readonly kind: NoticeKind | null
    }
  | null

/**
 * What home is owed next: first a token it holds that is no longer this
 * phone's (taken back for every kind), then a kind turned off, then a kind
 * turned on. `passed`: kinds home said this exchange it doesn't offer, not
 * asked again until the next.
 */
export function noticeFiling(
  n: NoticeState,
  passed: ReadonlyArray<NoticeKind> = []
): NoticeFiling {
  for (const kind of NOTICE_KINDS) {
    const { filed } = n.kinds[kind]
    if (filed !== null && filed !== n.token) {
      return { method: "DELETE", token: filed, kind: null }
    }
  }
  for (const kind of NOTICE_KINDS) {
    const { wanted, filed } = n.kinds[kind]
    if (filed !== null && !wanted) {
      // Alone under its token, it is taken back as every kind, which a home
      // from before the kinds understands too.
      const alone = NOTICE_KINDS.every(
        (other) => other === kind || n.kinds[other].filed !== filed
      )
      return { method: "DELETE", token: filed, kind: alone ? null : kind }
    }
  }
  for (const kind of NOTICE_KINDS) {
    const { wanted, filed } = n.kinds[kind]
    if (
      wanted &&
      n.token !== null &&
      filed !== n.token &&
      !passed.includes(kind)
    ) {
      return { method: "PUT", token: n.token, kind }
    }
  }
  return null
}

/**
 * The kind a filing names to home, or none. The run's notice goes without
 * one, home's default, so a home from before the kinds still takes it.
 */
export function namedKind(
  filing: NonNullable<NoticeFiling>
): NoticeKind | null {
  return filing.method === "PUT" && filing.kind === "run" ? null : filing.kind
}

/** The filing's body: the token, and the kind it names. */
export function noticeBody(filing: NonNullable<NoticeFiling>): string {
  const kind = namedKind(filing)
  return JSON.stringify(
    kind === null ? { token: filing.token } : { token: filing.token, kind }
  )
}

/** What home answered a filing: it did it, `422`, or `404`. */
export type NoticeAnswered = "done" | "refused" | "absent"

/** What a filing's answer comes to, for the exchange and the record. */
export type NoticeAfter =
  /** A home from before the notice: nothing more this exchange. */
  | { readonly kind: "absent" }
  /** Send `filing` in its place, before anything else owed. */
  | { readonly kind: "again"; readonly filing: NonNullable<NoticeFiling> }
  | {
      readonly kind: "took"
      /** What the record takes. */
      readonly action: NoticeAction
      /** A kind home doesn't offer yet, not asked again this exchange. */
      readonly passed: NoticeKind | null
      /** Home won't take the token itself: worth reporting. */
      readonly refused: boolean
    }

const took = (
  action: NoticeAction,
  passed: NoticeKind | null = null,
  refused = false
): NoticeAfter => ({ kind: "took", action, passed, refused })

/**
 * What home's answer to `filing` comes to. A `422` to a filing that names
 * its kind is a home from before the kinds (which reads the kind as a field
 * it doesn't know, and says the token is not one), or a kind a newer home
 * doesn't know: a `PUT` is not offered yet; a `DELETE` is sent again as
 * every kind, since such a home holds at most the run's notice under the
 * token, so it does stop. A `422` to one that names none is a token home
 * won't take.
 */
export function noticeAfter(
  filing: NonNullable<NoticeFiling>,
  answered: NoticeAnswered
): NoticeAfter {
  if (answered === "absent") return { kind: "absent" }
  if (answered === "refused") {
    const named = namedKind(filing)
    if (named !== null) {
      return filing.method === "PUT"
        ? took({ type: "notice-unoffered", kind: named }, named)
        : {
            kind: "again",
            filing: { method: "DELETE", token: filing.token, kind: null },
          }
    }
    if (filing.method === "PUT") {
      return took({ type: "notice-token", token: null }, null, true)
    }
  }
  if (filing.kind === null) {
    return took({ type: "notice-withdrawn", token: filing.token })
  }
  return took({
    type: "notice-filed",
    kind: filing.kind,
    token: filing.method === "PUT" ? filing.token : null,
  })
}
