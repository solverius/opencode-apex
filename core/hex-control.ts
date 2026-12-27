/**
 * The controller of the Hex tuner (docs/HEX.md): what `/apex-hex` and the timers call. One pass at a time in this process (and one
 * across processes, by the lock in the state file), the watch that undoes an unsupervised change whose figures dropped, and the
 * text of the commands. Pure of OpenCode: everything outside comes in through `ControlDeps`.
 */
import { hexAdapter, type HexContext } from "./hex-adapter.js"
import { regressions, repeatedFailures, runPass, WATCH_DAYS, type HexConfig, type PassDeps } from "./hex-pass.js"
import { report } from "./hex-report.js"
import type { Dictation, Hex } from "./hex-source.js"
import { changeState, readState } from "./hex-store.js"
import { applyProposal, revertProposal, type ApplyDeps } from "./proposal-apply.js"
import { readProposals, saveProposal, type Proposal } from "./proposals.js"
import { personSay, phrase } from "./speaking.js"
import { EN, ES, PHRASES_ES } from "./text/hex-text.js"

const say = personSay(EN, ES)
const tag = (text: string): string => say("tag", { text })
/** What a pass wrote in English (state file, proposals, errors), for the person. */
const told = (text: string): string => phrase(PHRASES_ES, text)

export interface ControlDeps {
  readonly dir: string
  readonly hex: Hex
  readonly now: () => number
  readonly config: () => HexConfig & { readonly extraSamples: string }
  readonly second: PassDeps["second"]
  readonly piece?: PassDeps["piece"]
  readonly redact?: PassDeps["redact"]
  readonly random?: PassDeps["random"]
  readonly ask: PassDeps["ask"]
  readonly known: PassDeps["known"]
  readonly battery: () => boolean
  readonly samples: (folder: string) => Dictation[]
  /** The workbench proposals folder. */
  readonly proposals: string
  readonly emit?: (name: string, payload: unknown) => void
}

export interface Controller {
  run(trigger: "timer" | "command"): Promise<string>
  status(): Promise<string>
  proposals(): string
  approve(which: string): Promise<string>
  reject(which: string): string
  undo(): Promise<string>
  stop(): string
  resume(): string
}

export function createController(deps: ControlDeps): Controller {
  let running: Promise<string> | undefined
  let stopRequested = false
  const context = (): HexContext => ({ dir: deps.dir, hex: deps.hex, now: deps.now })
  const adapter = hexAdapter(context)
  const applyDeps = (): ApplyDeps => ({
    dir: deps.proposals,
    autonomy: () => "supervised",
    // Always supervised here: a change waits for the person, so nothing is applied on its own (cap 0). The watch window is
    // the one the unattended pass uses (hex-pass.ts), so a change is judged over the same time either way.
    cap: () => 0,
    watchDays: () => WATCH_DAYS,
    adapters: { hex: adapter },
    emit: deps.emit ?? (() => undefined),
    note: async () => undefined,
    now: deps.now,
  })
  const pending = (): Proposal[] =>
    readProposals(deps.proposals)
      .filter((p) => p.kind === "hex" && p.status === "pending")
      .sort((a, b) => a.createdAt - b.createdAt)
  const pick = (which: string): Proposal | undefined => {
    const list = pending()
    const n = Number(which)
    return Number.isInteger(n) && n >= 1 ? list[n - 1] : list.find((p) => which.length >= 4 && p.id.startsWith(which))
  }

  async function pass(): Promise<string> {
    const c = deps.config()
    stopRequested = false
    const result = await runPass({
      dir: deps.dir,
      hex: deps.hex,
      now: deps.now,
      config: c,
      second: deps.second,
      ...(deps.piece ? { piece: deps.piece } : {}),
      ...(deps.redact ? { redact: deps.redact } : {}),
      ...(deps.random ? { random: deps.random } : {}),
      ask: deps.ask,
      known: deps.known,
      battery: deps.battery,
      extra: () => deps.samples(c.extraSamples),
      proposals: deps.proposals,
      stopped: () => stopRequested,
    })
    // Unsupervised changes whose figures dropped are undone.
    const undone: string[] = []
    for (const id of regressions(deps.dir, deps.now())) {
      const out = await revertProposal(id, applyDeps())
      if (out.ok) undone.push(id.slice(0, 8))
    }
    return undone.length > 0 ? say("undoneDropped", { text: told(result.text), list: undone.join(", ") }) : told(result.text)
  }

  return {
    run(_trigger) {
      if (running) return Promise.resolve(say("alreadyRunning"))
      running = pass().finally(() => {
        running = undefined
      })
      return running
    },
    async status() {
      const c = deps.config()
      let vocabulary: number | undefined
      try {
        vocabulary = (await deps.hex.vocabulary()).length
      } catch {
        vocabulary = undefined
      }
      const text = report({
        state: readState(deps.dir),
        now: deps.now(),
        pairs: await repeatedFailures(deps).catch(() => []),
        pending: pending().length,
        ...(vocabulary !== undefined ? { vocabulary } : {}),
        transcriber: c.transcriber,
        mode: c.mode,
        filter: c.filter,
        filterModel: c.filterModel,
        samplePercent: c.samplePercent,
        minFailures: c.minFailures,
      })
      return c.transcriber === "" ? `${text}\n${say("noModel")}` : text
    },
    proposals() {
      const list = pending()
      if (list.length === 0) return tag(say("noProposals"))
      return [tag(say("proposals")), ...list.map((p, i) => `${i + 1}. ${p.diff.replace(/\n/g, " ")} — ${told(p.evidence)}`)].join("\n")
    },
    async approve(which) {
      const p = pick(which)
      if (!p) return tag(say("noSuch"))
      const out = await applyProposal(p.id, "person", applyDeps())
      return out.ok ? tag(say("applied", { diff: p.diff.replace(/\n/g, " ") })) : tag(say("notApplied", { reason: told(out.reason) }))
    },
    reject(which) {
      const p = pick(which)
      if (!p) return tag(say("noSuch"))
      saveProposal(deps.proposals, { ...p, status: "rejected", updatedAt: deps.now() })
      changeState(deps.dir, (s) => void (!s.rejected.includes(String(p.payload.key)) && s.rejected.push(String(p.payload.key))))
      return tag(say("rejected"))
    },
    async undo() {
      const last = [...readState(deps.dir).learned].reverse().find((l) => !l.undoneAt)
      if (!last) return tag(say("nothingToUndo"))
      const out = await revertProposal(last.id, applyDeps())
      return out.ok ? tag(say("undone", { heard: last.heard, term: last.term, back: last.replaced ? say("isBack", { term: last.replaced }) : "" })) : tag(say("notUndone", { reason: told(out.reason) }))
    },
    stop() {
      stopRequested = true
      changeState(deps.dir, (s) => void (s.paused = true))
      return tag(say("stopped"))
    },
    resume() {
      changeState(deps.dir, (s) => void delete s.paused)
      return tag(say("on"))
    },
  }
}

