/**
 * Measures the local filter of Hex tuning on the invented sentences of test/fixtures (docs/HEX.md, "How good the filter is").
 *
 *   bun scripts/hex-filter-eval.ts [dev|dev2|holdout] [--list] [--checks]
 *
 * `holdout` was measured once, with the filter finished: do not tune anything after looking at it. `--list` prints what was missed
 * and what was sent for nothing; `--checks` prints the questions the hidden agent would get, to try them with a real model.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { checkItem, CHECK_BATCH, renderCheck } from "../core/hex-check.js"
import { createFilter, tokens } from "../core/hex-filter.js"
import { lexicon } from "../core/hex-lexicon.js"
import { billedSeconds } from "../core/hex-store.js"

export interface Item {
  readonly id: string
  readonly kind: "good" | "nonsense" | "plausible"
  readonly said: string
  readonly heard: string
  readonly seconds: number
  readonly mechanism: string
}

const fixtures = join(import.meta.dir, "..", "test", "fixtures")
const read = <T>(name: string): T => JSON.parse(readFileSync(join(fixtures, `hex-filter-${name}.json`), "utf8")) as T

export function judged(name: string) {
  const filter = createFilter(lexicon(), read<string[]>("terms"))
  return read<{ items: Item[] }>(name).items.map((item) => ({ ...item, doubt: filter.judge(item.heard) }))
}

/** Share of each kind that is sent, and share of the audio that is not. `cleared`: ids a model said make sense. */
export function measure(list: ReturnType<typeof judged>, cleared: ReadonlySet<string> = new Set()) {
  const goes = (i: (typeof list)[number]): boolean => i.doubt.doubtful && !cleared.has(i.id)
  const share = (kind: Item["kind"]) => {
    const all = list.filter((i) => i.kind === kind)
    const sent = all.filter(goes).length
    return { sent, of: all.length, share: all.length > 0 ? sent / all.length : 0 }
  }
  const seconds = (l: typeof list, of: (i: Item) => number): number => l.reduce((sum, i) => sum + of(i), 0)
  const billed = (i: Item): number => billedSeconds(i.seconds * 1000)
  return {
    nonsense: share("nonsense"),
    good: share("good"),
    plausible: share("plausible"),
    audioSaved: 1 - seconds(list.filter(goes), (i) => i.seconds) / seconds(list, (i) => i.seconds),
    billedSaved: 1 - seconds(list.filter(goes), billed) / seconds(list, billed),
  }
}

if (import.meta.main) {
  const name = process.argv[2]?.startsWith("--") ? "dev" : (process.argv[2] ?? "dev")
  const list = judged(name)
  if (process.argv.includes("--checks")) {
    const doubtful = list.filter((i) => i.doubt.doubtful)
    const batches = []
    for (let i = 0; i < doubtful.length; i += CHECK_BATCH) {
      const part = doubtful.slice(i, i + CHECK_BATCH)
      batches.push({ ids: part.map((p) => p.id), prompt: renderCheck(part.map((p) => checkItem(p.heard, p.doubt, (t) => t)!)) })
    }
    console.log(JSON.stringify(batches, null, 1))
  } else {
    const m = measure(list)
    const percent = (n: number): string => `${(n * 100).toFixed(1)}%`
    for (const kind of ["nonsense", "good", "plausible"] as const) console.log(`${kind.padEnd(10)} sent ${m[kind].sent} of ${m[kind].of} (${percent(m[kind].share)})`)
    console.log(`audio not sent: ${percent(m.audioSaved)} of the seconds, ${percent(m.billedSaved)} as billed (10 s minimum)`)
    if (process.argv.includes("--list"))
      for (const i of list.filter((x) => (x.kind === "nonsense") !== x.doubt.doubtful && x.kind !== "plausible")) {
        const t = tokens(i.heard)
        console.log(`${i.kind === "good" ? "FOR NOTHING" : "MISSED"} ${i.doubt.score} ${i.heard}  [${i.doubt.spots.slice(0, 2).map((s) => `${t.slice(s.from, s.to + 1).map((w) => w.text).join(" ")}${s.near ? ` ~ ${s.near}` : ""}`).join("; ")}]`)
      }
  }
}
