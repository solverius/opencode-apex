/**
 * Moving apex's memory between its own store and OpenCode's `home_memory` layout, in both directions (2.4.42).
 *
 * Steps: copy (temp file + rename, mtime kept) → copy the changes again under the locks → check every file (count and sha256)
 * → only then flip the pointer (core/memory-home.ts). The old folder is kept as a backup and takes no more writes. Every step
 * can be repeated: a file already there is "identical", a different one is merged without overwriting (entities, log, orders)
 * or kept and the other copy goes to `<dest>/.conflicts/` (never into `entities/`, so it is neither recalled nor synced).
 * The sync lease is held for the whole move, so no sync cycle and no second move runs meanwhile.
 *
 * What moves: `entities/`, `log/`, `orders.json`, `.history/`, `.import/` (ledgers), `.conflicts/`, and the learned skills.
 * What does not: OpenCode's own files in `memory/` (`projects/`, hand-written notes) and `docs/`, `scripts/`: they stay where they are.
 */

import { createHash, randomUUID } from "node:crypto"
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { WIKI_INDEX } from "./learn-librarian.js"
import { journalFile, pointerFile, readPointer, type StorePointer, type StoreSide, hasApexMemory } from "./memory-home.js"
import { acquireLease, memorySyncDirectory } from "./memory-sync-cycle.js"
import { mergeEntityPage, mergeLogFile } from "./memory-sync.js"
import { withFileLock } from "./registry.js"
import { stateDirectory } from "./server-endpoint.js"
import { writeAtomic } from "./wiki.js"

export type MovePoint = "start" | "copied" | "locked" | "delta" | "verified" | "flipped" | "noted"

export interface MoveOptions {
  readonly from: StoreSide
  readonly to: StoreSide
  readonly dryRun: boolean
  readonly stateBase?: string
  readonly now?: () => number
  /** Test seam: called at named points; a throw is a crash there. */
  readonly hook?: (point: MovePoint) => void
  /** Test seam: called after each file written (1, 2, 3…); a throw is a crash in the middle of a pass. */
  readonly step?: (n: number) => void
  /** How long to wait for the sync lease (a running sync cycle) before giving up. Default 20 s. */
  readonly waitMs?: number
}

export type Outcome = "copied" | "identical" | "merged" | "contained" | "conflict" | "failed"

export interface ItemRow {
  readonly key: string
  readonly rel: string
  readonly outcome: Outcome
  readonly detail?: string
  /** Where the other copy went (conflict). */
  readonly copy?: string
}

export interface MoveCounts {
  readonly items: number
  readonly copied: number
  readonly identical: number
  readonly merged: number
  readonly contained: number
  readonly conflicts: number
  readonly failed: number
}

export interface MoveRecord {
  readonly id: string
  readonly at: number
  readonly epoch: number
  readonly from: StoreSide
  readonly to: StoreSide
  readonly previous: StorePointer | null
  /** Files this move created in the destination (absolute path → sha256): `undo` removes the ones nobody edited. */
  readonly created: Record<string, string>
  readonly conflicts: { rel: string; kept: string; copy: string }[]
  readonly merged: string[]
  readonly counts: MoveCounts
}

export interface MoveReport {
  readonly ok: boolean
  readonly dryRun: boolean
  readonly direction: string
  readonly counts: MoveCounts
  readonly conflicts: { rel: string; kept: string; copy: string }[]
  readonly merged: string[]
  readonly problems: string[]
  readonly alreadyThere: boolean
  readonly ms: number
  readonly bytes: number
}

const sha = (data: string | Buffer): string => createHash("sha256").update(data).digest("hex")
const WIKI_TOP = ["entities", "log", "orders.json", ".history", ".import", ".conflicts"] as const
const TMP = /\.apexmove-[0-9a-f]+\.tmp$/
const SKIP_NAME = /^\.wiki\.lock$|^\.wiki$|^\.moved-to\.txt$/

interface Item {
  readonly kind: "wiki" | "skill"
  readonly rel: string
  readonly abs: string
  readonly key: string
}

