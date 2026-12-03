/** The mailbox's JSON answers, never cached, and its refusals. */

export function answer(
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...headers },
  })
}

export function refuse(
  status: number,
  error: string,
  headers: Record<string, string> = {}
): Response {
  return answer(status, { error }, headers)
}
