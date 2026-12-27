/**
 * Cuts the doubtful stretch out of a recording (docs/HEX.md), so that the transcriber hears only that. Hex keeps no word times, so
 * the place is estimated from the text and the pauses, the cut goes only through real pauses, and what comes back must fit the
 * words around the stretch (`splice`). When anything is unclear the answer is undefined and the whole recording is used. Pure.
 */
import { align, bare, words } from "./hex-diff.js"

export interface Piece {
  readonly fromMs: number
  readonly toMs: number
}

interface Wav {
  readonly rate: number
  readonly channels: number
  readonly data: number
  readonly bytes: number
}

/** 16-bit PCM only (what Hex writes). */
export function readWav(file: Buffer): Wav | undefined {
  if (file.length < 44 || file.toString("latin1", 0, 4) !== "RIFF" || file.toString("latin1", 8, 12) !== "WAVE") return undefined
  let format: { rate: number; channels: number } | undefined
  for (let at = 12; at + 8 <= file.length; ) {
    const id = file.toString("latin1", at, at + 4)
    const size = file.readUInt32LE(at + 4)
    if (id === "fmt " && at + 24 <= file.length) {
      if (file.readUInt16LE(at + 8) !== 1 || file.readUInt16LE(at + 22) !== 16) return undefined
      format = { channels: file.readUInt16LE(at + 10), rate: file.readUInt32LE(at + 12) }
    }
    if (id === "data") {
      if (!format || format.channels < 1 || format.rate < 8000) return undefined
      return { ...format, data: at + 8, bytes: Math.min(size, file.length - at - 8) }
    }
    at += 8 + size + (size % 2)
  }
  return undefined
}

/** The recording with only `piece`, as a WAV of its own. */
export function cutWav(file: Buffer, piece: Piece): Buffer | undefined {
  const wav = readWav(file)
  if (!wav) return undefined
  const frame = wav.channels * 2
  const at = (ms: number): number => Math.min(Math.floor(wav.bytes / frame), Math.max(0, Math.round((ms * wav.rate) / 1000))) * frame
  const body = file.subarray(wav.data + at(piece.fromMs), wav.data + at(piece.toMs))
  if (body.length === 0) return undefined
  const head = Buffer.alloc(44)
  head.write("RIFF", 0, "latin1")
  head.writeUInt32LE(36 + body.length, 4)
  head.write("WAVEfmt ", 8, "latin1")
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(wav.channels, 22)
  head.writeUInt32LE(wav.rate, 24)
  head.writeUInt32LE(wav.rate * frame, 28)
  head.writeUInt16LE(frame, 32)
  head.writeUInt16LE(16, 34)
  head.write("data", 36, "latin1")
  head.writeUInt32LE(body.length, 40)
  return Buffer.concat([head, body])
}

const STEP_MS = 20
/** A quiet stretch this long is a pause between words, not a consonant. */
const PAUSE_MS = 200
/** Extra time around the estimate, besides reaching the next pause: speech is not even. */
const MARGIN_MS = 1500
const MARGIN_SHARE = 0.12

/** For each step of 20 ms: is somebody speaking? */
function voiced(file: Buffer, wav: Wav): boolean[] {
  const frame = wav.channels * 2
  const step = Math.floor((wav.rate * STEP_MS) / 1000)
  const level: number[] = []
  for (let at = 0; (at + step) * frame <= wav.bytes; at += step) {
    let sum = 0
    for (let i = 0; i < step; i++) sum += file.readInt16LE(wav.data + (at + i) * frame) ** 2
    level.push(Math.sqrt(sum / step))
  }
  const sorted = [...level].sort((a, b) => a - b)
  const quiet = sorted[Math.floor(sorted.length * 0.1)] ?? 0
  const loud = sorted[Math.floor(sorted.length * 0.95)] ?? 0
  const limit = Math.max(quiet * 2.5, loud * 0.06)
  // Noise as loud as the voice: no pause can be told apart.
  return loud < quiet * 5 ? level.map(() => true) : level.map((l) => l > limit)
}