function walk(root: string, rel: string, out: string[], depth = 0): void {
  let names: string[]
  try {
    names = readdirSync(join(root, rel)).sort()
  } catch {
    return
  }
  for (const name of names) {
    if (SKIP_NAME.test(name) || TMP.test(name)) continue
    const r = rel ? `${rel}/${name}` : name
    try {
      const info = lstatSync(join(root, r))
      if (info.isSymbolicLink()) continue
      if (info.isDirectory()) {
        if (depth < 8) walk(root, r, out, depth + 1)
      } else if (info.isFile()) out.push(r)
    } catch {
      // gone while listing
    }
  }
}

/** Everything apex owns in a side, as relative paths. */
export function listItems(side: StoreSide): Item[] {
  const items: Item[] = []
  for (const top of WIKI_TOP) {
    const rels: string[] = []
    if (top === "orders.json") {
      if (existsSync(join(side.wikiDir, top)) && lstatSync(join(side.wikiDir, top)).isFile()) rels.push(top)
    } else walk(side.wikiDir, top, rels)
    for (const rel of rels) items.push({ kind: "wiki", rel, abs: join(side.wikiDir, rel), key: `wiki:${rel}` })
  }
  let skills: string[] = []
  try {
    skills = readdirSync(side.skillsDir).filter((n) => n.startsWith("learned-")).sort()
  } catch {
    // no skills folder
  }
  for (const id of skills) {
    const rels: string[] = []
    walk(side.skillsDir, id, rels)
    for (const rel of rels) items.push({ kind: "skill", rel, abs: join(side.skillsDir, rel), key: `skill:${rel}` })
  }
  return items
}

const lines = (text: string): string[] =>
  text.replace(/\r\n/g, "\n").split("\n").map((l) => l.trim().replace(/ ⟨src:[^⟩\n]*⟩$/, "")).filter((l) => l !== "" && !l.startsWith("## ") && !l.startsWith("# "))

/** Every content line of `src` (without section headers and source tags) is already in `dst`. */
function containsAll(dst: string, src: string): boolean {
  const have = new Set(lines(dst))
  return lines(src).every((l) => have.has(l))
}

function ordersOf(text: string): { id: string }[] | undefined {
  try {
    const raw = JSON.parse(text) as unknown
    return Array.isArray(raw) ? (raw as { id: string }[]) : undefined
  } catch {
    return undefined
  }
}

/** A cut injected by a test (`step`): it is a crash, so it must not be turned into a failed row. */
class TestCut extends Error {
  constructor(readonly inner: unknown) {
    super(`cut: ${String(inner)}`)
  }
}

let steps = 0
let stepHook: ((n: number) => void) | undefined

function atomicWrite(file: string, data: string | Buffer, mtimeMs: number, id: string): void {
  mkdirSync(dirname(file), { recursive: true })
  try {
    stepHook?.(++steps)
  } catch (error) {
    throw new TestCut(error)
  }
  const tmp = `${file}.apexmove-${id}.tmp`
  writeFileSync(tmp, data)
  const when = new Date(mtimeMs)
  utimesSync(tmp, when, when)
  renameSync(tmp, file)
}

interface Pass {
  readonly rows: ItemRow[]
  readonly created: Record<string, string>
  readonly bytes: number
}

