/**
 * The figures of the Hex tuner (docs/HEX.md) when only some dictations are compared. The doubtful ones have more errors than the
 * rest, so their share alone would look like Hex got worse. The random sample says how many errors the ones that look right have.
 * Pure: numbers only.
 */
import { billedSeconds, type ClipRecord } from "./hex-store.js"

export interface Sifted {
  /** Read by the local filter, and how many it doubted. */
  readonly read: number
  readonly doubtful: number
  /** Doubtful for the filter, but the agent said they make sense. */
  readonly cleared: number
  readonly asking: number
  /** Sent to the transcriber after a doubt (or because of a term learned lately). */
  readonly sent: number
  /** Audio of the read dictations that was not sent, in seconds as billed. */
  readonly saved: number
  readonly sample: { readonly compared: number; readonly differ: number; readonly words: number; readonly wrong: number }
  readonly reasons: readonly (readonly [string, number])[]
}

const sentOf = (c: ClipRecord): boolean => c.status === "done" || c.status === "broken"
const sum = (list: readonly ClipRecord[], of: (c: ClipRecord) => number | undefined): number => list.reduce((total, c) => total + (of(c) ?? 0), 0)

export function sifted(clips: readonly ClipRecord[]): Sifted {
  const read = clips.filter((c) => c.score !== undefined)
  const doubtful = read.filter((c) => c.doubtful)
  const sample = read.filter((c) => c.route === "sample" && c.status === "done")
  const reasons = new Map<string, number>()
  for (const c of doubtful) for (const r of c.reasons ?? []) reasons.set(r, (reasons.get(r) ?? 0) + 1)
  return {
    read: read.length,
    doubtful: doubtful.length,
    cleared: doubtful.filter((c) => c.verdict === "fine").length,
    asking: read.filter((c) => c.status === "asking").length,
    sent: read.filter((c) => sentOf(c) && (c.route === "doubt" || c.route === "watch")).length,
    saved: sum(read.filter((c) => c.status === "passed" || sentOf(c)), (c) => billedSeconds(c.audioMs) - (c.status === "passed" ? 0 : (c.seconds ?? billedSeconds(c.audioMs)))),
    sample: { compared: sample.length, differ: sample.filter((c) => (c.wrong ?? 0) > 0).length, words: sum(sample, (c) => c.words), wrong: sum(sample, (c) => c.wrong) },
    reasons: [...reasons].sort((a, b) => b[1] - a[1]),
  }
}

/** A dictation that was not sent has no counted words, and its text goes after 30 days: its length comes from the audio. */
const WORDS_PER_SECOND = 2.4

const spoken = (c: ClipRecord): number => Math.max(1, Math.round((c.audioMs / 1000) * WORDS_PER_SECOND))

/** What must be put right in a share taken from the compared words alone: words not sent, and the sample's words and errors. */
export function quietOf(clips: readonly ClipRecord[]): { passed: number; sample: number; sampleWrong: number } {
  const sample = clips.filter((c) => c.status === "done" && c.route === "sample")
  return { passed: sum(clips.filter((c) => c.status === "passed"), spoken), sample: sum(sample, (c) => c.words), sampleWrong: sum(sample, (c) => c.wrong) }
}

/** Share of wrong words when the ones that look right have the errors of the random sample. */
export function estimate(compared: { words: number; wrong: number }, quiet: ReturnType<typeof quietOf>, sampleRate: number): number {
  const all = compared.words + quiet.passed
  return all > 0 ? (compared.wrong - quiet.sampleWrong + (quiet.passed + quiet.sample) * sampleRate) / all : 0
}

/** Words compared and the estimated share of wrong ones. */
export function rateOf(clips: readonly ClipRecord[], sampleRate = sampled(clips)): { words: number; rate: number } {
  const done = clips.filter((c) => c.status === "done")
  const compared = { words: sum(done, (c) => c.words), wrong: sum(done, (c) => c.wrong) }
  return { words: compared.words, rate: estimate(compared, quietOf(clips), sampleRate) }
}

/** Share of wrong words in the random sample (0 without one). */
export function sampled(clips: readonly ClipRecord[]): number {
  const s = sifted(clips).sample
  return s.words > 0 ? s.wrong / s.words : 0
}
