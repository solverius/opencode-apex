/**
 * Builds core/hex-lexicon.bin, the word list the Hex filter reads (core/hex-lexicon.ts, docs/HEX.md). Run by hand, only to
 * change the list: the result is in the repository, and nothing is downloaded when apex runs.
 *
 *   bun scripts/build-hex-lexicon.ts <folder>
 *
 * The folder holds the sources, unpacked:
 *   es.txt   Spanish inflected forms without accents: https://github.com/lorenbrichter/Words (CC0 1.0)
 *   spa.tsv  https://downloads.tatoeba.org/exports/per_language/spa/spa_sentences.tsv.bz2 (Tatoeba, CC BY 2.0 FR)
 *   eng.tsv  https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences.tsv.bz2 (Tatoeba, CC BY 2.0 FR)
 * Only counts are kept from Tatoeba (how common a word is), never a sentence.
 * Credits: core/hex-lexicon.LICENSE.md.
 *
 * Format: brotli over [u32 length, bytes] × 3: Spanish automaton, Spanish counts, English counts.
 */
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { brotliCompressSync, constants } from "node:zlib"
import { ALPHABET, MIN_COUNT, bareWord, encodeNumber, wordsOf } from "../core/hex-lexicon-format.js"

const folder = process.argv[2]
if (!folder) {
  console.error("usage: bun scripts/build-hex-lexicon.ts <folder with es.txt, spa.tsv and eng.tsv>")
  process.exit(2)
}

interface Node {
  final: boolean
  edges: { letter: string; to: Node }[]
  id: number
}

/** Minimal automaton of a sorted word list, nodes numbered so that a child comes before its parent. */
function automaton(words: readonly string[]): Uint8Array {
  const make = (): Node => ({ final: false, edges: [], id: -1 })
  const registry = new Map<string, Node>()
  const root = make()
  const order: Node[] = []
  const stack: { parent: Node; node: Node }[] = []
  let previous = ""
  const seal = (depth: number): void => {
    while (stack.length > depth) {
      const { parent, node } = stack.pop()!
      const key = `${node.final ? 1 : 0}|${node.edges.map((e) => `${e.letter}${e.to.id}`).join(",")}`
      let same = registry.get(key)
      if (!same) {
        node.id = order.length
        order.push(node)
        registry.set(key, node)
        same = node
      }
      parent.edges[parent.edges.length - 1]!.to = same
    }
  }
  for (const word of words) {
    let common = 0
    while (common < word.length && common < previous.length && word[common] === previous[common]) common++
    seal(common)
    let node = stack.length ? stack[stack.length - 1]!.node : root
    for (const letter of word.slice(common)) {
      const child = make()
      node.edges.push({ letter, to: child })
      stack.push({ parent: node, node: child })
      node = child
    }
    node.final = true
    previous = word
  }
  seal(0)
  root.id = order.length
  order.push(root)
  // Per node: (edges << 1 | final), then for each edge the letter and how many nodes back its child is.
  const out: number[] = []
  encodeNumber(out, order.length)
  for (const node of order) {
    encodeNumber(out, (node.edges.length << 1) | (node.final ? 1 : 0))
    for (const e of node.edges) out.push(ALPHABET.indexOf(e.letter))
    for (const e of node.edges) encodeNumber(out, node.id - e.to.id)
  }
  return Uint8Array.from(out)
}

/** Sorted words, each as (letters shared with the one before, the rest, 0, band). Band: floor(log2(count)). */
function counted(counts: ReadonlyMap<string, number>): Uint8Array {
  const out: number[] = []
  let previous = ""
  for (const word of [...counts.keys()].sort()) {
    let common = 0
    while (common < word.length && common < previous.length && word[common] === previous[common]) common++
    out.push(common, ...Buffer.from(word.slice(common), "utf8"), 0, Math.floor(Math.log2(counts.get(word)!)))
    previous = word
  }
  return Uint8Array.from(out)
}

const sentences = (file: string): string[] => readFileSync(join(folder, file), "utf8").split("\n").map((l) => l.split("\t")[2] ?? "").filter(Boolean)
const count = (list: readonly string[]): Map<string, number> => {
  const all = new Map<string, number>()
  for (const s of list) for (const w of wordsOf(s)) if (/^\p{L}+$/u.test(w)) all.set(bareWord(w), (all.get(bareWord(w)) ?? 0) + 1)
  return new Map([...all].filter(([w, n]) => n >= MIN_COUNT && w.length <= 24 && /^[a-zñ]+$/.test(w)))
}

const spa = sentences("spa.tsv")
const eng = sentences("eng.tsv")
const es = count(spa)
const en = count(eng)

const list = (file: string): string[] => [...new Set(readFileSync(join(folder, file), "utf8").split("\n").map((w) => w.trim()).filter(Boolean))].sort()
const parts = [automaton(list("es.txt")), counted(es), counted(en)]
const raw = Buffer.concat(parts.flatMap((p) => [Buffer.from(Uint32Array.of(p.length).buffer), Buffer.from(p)]))
const brotli = (b: Buffer): Buffer => brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } })
const packedFile = brotli(raw)
writeFileSync(new URL("../core/hex-lexicon.bin", import.meta.url), packedFile)
console.log(`core/hex-lexicon.bin: ${packedFile.length} bytes (parts, compressed alone: ${parts.map((p) => brotli(Buffer.from(p)).length).join(", ")}); ${es.size} Spanish and ${en.size} English counts`)