/** One pass over the source: idempotent. `write: false` only decides (dry run). */
function transfer(items: readonly Item[], from: StoreSide, to: StoreSide, write: boolean, id: string, label: string): Pass {
  const rows: ItemRow[] = []
  const created: Record<string, string> = {}
  let bytes = 0
  for (const item of items) {
    const root = item.kind === "wiki" ? to.wikiDir : to.skillsDir
    const dst = join(root, item.rel)
    let src: Buffer
    let mtime: number
    try {
      src = readFileSync(item.abs)
      mtime = statSync(item.abs).mtimeMs
    } catch (error) {
      rows.push({ key: item.key, rel: item.rel, outcome: "failed", detail: `unreadable: ${(error as Error).message}` })
      continue
    }
    bytes += src.length
    const srcHash = sha(src)
    try {
      if (!existsSync(dst)) {
        if (write) atomicWrite(dst, src, mtime, id)
        created[dst] = srcHash
        rows.push({ key: item.key, rel: item.rel, outcome: "copied" })
        continue
      }
      const cur = readFileSync(dst)
      if (sha(cur) === srcHash) {
        rows.push({ key: item.key, rel: item.rel, outcome: "identical" })
        continue
      }
      const curText = cur.toString("utf8")
      const srcText = src.toString("utf8")
      const rel = item.rel
      if (item.kind === "wiki" && /^(entities|log)\/[^/]+\.md$/.test(rel) && rel !== "entities/_index.md") {
        if (containsAll(curText, srcText)) {
          rows.push({ key: item.key, rel, outcome: "contained" })
          continue
        }
        const merged = rel.startsWith("log/") ? mergeLogFile(null, curText, srcText) : mergeEntityPage(null, curText, srcText)
        if (merged !== null && containsAll(merged, srcText) && containsAll(merged, curText)) {
          if (write) {
            const backup = join(to.wikiDir, ".history", `${rel}.${sha(cur).slice(0, 12)}.premove`)
            mkdirSync(dirname(backup), { recursive: true })
            writeFileSync(backup, cur)
            atomicWrite(dst, merged, Math.max(mtime, statSync(dst).mtimeMs), id)
          }
          rows.push({ key: item.key, rel, outcome: "merged" })
          continue
        }
      } else if (item.kind === "wiki" && rel === "orders.json") {
        const a = ordersOf(curText)
        const b = ordersOf(srcText)
        if (a && b) {
          const have = new Set(a.map((o) => o.id))
          const extra = b.filter((o) => !have.has(o.id))
          if (extra.length === 0) {
            rows.push({ key: item.key, rel, outcome: "contained" })
            continue
          }
          if (write) {
            const backup = join(to.wikiDir, ".history", `orders.json.${sha(cur).slice(0, 12)}.premove`)
            mkdirSync(dirname(backup), { recursive: true })
            writeFileSync(backup, cur)
            atomicWrite(dst, `${JSON.stringify([...a, ...extra], null, 2)}\n`, Math.max(mtime, statSync(dst).mtimeMs), id)
          }
          rows.push({ key: item.key, rel, outcome: "merged" })
          continue
        }
      } else if (item.kind === "wiki" && rel === "entities/_index.md" && curText === WIKI_INDEX) {
        if (write) atomicWrite(dst, src, mtime, id)
        rows.push({ key: item.key, rel, outcome: "merged", detail: "generated index replaced" })
        continue
      }
      // Cannot merge: both stay, the other copy goes to .conflicts/.
      const base = join(to.wikiDir, ".conflicts", item.kind === "skill" ? join("skills", rel) : rel)
      let copy = `${base}.from-${label}`
      if (existsSync(copy) && sha(readFileSync(copy)) !== srcHash) copy = `${base}.from-${label}-${srcHash.slice(0, 6)}`
      if (!existsSync(copy)) {
        if (write) atomicWrite(copy, src, mtime, id)
        created[copy] = srcHash
      }
      rows.push({ key: item.key, rel, outcome: "conflict", copy })
    } catch (error) {
      if (error instanceof TestCut) throw error.inner
      rows.push({ key: item.key, rel: item.rel, outcome: "failed", detail: (error as Error).message })
    }
  }
  return { rows, created, bytes }
}

function countsOf(rows: readonly ItemRow[]): MoveCounts {
  const n = (o: Outcome): number => rows.filter((r) => r.outcome === o).length
  return { items: rows.length, copied: n("copied"), identical: n("identical"), merged: n("merged"), contained: n("contained"), conflicts: n("conflict"), failed: n("failed") }
}

