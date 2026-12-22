import "./style.css"
import { Effect, Layer } from "effect"
import { Component } from "effect/ui"
import { BrowserHost } from "effect/ui/html"
import { apiLayer } from "./client.ts"
import { Board } from "./board.ts"

const root = document.getElementById("root")
if (!root) throw new Error("Missing app root")
const app = Board.pipe(Component.provide(apiLayer(location.origin)))
const date = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
}).format(new Date())
const fiber = BrowserHost.mount(app, { date }, root).pipe(Layer.launch, Effect.runFork)
if (import.meta.hot) import.meta.hot.dispose(() => fiber.interruptUnsafe())
