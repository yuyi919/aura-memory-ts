import "./style.css"
import { greetingPath, parseGreetingResponse } from "@starter/contract"
import { maxLabelLength, normalizeLabel } from "@starter/shared"

const form = document.querySelector<HTMLFormElement>("#greeting-form")
const input = document.querySelector<HTMLInputElement>("#name")
const result = document.querySelector<HTMLParagraphElement>("#greeting-status")
const button = form?.querySelector<HTMLButtonElement>("button")
if (!form || !input || !result || !button) throw new Error("Greeting form markup is incomplete")

async function submit(rawName: string): Promise<string> {
  const name = normalizeLabel(rawName)
  if (!name || Array.from(name).length > maxLabelLength) return "Enter a name of 1–60 characters."
  const query = new URLSearchParams({ name })
  const response = await fetch(`${greetingPath}?${query.toString()}`, {
    signal: AbortSignal.timeout(5000),
  })
  const greeting = parseGreetingResponse(await response.json())
  if (
    (response.ok && greeting.kind === "greeting") ||
    (response.status === 400 && greeting.kind === "invalid-name")
  ) {
    return greeting.message
  }
  throw new Error("Unexpected HTTP response")
}

form.addEventListener("submit", (event) => {
  event.preventDefault()
  if (button.disabled) return
  button.disabled = true
  result.textContent = "Sending…"
  void submit(input.value)
    .then((message) => {
      result.textContent = message
    })
    .catch(() => {
      result.textContent = "The server did not respond as expected. Try again."
    })
    .finally(() => {
      button.disabled = false
    })
})
