/**
 * The study-nudge service worker, retired (#3691).
 *
 * The owner, 2026-12-05: "Phone only, retire presence and the web nudge".
 * The web no longer registers a worker or asks for push, but a browser that
 * registered the old one keeps it, and checks this URL for an update on its
 * next visit. So this file stays, and only undoes what the old worker did:
 *
 * 1. drops this browser's push subscription, so no push reaches it;
 * 2. closes any study nudge still showing;
 * 3. unregisters itself, so nothing of it is left.
 *
 * It has no `push`, `notificationclick` or `fetch` handler: with none, a
 * navigation never passes through it.
 */

/** The tag the old worker showed every nudge under. */
const NUDGE_TAG = "some-ui.study-nudge"

self.addEventListener("install", () => {
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const subscription = await self.registration.pushManager
        .getSubscription()
        .catch(() => null)
      if (subscription) await subscription.unsubscribe().catch(() => false)
      const shown = await self.registration
        .getNotifications({ tag: NUDGE_TAG })
        .catch(() => [])
      for (const notification of shown) notification.close()
      await self.registration.unregister()
    })()
  )
})