/** Independent check after the last pass: reads the destination again and compares it with the source. */
function verify(items: readonly Item[], rows: readonly ItemRow[], to: StoreSide): string[] {
  const problems: string[] = []
  const byKey = new Map(rows.map((r) => [r.key, r]))
  if (rows.length !== items.length) problems.push(`count: ${items.length} source files, ${rows.length} accounted for`)
  for (const item of items) {
    const row = byKey.get(item.key)
    if (!row) {
      problems.push(`${item.rel}: not accounted for`)
      continue
    }
    const root = item.kind === "wiki" ? to.wikiDir : to.skillsDir
    try {
      const src = readFileSync(item.abs)
      if (row.outcome === "failed") problems.push(`${item.rel}: ${row.detail ?? "failed"}`)
      else if (row.outcome === "copied" || row.outcome === "identical") {
        if (sha(readFileSync(join(root, item.rel))) !== sha(src)) problems.push(`${item.rel}: hash differs after the copy`)
      } else if (row.outcome === "conflict") {
        if (!row.copy || sha(readFileSync(row.copy)) !== sha(src)) problems.push(`${item.rel}: conflict copy missing or different`)
      } else {
        const dst = readFileSync(join(root, item.rel), "utf8")
        const text = src.toString("utf8")
        const ok = item.rel === "orders.json" ? (() => { const have = new Set((ordersOf(dst) ?? []).map((o) => o.id)); return (ordersOf(text) ?? []).every((o) => have.has(o.id)) })() : item.rel === "entities/_index.md" ? dst === text : containsAll(dst, text)
        if (!ok) problems.push(`${item.rel}: destination does not hold everything of the source`)
      }
    } catch (error) {
      problems.push(`${item.rel}: ${(error as Error).message}`)
    }
  }
  return problems
}

const recordFile = (base: string): string => join(base, "apex", "memory-move-last.json")

export function readMoveRecord(base: string = stateDirectory()): MoveRecord | undefined {
  try {
    return JSON.parse(readFileSync(recordFile(base), "utf8")) as MoveRecord
  } catch {
    return undefined
  }
}

interface Journal {
  id: string
  /** The run ended without finishing (an error or a failed check): the journal stays for the next run, but nothing is running. */
  ended?: boolean
  from: StoreSide
  to: StoreSide
  at: number
  pid: number
  created: Record<string, string>
}

export function readJournal(base: string = stateDirectory()): Journal | undefined {
  try {
    return JSON.parse(readFileSync(journalFile(base), "utf8")) as Journal
  } catch {
    return undefined
  }
}

const sameSide = (a: StoreSide, b: StoreSide): boolean => a.wikiDir === b.wikiDir

