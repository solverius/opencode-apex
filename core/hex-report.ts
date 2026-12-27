/** The figures of the Hex tuner as text for `/apex-hex status` (docs/HEX.md): counts and words, never sentences. */
import type { Pair } from "./hex-diff.js"
import { estimate, quietOf, sampled, sifted } from "./hex-figures.js"
import { DAY_MS, dayOf, type ClipRecord, type HexState } from "./hex-store.js"
import { personSay, phrase, spoken } from "./speaking.js"
import { EN, ES, PHRASES_ES } from "./text/hex-text.js"
import { formatNumber } from "../gui/i18n.js"

const say = personSay(EN, ES)
const one = (value: number): string => formatNumber(spoken(), value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** Monday of the local week of a `YYYY-MM-DD` day, as `YYYY-MM-DD`. */
export function weekOf(day: string): string {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/**
 * Words compared by week and the estimated share of wrong ones. The dictations that look right and were not sent count with the errors
 * of the random sample (core/hex-figures.ts): otherwise the filter alone would make the rate jump.
 */
export function weekly(state: HexState): { week: string; words: number; wrong: number; clips: number; rate: number }[] {
  const sampleRate = sampled(Object.values(state.clips))
  const read = new Map<string, ClipRecord[]>()
  for (const c of Object.values(state.clips)) if (c.status === "passed" || (c.status === "done" && c.score !== undefined)) read.set(weekOf(dayOf(c.at)), [...(read.get(weekOf(dayOf(c.at))) ?? []), c])
  const weeks = new Map<string, { words: number; wrong: number; clips: number }>()
  for (const [day, x] of Object.entries(state.days)) {
    const w = weekOf(day)
    const t = weeks.get(w) ?? { words: 0, wrong: 0, clips: 0 }
    weeks.set(w, { words: t.words + x.words, wrong: t.wrong + x.wrong, clips: t.clips + x.clips })
  }
  return [...weeks].sort().map(([week, t]) => ({ week, ...t, rate: estimate(t, quietOf(read.get(week) ?? []), sampleRate) }))
}

export interface ReportInput {
  readonly state: HexState
  readonly now: number
  readonly pairs: readonly Pair[]
  readonly pending: number
  readonly vocabulary?: number
  readonly transcriber: string
  readonly mode: string
  readonly minFailures: number
  readonly filter: "doubtful" | "all"
  readonly filterModel: boolean
  readonly samplePercent: number
}

/** What the filter did: counts and names of signals, never words of a dictation. */
function filterLines(input: ReportInput): string[] {
  if (input.filter === "all") return [say("filterOff")]
  const s = sifted(Object.values(input.state.clips))
  const lines = [
    say("filter", {
      read: s.read,
      doubtful: s.doubtful,
      cleared: s.cleared ? say("cleared", { n: s.cleared }) : "",
      asking: s.asking ? say("asking", { n: s.asking }) : "",
      sent: s.sent,
      minutes: one(s.saved / 60),
      reader: say(input.filterModel ? "readerOn" : "readerOff"),
    }),
  ]
  if (s.reasons.length > 0) lines.push(say("doubts", { list: s.reasons.map(([r, n]) => `${phrase(PHRASES_ES, r)} ${n}`).join(", ") }))
  if (s.sample.compared > 0) lines.push(say("sample", { compared: s.sample.compared, differ: s.sample.differ, wrong: s.sample.wrong, words: s.sample.words }))
  else lines.push(input.samplePercent > 0 ? say("sampleNone", { percent: input.samplePercent }) : say("sampleOff"))
  return lines
}

export function report(input: ReportInput): string {
  const { state, now } = input
  const clips = Object.values(state.clips)
  const count = (s: string): number => clips.filter((c) => c.status === s).length
  const total = Object.values(state.days).reduce((sum, d) => sum + d.words, 0)
  const weeks = weekly(state).slice(-6)
  const rested = Object.entries(state.pauses).filter(([, until]) => until > now)
  const hour = state.usage.filter((u) => u.at > now - 3_600_000).reduce((s, u) => s + u.seconds, 0)
  const day = state.usage.filter((u) => u.at > now - DAY_MS).reduce((s, u) => s + u.seconds, 0)
  const learned = state.learned.filter((l) => !l.undoneAt)
  return [
    say("tag", { text: say("head", { mode: input.mode, stopped: state.paused ? say("headStopped") : "", model: input.transcriber || say("noneChosen"), terms: input.vocabulary !== undefined ? say("headTerms", { n: input.vocabulary }) : "" }) }),
    say("recordings", { done: count("done"), queued: count("queued"), broken: count("broken"), skipped: count("skipped"), passed: input.filter === "doubtful" ? say("passed", { n: count("passed") }) : "", pending: input.pending }),
    ...filterLines(input),
    say("words", { total, hour: Math.round(hour / 60), day: Math.round(day / 60), resting: rested.length ? say("resting", { list: rested.map(([model, until]) => say("restItem", { model, time: new Date(until).toISOString().slice(11, 16) })).join(", ") }) : "" }),
    ...(weeks.length > 0 ? [say("weeks", { list: weeks.map((w) => say("week", { week: w.week.slice(5), rate: one(w.rate * 100), words: w.words })).join(" · ") })] : []),
    ...(input.pairs.length > 0 ? [say("failures", { list: input.pairs.slice(0, 8).map((p) => say("failure", { heard: p.heard, term: p.term, n: p.clips.length, notYet: p.clips.length >= input.minFailures ? "" : say("notYet") })).join(", ") })] : []),
    ...(learned.length > 0
      ? [say("learned", { list: learned.slice(-8).map((l) => say("learnedItem", { heard: l.heard, term: l.term, before: l.gain.before, after: l.gain.after, clips: l.gain.clips, replaced: l.replaced ? say("learnedReplaced", { term: l.replaced }) : "" })).join("; ") })]
      : []),
    ...(state.last ? [say("last", { when: new Date(state.last.at).toISOString().slice(0, 16).replace("T", " "), text: phrase(PHRASES_ES, state.last.text) })] : []),
  ].join("\n")
}
