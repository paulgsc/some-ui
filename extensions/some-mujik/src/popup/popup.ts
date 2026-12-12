// Standalone popup script. No shared imports with content.ts / background.ts.

import "./popup.css"

// ── DOM refs ──────────────────────────────────────────────────────────────────
// oxlint-disable-next-line typescript/consistent-type-assertions
const toggleEl = document.getElementById("toggle-enabled") as HTMLInputElement
// oxlint-disable-next-line typescript/consistent-type-assertions
const statusDot = document.getElementById("status-dot") as HTMLDivElement
// oxlint-disable-next-line typescript/consistent-type-assertions
const statusText = document.getElementById("status-text") as HTMLSpanElement

// ── Helpers ───────────────────────────────────────────────────────────────────

function setStatus(active: boolean, label?: string): void {
  statusDot.classList.toggle("status-dot--active", active)
  statusText.textContent =
    label ?? (active ? "Overlay active" : "Overlay hidden")
}

/* oxlint-disable no-restricted-globals */
function sendToContentScript(msg: object): Promise<unknown> {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0]
      if (!tab?.id) {
        resolve({ error: "No active tab" })
        return
      }
      chrome.tabs.sendMessage(tab.id, msg, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ error: chrome.runtime.lastError.message })
        } else {
          resolve(response)
        }
      })
    })
  })
}
/* oxlint-enable no-restricted-globals */

// ── Init: query current state from content script ─────────────────────────────
async function init(): Promise<void> {
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-explicit-any
  const res = (await sendToContentScript({ type: "ytmo:get-state" })) as any

  if (res?.error) {
    // Not on a YouTube tab or content script not injected
    toggleEl.checked = false
    toggleEl.disabled = true
    setStatus(false, "Not on YouTube")
    return
  }

  toggleEl.checked = res?.enabled ?? true
  // oxlint-disable-next-line typescript/no-unsafe-argument
  setStatus(res?.enabled ?? true)
}

// ── Toggle handler ────────────────────────────────────────────────────────────
// oxlint-disable-next-line typescript/no-misused-promises
toggleEl.addEventListener("change", async () => {
  const enabled = toggleEl.checked
  setStatus(false, "Updating…")
  /* oxlint-disable typescript/consistent-type-assertions, typescript/no-explicit-any */
  const res = (await sendToContentScript({
    type: "ytmo:set-enabled",
    payload: enabled,
  })) as any
  /* oxlint-enable typescript/consistent-type-assertions, typescript/no-explicit-any */

  if (res?.error) {
    setStatus(false, "Error — reload tab")
  } else {
    setStatus(enabled)
  }
})

// ── Run ───────────────────────────────────────────────────────────────────────
void init()