function cleanTmp(root: string): void {
  const rels: string[] = []
  const stack = [""]
  while (stack.length > 0) {
    const rel = stack.pop()!
    let names: string[]
    try {
      names = readdirSync(join(root, rel))
    } catch {
      continue
    }
    for (const name of names) {
      const r = rel ? `${rel}/${name}` : name
      if (TMP.test(name)) rels.push(r)
      else if (rel !== "" || WIKI_TOP.includes(name as (typeof WIKI_TOP)[number])) {
        try {
          if (lstatSync(join(root, r)).isDirectory()) stack.push(r)
        } catch {
          // gone
        }
      }
    }
  }
  for (const r of rels) rmSync(join(root, r), { force: true })
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** The move itself. Async only to wait for the sync lease. */
export async function moveMemory(options: MoveOptions): Promise<MoveReport> {
  const started = Date.now()
  const base = options.stateBase ?? stateDirectory()
  const { from, to } = options
  const direction = `${from.store} → ${to.store}`
  const empty: MoveCounts = { items: 0, copied: 0, identical: 0, merged: 0, contained: 0, conflicts: 0, failed: 0 }
  const fail = (problems: string[], extra: Partial<MoveReport> = {}): MoveReport => ({ ok: false, dryRun: options.dryRun, direction, counts: empty, conflicts: [], merged: [], problems, alreadyThere: false, ms: Date.now() - started, bytes: 0, ...extra })
  if (sameSide(from, to)) return fail([`both sides are the same folder: ${from.wikiDir}`])
  const pointer = readPointer(base)
  const label = from.store
  const already = (): MoveReport | undefined => {
    const current = readPointer(base)
    if (options.dryRun || !current || !sameSide(current.active, to)) return undefined
    // Already flipped (another process did it, or an earlier run was cut after the flip): nothing to copy, only leftovers to clear.
    rmSync(journalFile(base), { force: true })
    return { ok: true, dryRun: false, direction, counts: empty, conflicts: [], merged: [], problems: [], alreadyThere: true, ms: Date.now() - started, bytes: 0 }
  }
  const done = already()
  if (done) return done

  const items = listItems(from)
  if (options.dryRun) {
    const pass = transfer(items, from, to, false, "dry", label)
    const counts = countsOf(pass.rows)
    return {
      ok: counts.failed === 0,
      dryRun: true,
      direction,
      counts,
      conflicts: pass.rows.filter((r) => r.outcome === "conflict").map((r) => ({ rel: r.rel, kept: join(r.key.startsWith("skill:") ? to.skillsDir : to.wikiDir, r.rel), copy: r.copy ?? "" })),
      merged: pass.rows.filter((r) => r.outcome === "merged").map((r) => r.rel),
      problems: pass.rows.filter((r) => r.outcome === "failed").map((r) => `${r.rel}: ${r.detail ?? "failed"}`),
      alreadyThere: pointer?.store === to.store && counts.copied + counts.merged + counts.conflicts === 0,
      ms: Date.now() - started,
      bytes: pass.bytes,
    }
  }

  // The sync lease: no sync cycle and no second move while this one runs.
  const syncDir = memorySyncDirectory(base)
  const now = options.now ?? Date.now
  let lease: string | undefined
  const deadline = Date.now() + (options.waitMs ?? 20_000)
  for (;;) {
    lease = acquireLease(syncDir, now())
    if (lease !== undefined || Date.now() >= deadline) break
    await sleep(250)
  }
  if (lease === undefined) return fail(["a memory sync or another move is running; try again in a minute"])
  const releaseLease = (): void => {
    try {
      const file = join(syncDir, "sync.lease")
      if ((JSON.parse(readFileSync(file, "utf8")) as { token?: string }).token === lease) unlinkSync(file)
    } catch {
      // already gone
    }
  }

  try {
    // Another mover may have finished while this one waited for the lease.
    const doneNow = already()
    if (doneNow) return doneNow
    const pointer = readPointer(base)
    steps = 0
    stepHook = options.step
    const id = randomUUID().slice(0, 8)
    const before = readJournal(base)
    const resumed = before && sameSide(before.from, from) && sameSide(before.to, to) ? before : undefined
    const created: Record<string, string> = { ...(resumed?.created ?? {}) }
    mkdirSync(dirname(journalFile(base)), { recursive: true })
    const writeJournal = (): void => writeAtomic(journalFile(base), `${JSON.stringify({ id, from, to, at: now(), pid: process.pid, created } satisfies Journal)}\n`)
    writeJournal()
    options.hook?.("start")
    cleanTmp(to.wikiDir)
    if (to.skillsDir) cleanTmp(to.skillsDir)

    // Pass 1, no locks: writers keep working in the source meanwhile.
    const first = transfer(items, from, to, true, id, label)
    Object.assign(created, first.created)
    writeJournal()
    options.hook?.("copied")

    // Pass 2 under the locks of both folders: nobody writes now, so what changed since pass 1 is copied and the result is checked.
    const locks = [from.wikiDir, to.wikiDir].sort()
    mkdirSync(from.wikiDir, { recursive: true })
    mkdirSync(to.wikiDir, { recursive: true })
    const locked = <T>(fn: () => T): T => withFileLock(join(locks[0]!, ".wiki"), () => withFileLock(join(locks[1]!, ".wiki"), fn, 60_000), 60_000)
    let report: MoveReport | undefined
    const firstRows = new Map(first.rows.map((r) => [r.key, r]))
    locked(() => {
      options.hook?.("locked")
      const finalItems = listItems(from)
      const second = transfer(finalItems, from, to, true, id, label)
      Object.assign(created, second.created)
      // What the move did in total: what pass 1 changed counts as done, not as "identical" in the pass that found it there.
      const last = { ...second, rows: second.rows.map((r) => { const f = firstRows.get(r.key); return f && (r.outcome === "identical" || r.outcome === "contained") && f.outcome !== "identical" && f.outcome !== "contained" && f.outcome !== "failed" ? f : r }) }
      options.hook?.("delta")
      const problems = verify(finalItems, last.rows, to)
      const counts = countsOf(last.rows)
      const conflicts = last.rows.filter((r) => r.outcome === "conflict").map((r) => ({ rel: r.rel, kept: join(r.key.startsWith("skill:") ? to.skillsDir : to.wikiDir, r.rel), copy: r.copy ?? "" }))
      const merged = last.rows.filter((r) => r.outcome === "merged").map((r) => r.rel)
      if (problems.length > 0) {
        report = { ok: false, dryRun: false, direction, counts, conflicts, merged, problems: problems.slice(0, 20), alreadyThere: false, ms: Date.now() - started, bytes: last.bytes }
        return
      }
      options.hook?.("verified")
      const epoch = (pointer?.epoch ?? 0) + 1
      const record: MoveRecord = { id, at: now(), epoch, from, to, previous: pointer ?? null, created, conflicts, merged, counts }
      writeAtomic(recordFile(base), `${JSON.stringify(record, null, 2)}\n`)
      const next: StorePointer = { v: 1, store: to.store, epoch, at: now(), active: to, retired: from, via: "move" }
      writeAtomic(pointerFile(base), `${JSON.stringify(next, null, 2)}\n`)
      options.hook?.("flipped")
      report = { ok: true, dryRun: false, direction, counts, conflicts, merged, problems: [], alreadyThere: false, ms: Date.now() - started, bytes: last.bytes }
    })
    if (report?.ok) {
      try {
        rmSync(join(to.wikiDir, ".moved-to.txt"), { force: true })
        writeFileSync(join(from.wikiDir, ".moved-to.txt"), `apex memory moved to ${to.wikiDir} (${new Date(now()).toISOString()}).\nThis folder is a backup: apex does not write here any more. Delete it when you no longer need it.\n`)
      } catch {
        // the note is a courtesy
      }
      options.hook?.("noted")
      rmSync(journalFile(base), { force: true })
    }
    if (!report?.ok) markEnded(base)
    return report!
  } catch (error) {
    markEnded(base)
    throw error
  } finally {
    stepHook = undefined
    releaseLease()
  }
}

function markEnded(base: string): void {
  const journal = readJournal(base)
  if (journal && !journal.ended) {
    try {
      writeAtomic(journalFile(base), `${JSON.stringify({ ...journal, ended: true })}\n`)
    } catch {
      // best effort
    }
  }
}

/** Undo of the last move: moves back (nothing written since is lost), then removes the copies that move made if nobody edited them. */
export async function undoMove(options: { stateBase?: string; dryRun: boolean; now?: () => number; hook?: (point: MovePoint) => void; waitMs?: number }): Promise<MoveReport | undefined> {
  const base = options.stateBase ?? stateDirectory()
  const record = readMoveRecord(base)
  const pointer = readPointer(base)
  if (!record || !pointer || pointer.epoch !== record.epoch) return undefined
  const report = await moveMemory({ from: record.to, to: record.from, dryRun: options.dryRun, stateBase: base, ...(options.now ? { now: options.now } : {}), ...(options.hook ? { hook: options.hook } : {}), ...(options.waitMs !== undefined ? { waitMs: options.waitMs } : {}) })
  if (report.ok && !options.dryRun) {
    for (const [path, hash] of Object.entries(record.created)) {
      try {
        if (sha(readFileSync(path)) === hash) rmSync(path, { force: true })
      } catch {
        // already gone
      }
    }
    rmSync(recordFile(base), { force: true })
  }
  return report
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

export interface SideStats {
  readonly store: string
  readonly wikiDir: string
  readonly entities: number
  readonly logs: number
  readonly orders: number
  readonly history: number
  readonly skills: number
  readonly bytes: number
  readonly conflicts: number
}

export function sideStats(side: StoreSide): SideStats {
  const items = listItems(side)
  let bytes = 0
  for (const i of items) {
    try {
      bytes += statSync(i.abs).size
    } catch {
      // gone
    }
  }
  const count = (re: RegExp): number => items.filter((i) => i.kind === "wiki" && re.test(i.rel)).length
  let orders = 0
  try {
    orders = ordersOf(readFileSync(join(side.wikiDir, "orders.json"), "utf8"))?.length ?? 0
  } catch {
    // none
  }
  return {
    store: side.store,
    wikiDir: side.wikiDir,
    entities: count(/^entities\/(?!_)[^/]+\.md$/),
    logs: count(/^log\/[^/]+\.md$/),
    orders,
    history: count(/^\.history\//),
    skills: new Set(items.filter((i) => i.kind === "skill").map((i) => i.rel.split("/")[0])).size,
    bytes,
    conflicts: count(/^\.conflicts\//),
  }
}

export { hasApexMemory }
