/**
 * The phone's one way to open a WebSocket to its home server (GWB4, LA21 in
 * docs/learner-data-authority.md): Game day's, and the watch for what moved
 * on home (`./moved`). Native HTTP has no socket, so this is the one file besides the native-HTTP module that
 * reaches home, and the one that names `WebSocket` (LA1's exemption list).
 *
 * - **`wss:` only.** The pairing's token goes in the handshake, so a URL
 *   that is not `wss:` is refused before anything is opened.
 * - **The token is offered as a subprotocol** (`bearer.<token>`, beside
 *   the one it speaks), since a page cannot set `Authorization` on a socket;
 *   home answers the one it speaks alone.
 * - **It decides nothing.** `./socket-runtime` opens and closes it and hands
 *   on what it says.
 */

/** The subprotocols home answers: version 1 of each socket's messages. */
export type LiveProtocol = "game-week.v1" | "moved.v1"

/** A credentialed socket to a URL that is not `wss:`. Nothing was opened. */
class InsecureLiveError extends Error {
  constructor() {
    super("the home server's credential is sent over wss only")
    this.name = "InsecureLiveError"
  }
}

export type LiveSocket = {
  /** Sends one text frame, or nothing while the socket is not open. */
  send: (text: string) => void
  /** Closes it; `closed` is not called for a close asked for here. */
  close: () => void
}

export type LiveSocketEvents = {
  opened: () => void
  message: (text: string) => void
  /** Home closed it, or it failed: the close code (1006 for no answer). */
  closed: (code: number) => void
}

export function openLiveSocket(
  url: string,
  token: string,
  protocol: LiveProtocol,
  on: LiveSocketEvents
): LiveSocket {
  if (new URL(url).protocol !== "wss:") throw new InsecureLiveError()
  const socket = new WebSocket(url, [protocol, `bearer.${token}`])
  socket.onopen = (): void => on.opened()
  socket.onmessage = (event: MessageEvent): void => {
    if (typeof event.data === "string") on.message(event.data)
  }
  socket.onclose = (event: CloseEvent): void => on.closed(event.code)
  return {
    send(text): void {
      if (socket.readyState === WebSocket.OPEN) socket.send(text)
    },
    close(): void {
      socket.onopen = null
      socket.onmessage = null
      socket.onclose = null
      socket.close(1000)
    },
  }
}
