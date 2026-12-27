/**
 * The second transcription of the Hex tuner: OpenCode's own `POST /api/experimental/generate/transcription` (the provider and its key
 * stay in OpenCode, as in core/wb-voice-rpc.ts), with the model the person chose in `hexTuning.transcriber`. No prompt, no language:
 * a prompt leaks into the text and invents sentences. Errors carry `retryAfterMs`; a 429 or quota error rests only that model.
 */
import { readFileSync } from "node:fs"
import { cutWav, planCut, type Piece } from "./hex-cut.js"
import { TRANSCRIPTION_PATH, parseModelRef, transcriptionBody } from "./voice/speech.js"
import type { Second } from "./hex-pass.js"
import { MIN_BILLED_SECONDS } from "./hex-store.js"
import type { ServerJson } from "./ui-server.js"

/** Milliseconds a provider asks to wait: `retryAfterMs` in the error, a Retry-After in seconds, or "try again in 4m26s" in its message. */
export function retryAfterMs(body: unknown): number | undefined {
  const o = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" ? (v as Record<string, unknown>) : {})
  const top = o(body)
  const levels = [top, o(top.error), o(top.data), o(o(top.error).data)]
  for (const l of levels) {
    if (typeof l.retryAfterMs === "number" && l.retryAfterMs > 0) return Math.ceil(l.retryAfterMs)
    if (typeof l.retryAfter === "number" && l.retryAfter > 0) return Math.ceil(l.retryAfter * 1000)
  }
  const message = levels.map((l) => (typeof l.message === "string" ? l.message : "")).join(" ") + (typeof body === "string" ? body : "")
  const m = /(?:retry|try again) in (?:(\d+)h)?\s*(?:(\d+)m(?!s))?\s*(?:(\d+(?:\.\d+)?)s)?/i.exec(message)
  if (!m) return undefined
  const ms = (Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) * 1000
  return ms > 0 ? Math.ceil(ms) : undefined
}

/** A limit (429, or a body that says rate limit or quota) as a pause; undefined for any other failure. */
export function limitOf(status: number, body: unknown): { retryAfterMs?: number } | undefined {
  const text = JSON.stringify(body ?? "").slice(0, 4000)
  const limited = status === 429 || /rate.?limit|quota|too many requests/i.test(text)
  if (!limited) return undefined
  const wait = retryAfterMs(body)
  return wait === undefined ? {} : { retryAfterMs: wait }
}

/** A cut must save at least this much audio to be worth the risk of having to send the whole recording after it. */
const WORTH_MS = 3000

/** Where to cut a recording for the letters `from`–`to` of its text, or undefined to send it whole (core/hex-cut.ts). */
export function pieceOf(wav: string, text: string, from: number, to: number): Piece | undefined {
  try {
    return planCut(readFileSync(wav), text, from, to, { least: MIN_BILLED_SECONDS * 1000, worth: WORTH_MS })
  } catch {
    return undefined
  }
}

export function secondTranscriber(options: { model: string; call: ServerJson; read?: (file: string) => Buffer }): (wav: string, piece?: Piece) => Promise<Second> {
  const model = parseModelRef(options.model)
  const read = options.read ?? ((file: string) => readFileSync(file))
  return async (wav, piece) => {
    if (!model) return { kind: "error" }
    let bytes: Buffer
    try {
      const whole = read(wav)
      const part = piece ? cutWav(whole, piece) : whole
      if (!part) return { kind: "error" }
      bytes = part
    } catch {
      return { kind: "error" }
    }
    const reply = await options.call("POST", TRANSCRIPTION_PATH, transcriptionBody({ model, wavBase64: bytes.toString("base64") }))
    if (reply === null) return { kind: "error" }
    if (reply.status < 200 || reply.status >= 300) {
      const limit = limitOf(reply.status, reply.body)
      return limit ? { kind: "limit", ...limit } : { kind: "error" }
    }
    const data = (reply.body as { data?: { text?: unknown } } | null)?.data
    return typeof data?.text === "string" ? { kind: "text", text: data.text.trim() } : { kind: "error" }
  }
}
