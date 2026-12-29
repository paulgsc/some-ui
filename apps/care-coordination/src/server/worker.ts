import { handleApi } from "@/server/api"
import { createStore } from "@/server/store"
import type { SqlDatabase } from "@/server/store"

// The build replaces the asset marker with the compiled client assets.
declare const __CARE_ASSETS__: Record<string, { body: string; type: string }>
const worker = {
  async fetch(request: Request, env: { DB: SqlDatabase }): Promise<Response> {
    const path = new URL(request.url).pathname
    if (path.startsWith("/api/")) return handleApi(request, createStore(env.DB))
    const asset = __CARE_ASSETS__[path === "/" ? "/index.html" : path]
    if (!asset) return new Response("Not found", { status: 404 })
    return new Response(asset.body, {
      headers: {
        "content-type": asset.type,
        "x-content-type-options": "nosniff",
        "content-security-policy":
          "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'",
      },
    })
  },
}

export default worker
