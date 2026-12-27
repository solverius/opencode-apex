/**
 * Which dictations go to the transcriber (docs/HEX.md): the local filter reads each one, the hidden agent reads only the doubtful
 * texts, and what is still doubtful joins the queue, plus a random sample of what looks right. The state keeps reasons and
 * counts, never the words that raised a doubt.
 */
import { createHash, randomInt } from "node:crypto"
import { CHECK_BATCH, CHECK_CALLS, checkItem, parseCheck, renderCheck, type CheckItem } from "./hex-check.js"
import { contains } from "./hex-diff.js"
import { ASK, createFilter, DOUBT, type Listener, type Suspicion } from "./hex-filter.js"
import { lexicon } from "./hex-lexicon.js"
import { changeState, DAY_MS, readState, type ClipRecord, type HexState } from "./hex-store.js"

export interface SiftConfig {
  readonly filter: "doubtful" | "all"
  readonly filterModel: boolean
  readonly samplePercent: number
}

export interface SiftDeps {
  readonly dir: string
  readonly now: () => number
  readonly config: SiftConfig
  /** The person's known terms, Hex's list included. */
  readonly terms: readonly string[]
  /** Hex's speech model. */
  readonly model?: string
  readonly ask: (prompt: string) => Promise<string | undefined>
  /** Hides secrets. Absent or undefined as an answer: the text is not sent to the model. */
  readonly redact?: (text: string) => string | undefined
  /** 0 to 1, for the random sample. */
  readonly random?: () => number
  readonly stopped?: () => boolean
  /** Dictations containing a term learned on its own less than this many days ago always go: they show whether it did harm. */
  readonly watchDays: number
}

/** Changes when the filter itself does: what looked right is read again. */
const FILTER_VERSION = 1
/** Dictations read in one pass, and how many between pauses (the server shares this thread). */
const MAX_READ = 300
const READ_STEP = 4
/** Passes the agent may leave a text without an answer before it goes to the transcriber as it is. */
const MAX_TRIES = 3

const hash = (text: string): string => createHash("sha256").update(text).digest("hex").slice(0, 16)

export const fingerprint = (terms: readonly string[], model: string | undefined, filterModel: boolean): string => hash(JSON.stringify([FILTER_VERSION, model ?? "", filterModel, [...new Set(terms)].sort()]))

/** The doubt itself, without its words: the agent is asked again only when this changes. */
const doubtKey = (doubt: Suspicion, model: string | undefined): string => hash(JSON.stringify([model ?? "", doubt.spots.map((s) => [s.reason, s.from, s.to, s.near ?? ""])]))

/** The filter of these terms, kept while they stay the same (building it is not free). */
let kept: { key: string; filter: Listener } | undefined
export function filterFor(terms: readonly string[]): Listener {
  const key = hash(JSON.stringify(terms))
  if (kept?.key !== key) kept = { key, filter: createFilter(lexicon(), terms) }
  return kept.filter
}

const breathe = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

