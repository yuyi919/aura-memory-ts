import { once } from "node:events"
import { expect, test } from "vite-plus/test"
import { createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import type { RouterContractClient } from "@orpc/contract"
import { type contract, rpcPath, healthPath } from "@aura-memory/contract"
import { createApp } from "../src/app.ts"

test("HTTP app shares response contracts and keeps unrelated routes distinct", async () => {
  const app = createApp()
  try {
    app.listen(0, "127.0.0.1")
    await once(app, "listening")
    const address = app.address()
    if (address === null || typeof address === "string") throw new Error("Missing TCP address")
    const base = `http://127.0.0.1:${address.port}`
    const client: RouterContractClient<typeof contract> = createORPCClient(
      new RPCLink({ origin: base, url: rpcPath }),
    )
    const { id } = await client.create({ title: "  Hello    世界  " })
    expect(await client.list()).toContainEqual({ id, title: "Hello 世界", completed: false })
    await client.rename({ id, title: "Updated" })
    await client.setCompleted({ id, completed: true })
    expect(await client.setCompleted({ id, completed: true })).toEqual({
      id,
      title: "Updated",
      completed: true,
    })
    await client.remove({ id })
    expect((await client.list()).some((row) => row.id === id)).toBe(false)
    await expect(client.remove({ id })).rejects.toMatchObject({ code: "NOT_FOUND" })
    await expect(client.create({ title: "  " })).rejects.toMatchObject({ code: "BAD_REQUEST" })
    expect(await (await fetch(base + healthPath)).json()).toEqual({ status: "ok" })
    expect((await fetch(base + healthPath, { method: "POST" })).status).toBe(405)
    expect((await fetch(base + "/api/missing")).status).toBe(404)
  } finally {
    app.closeAllConnections()
    await new Promise<void>((resolve) => app.close(() => resolve()))
  }
})