/**
 * Where to cut for the letters `from`–`to` of `text`, or undefined when there is no clear cut or it would save less than `worth` ms.
 * `least`: the shortest piece that is billed as such (asking for less saves nothing).
 */
export function planCut(file: Buffer, text: string, from: number, to: number, options: { least: number; worth: number }): Piece | undefined {
  const wav = readWav(file)
  if (!wav || text.trim() === "") return undefined
  const speech = voiced(file, wav)
  const length = speech.length * STEP_MS
  if (length < options.least + options.worth) return undefined
  const pauses: { from: number; to: number }[] = []
  for (let i = 0; i < speech.length; i++) {
    if (speech[i]) continue
    let end = i
    while (end < speech.length && !speech[end]) end++
    if ((end - i) * STEP_MS >= PAUSE_MS) pauses.push({ from: i * STEP_MS, to: end * STEP_MS })
    i = end
  }
  const total = speech.filter(Boolean).length
  const letters = (s: string): number => s.replace(/[^\p{L}\p{N}]/gu, "").length
  const all = letters(text)
  if (total === 0 || all === 0) return undefined
  const timeOf = (share: number): number => {
    let seen = 0
    for (let i = 0; i < speech.length; i++) if (speech[i] && ++seen >= share * total) return i * STEP_MS
    return length
  }
  const margin = MARGIN_MS + length * MARGIN_SHARE
  const start = timeOf(letters(text.slice(0, from)) / all) - margin
  const stop = timeOf(letters(text.slice(0, to)) / all) + margin
  const before = [...pauses].reverse().find((p) => p.to <= start)
  const after = pauses.find((p) => p.from >= stop)
  // The middle of the pause: no word is touched.
  const piece = { fromMs: before ? (before.from + before.to) / 2 : 0, toMs: after ? (after.from + after.to) / 2 : length }
  return length - Math.max(options.least, piece.toMs - piece.fromMs) >= options.worth ? piece : undefined
}

export interface Spliced {
  /** The whole dictation with the stretch as the transcriber heard it: what the rest of the module compares with. */
  readonly reference: string
  /** What Hex wrote for the same stretch. */
  readonly window: string
}

/**
 * Puts the transcription of a piece in its place inside Hex's text. The piece must begin and end with two words Hex also wrote
 * (or with the recording), and hold the doubtful words between them: otherwise undefined, and the whole recording is sent.
 */
export function splice(text: string, heard: string, spot: { from: number; to: number }, edges: { start: boolean; end: boolean }): Spliced | undefined {
  const clean = text.normalize("NFC")
  const spans = [...clean.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ word: bare(m[0].toLowerCase()), from: m.index, to: m.index + m[0].length }))
  const said = words(heard).map(bare)
  if (said.length < 4 || spans.length === 0) return undefined
  const pairAt = (i: number, a: string, b: string): boolean => spans[i]?.word === a && spans[i + 1]?.word === b
  const starts = edges.start ? [0] : spans.flatMap((s, i) => (pairAt(i, said[0]!, said[1]!) && spans[i + 1]!.to <= spot.from ? [i] : []))
  const ends = edges.end ? [spans.length] : spans.flatMap((s, i) => (pairAt(i, said[said.length - 2]!, said[said.length - 1]!) && s.from >= spot.to ? [i + 2] : []))
  // Two places fit: which one is it?
  if (starts.length !== 1 || ends.length !== 1 || ends[0]! <= starts[0]!) return undefined
  const inside = spans.slice(starts[0]!, ends[0]!)
  const equal = align(inside.map((s) => s.word), said).filter((e) => e.op === "equal").reduce((sum, e) => sum + e.a.length, 0)
  if (equal < Math.min(inside.length, said.length) * 0.4) return undefined
  const from = inside[0]!.from
  const to = inside[inside.length - 1]!.to
  return { reference: `${clean.slice(0, from)}${heard.trim()}${/[.!?…]$/.test(heard.trim()) && ends[0]! < spans.length ? " " : ""}${clean.slice(to)}`, window: clean.slice(from, to) }
}