/** Reads the waiting dictations and leaves each one queued, passed or waiting for the agent. Returns notes for the pass text. */
export async function sift(deps: SiftDeps): Promise<string[]> {
  const { dir, config } = deps
  if (config.filter === "all") {
    changeState(dir, (s) => {
      for (const c of Object.values(s.clips)) {
        if (c.status === "passed" || c.status === "asking") c.status = "queued"
        if (c.status === "queued") c.route = "all"
      }
    })
    return []
  }
  const print = fingerprint(deps.terms, deps.model, config.filterModel)
  const waiting = (c: ClipRecord): boolean => (c.status === "queued" || c.status === "asking" || c.status === "passed") && (c.seen !== print || c.route === "all" || (c.status === "queued" && c.route === undefined))
  const list = Object.values(readState(dir).clips).filter(waiting).sort((a, b) => b.at - a.at).slice(0, MAX_READ)
  const random = deps.random ?? (() => randomInt(1_000_000) / 1_000_000)
  const found = new Map<string, Suspicion | undefined>()
  if (list.length > 0) {
    const filter = filterFor(deps.terms)
    for (const [i, c] of list.entries()) {
      if (deps.stopped?.()) break
      found.set(c.id, c.hex ? filter.judge(c.hex) : undefined)
      if (i % READ_STEP === READ_STEP - 1) await breathe()
    }
  }
  /** It looks right: a few go anyway, chosen by chance once for each recording. */
  const looksRight = (c: ClipRecord): void => {
    c.draw ??= random()
    const chosen = c.draw * 100 < config.samplePercent
    c.status = chosen ? "queued" : "passed"
    if (chosen) c.route = "sample"
    else delete c.route
  }
  const suspect = (c: ClipRecord, route: "doubt" | "watch" = "doubt"): void => {
    c.status = "queued"
    c.route = route
  }
  /** Nobody read it: the filter decides alone, with its own bar. */
  const alone = (c: ClipRecord): void => ((c.score ?? 0) >= DOUBT ? suspect(c) : looksRight(c))
  if (found.size > 0) {
    changeState(dir, (s) => {
      const watched = s.learned.filter((l) => l.mode === "unsupervised" && !l.undoneAt && deps.now() - l.at <= deps.watchDays * DAY_MS)
      for (const [id, doubt] of found) {
        const c = s.clips[id]
        if (!c) continue
        if (!doubt) {
          // Its text is deleted after 30 days: what looked right stays so, and nothing else can be read.
          c.seen = print
          if (c.status === "passed") continue
          c.status = "skipped"
          c.note = "text gone"
          continue
        }
        c.seen = print
        c.score = doubt.score
        c.reasons = [...doubt.reasons]
        c.doubtful = doubt.score >= (config.filterModel ? ASK : DOUBT)
        if (watched.some((l) => c.at >= l.at && contains(c.hex ?? "", l.term))) suspect(c, "watch")
        else if (!c.doubtful) looksRight(c)
        // The agent already said: its answer stands while the doubt is the same.
        else if (c.asked === doubtKey(doubt, deps.model) && c.verdict) c.verdict === "none" ? alone(c) : c.verdict === "fine" ? looksRight(c) : suspect(c)
        else if (!config.filterModel) alone(c)
        else {
          c.status = "asking"
          delete c.route
          delete c.verdict
          delete c.tries
        }
      }
    })
  }

  // The agent reads the doubtful texts, several at a time.
  const pending = Object.values(readState(dir).clips).filter((c) => c.status === "asking").sort((a, b) => b.at - a.at)
  if (pending.length === 0) return []
  if (!config.filterModel) {
    changeState(dir, (s) => pending.forEach((c) => s.clips[c.id] && alone(s.clips[c.id]!)))
    return []
  }
  const filter = filterFor(deps.terms)
  const notes: string[] = []
  const settle = (ids: readonly { id: string; key: string }[], answers: Map<number, boolean> | undefined): void =>
    changeState(dir, (s: HexState) => {
      ids.forEach(({ id, key }, i) => {
        const c = s.clips[id]
        if (!c || c.status !== "asking") return
        const ok = answers?.get(i + 1)
        if (ok === undefined) {
          c.tries = (c.tries ?? 0) + 1
          if (c.tries < MAX_TRIES) return
          c.asked = key
          c.verdict = "none"
          alone(c)
          return
        }
        c.asked = key
        c.verdict = ok ? "fine" : "wrong"
        if (ok) looksRight(c)
        else suspect(c)
      })
    })
  for (let call = 0; call < CHECK_CALLS && call * CHECK_BATCH < pending.length; call++) {
    if (deps.stopped?.()) break
    const ids: { id: string; key: string }[] = []
    const items: CheckItem[] = []
    for (const c of pending.slice(call * CHECK_BATCH, (call + 1) * CHECK_BATCH)) {
      const doubt = filter.judge(c.hex ?? "")
      const item = c.hex ? checkItem(c.hex, doubt, deps.redact) : undefined
      if (!item) {
        // No text, or nobody to hide its secrets: the model does not see it and the doubt stands.
        changeState(dir, (s) => void (s.clips[c.id] && alone(s.clips[c.id]!)))
        continue
      }
      ids.push({ id: c.id, key: doubtKey(doubt, deps.model) })
      items.push(item)
    }
    if (items.length === 0) continue
    const reply = await deps.ask(renderCheck(items))
    const answers = reply === undefined ? undefined : parseCheck(reply, items.length)
    settle(ids, answers)
    if (!answers) {
      notes.push("the agent did not read the doubtful texts: they wait")
      break
    }
  }
  return notes
}
