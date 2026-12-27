/** What the builder (scripts/build-hex-lexicon.ts) and the reader (core/hex-lexicon.ts) of the Hex word list must share. Imports nothing. */

export const ALPHABET = "abcdefghijklmnopqrstuvwxyzñ"
/** A word seen fewer times than this in the counted sentences is left out: it is rare, or a typo. */
export const MIN_COUNT = 3
/** Lower case, no accents; the ñ stays (año is not ano). */
export const bareWord = (word: string): string => word.toLowerCase().normalize("NFC").replace(/ñ/g, "\u0001").normalize("NFD").replace(/\p{M}/gu, "").replace(/\u0001/g, "ñ")

/** Words of a sentence, lower case, accents kept. An apostrophe inside splits, as in core/hex-diff.ts `words`. */
export const wordsOf = (text: string): string[] => text.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** Little-endian base-128 number. */
export function encodeNumber(out: number[], n: number): void {
  while (n > 127) {
    out.push((n & 127) | 128)
    n = Math.floor(n / 128)
  }
  out.push(n)
}
