// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** A minimal `chrome.tabs.Tab` for tests, with `over` applied. */
export const tab = (over: Partial<chrome.tabs.Tab> = {}): chrome.tabs.Tab => ({
  id: 1,
  index: 0,
  active: false,
  discarded: false,
  frozen: false,
  autoDiscardable: true,
  pinned: false,
  highlighted: false,
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- `chrome.tabs.Tab` still requires `selected`
  selected: false,
  incognito: false,
  windowId: 1,
  groupId: -1,
  lastAccessed: Date.now(),
  ...over,
})
