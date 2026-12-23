/**
 * Where each kind's copy of home's is kept on the phone (`./home-copy`), in
 * one list, so each gives way to whatever else the phone keeps when its
 * storage is full (core-utils' `givesWay`): home still holds what a copy
 * did, and it is read again from the start, a session list `A_READ` at a
 * time (`./listed-copy`). `./lanes`, which the app's shell loads, names them
 * so before any screen that keeps a copy is opened.
 */
export const COPY_KEYS = {
  clock: "some-ui:clock-home-copy",
  leetype: "some-ui:leetype-home-copy",
  studySessions: "some-ui:study-sessions-home-copy",
  roundLog: "some-ui:rust-rounds.home-copy",
} as const
