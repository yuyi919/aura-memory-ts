import { createServer, type ServerResponse } from "node:http"
import sirv from "sirv"
import { healthPath, rpcPath } from "@aura-memory/contract"
import { Context } from "effect"
import { RPCHandler } from "@orpc/server/node"
import { router, TodoStore, memoryStore } from "./router.ts"

function json(response: ServerResponse, status: number, body: object): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  })
  response.end(JSON.stringify(body))
}

export function createApp(webRoot?: string) {
  const serveWeb = webRoot === undefined ? undefined : sirv(webRoot)
  const handler = new RPCHandler(router)
  const context = { "effect/context": Context.make(TodoStore, memoryStore()) }
  return createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost")
    if (url.pathname === healthPath) {
      if (request.method !== "GET") {
        response.setHeader("allow", "GET")
        json(response, 405, { error: "Method not allowed" })
        return
      }
      json(response, 200, { status: "ok" })
      return
    }

    const notFound = () => json(response, 404, { error: "Not found" })
    if (url.pathname.startsWith(rpcPath + "/")) {
      response.setHeader("cache-control", "no-store")
      void handler
        .handle(request, response, { prefix: rpcPath, context })
        .then(({ matched }) => {
          if (!matched) notFound()
        })
        .catch(() => {
          if (response.headersSent) response.destroy()
          else json(response, 500, { error: "Request failed" })
        })
      return
    }
    if (url.pathname.startsWith("/api/") || serveWeb === undefined) {
      notFound()
      return
    }
    serveWeb(request, response, notFound)
  })
}
