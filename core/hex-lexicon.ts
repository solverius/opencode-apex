/**
 * The word list of the Hex filter (docs/HEX.md): is it a word of Spanish or English, and how common is it. One file of
 * less than half a megabyte in the package (core/hex-lexicon.bin, made by scripts/build-hex-lexicon.ts;
 * sources and licences in core/hex-lexicon.LICENSE.md). Read on first use, only when the filter works. No network.
 */
import { readFileSync } from "node:fs"
import { brotliDecompressSync } from "node:zlib"
import { ALPHABET } from "./hex-lexicon-format.js"

export interface Lexicon {
  /** An inflected Spanish form of the word list, or one seen in Spanish sentences. `word` without accents. */
  spanish(word: string): boolean
  english(word: string): boolean
  /** How common in each language: floor(log2(times seen)), 0 when hardly ever. */
  commonEs(word: string): number
  commonEn(word: string): number
}

class Reader {
  at = 0
  constructor(readonly bytes: Uint8Array) {}
  byte(): number {
    return this.bytes[this.at++]!
  }
  number(): number {
    let n = 0
    let unit = 1
    for (;;) {
      const b = this.byte()
      n += (b & 127) * unit
      if (b < 128) return n
      unit *= 128
    }
  }
}

function readAutomaton(bytes: Uint8Array): (word: string) => boolean {
  const r = new Reader(bytes)
  const nodes = r.number()
  const first = new Uint32Array(nodes + 1)
  const final = new Uint8Array(nodes)
  const letters: number[] = []
  const targets: number[] = []
  for (let n = 0; n < nodes; n++) {
    const head = r.number()
    first[n] = letters.length
    final[n] = head & 1
    const edges = head >> 1
    for (let i = 0; i < edges; i++) letters.push(r.byte())
    for (let i = 0; i < edges; i++) targets.push(n - r.number())
  }
  first[nodes] = letters.length
  const letter = Uint8Array.from(letters)
  const target = Uint32Array.from(targets)
  const code = new Map([...ALPHABET].map((c, i) => [c, i]))
  return (word) => {
    let node = nodes - 1
    for (const c of word) {
      const want = code.get(c)
      let next = -1
      for (let i = first[node]!; i < first[node + 1]!; i++) if (letter[i] === want) next = target[i]!
      if (next < 0) return false
      node = next
    }
    return final[node] === 1
  }
}

function readCounts(bytes: Uint8Array): Map<string, number> {
  const out = new Map<string, number>()
  const text = new TextDecoder()
  let at = 0
  let word = ""
  while (at < bytes.length) {
    const shared = bytes[at++]!
    const end = bytes.indexOf(0, at)
    word = word.slice(0, shared) + text.decode(bytes.subarray(at, end))
    out.set(word, bytes[end + 1]!)
    at = end + 2
  }
  return out
}

export function parseLexicon(file: Uint8Array): Lexicon {
  const raw = brotliDecompressSync(file)
  const parts: Uint8Array[] = []
  for (let at = 0; at < raw.length; ) {
    const length = raw.readUInt32LE(at)
    parts.push(raw.subarray(at + 4, at + 4 + length))
    at += 4 + length
  }
  const inEs = readAutomaton(parts[0]!)
  const es = readCounts(parts[1]!)
  const en = readCounts(parts[2]!)
  return {
    spanish: (word) => es.has(word) || inEs(word),
    english: (word) => en.has(word),
    commonEs: (word) => es.get(word) ?? 0,
    commonEn: (word) => en.get(word) ?? 0,
  }
}

let loaded: Lexicon | undefined

/** The word list of the package, read once. */
export const lexicon = (): Lexicon => (loaded ??= parseLexicon(readFileSync(new URL("./hex-lexicon.bin", import.meta.url))))
