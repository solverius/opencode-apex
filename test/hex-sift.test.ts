/**
 * Hex tuning with the filter on, end to end with fakes: which dictations go to the transcriber, what the agent reads, the random
 * sample, what is read again, and the figures. Invented sentences. Run: bun test/hex-sift.test.ts
 */
import { existsSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { regressions, runPass } from "../core/hex-pass.js"
import { rateOf, sifted } from "../core/hex-figures.js"
import { weekly } from "../core/hex-report.js"
import { changeState, readState, type ClipRecord } from "../core/hex-store.js"
import { readProposals } from "../core/proposals.js"
import { proposing, world } from "./hex-world.js"

let failed = 0
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) console.log(`  ✓ ${name}`)
  else {
    failed++
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`)
  }
}
const roots: string[] = []
const answers = (judge: (text: string) => boolean) => async (prompt: string) => {
  const items = JSON.parse(prompt.slice(prompt.indexOf("["))) as { n: number; text: string }[]
  return JSON.stringify({ checks: items.map((i) => ({ n: i.n, ok: judge(i.text) })) })
}
const mk = (o: Parameters<typeof world>[0] = {}) => {
  const w = world({ known: [["acmeco", "Acmeco"]], filter: "doubtful", check: answers((t) => !/acmeko/.test(t)), ask: proposing("Acmeco", ["acmeko"]), ...o })
  roots.push(w.root)
  return w
}
const BAD = ["abre el panel de Acmeco ahora", "entra en Acmeco y revisa el despliegue", "mañana hablamos de Acmeco con calma", "la factura de Acmeco no llega nunca"]
const FINE = ["revisa el correo de la tarde", "please update the readme before friday", "el tren sale a las siete", "compra pan y leche antes de volver"]
const fill = (w: ReturnType<typeof mk>) => {
  for (const say of BAD) w.addClip({ say, hear: { Acmeco: "acmeko" } })
  for (const say of FINE) w.addClip({ say })
}
const clips = (w: ReturnType<typeof mk>) => Object.values(readState(w.dir).clips)
const count = (w: ReturnType<typeof mk>, status: string) => clips(w).filter((c) => c.status === status).length

try {
  console.log("\n## Only the doubtful ones are sent, and the module still learns")
  {
    const w = mk()
    fill(w)
    const text = await w.controller.run("command")
    check("4 of 8 sent, 4 looked right", w.secondCalls.length === 4 && count(w, "passed") === 4, text)
    check("one question for all of them", w.checks.length === 1)
    check("the agent did not get the ones that look right", !/correo|readme|tren|leche/.test(w.checks[0]!))
    check("the proposal is there", readProposals(w.proposals).filter((p) => p.kind === "hex" && p.status === "pending").length === 1, text)
    await w.controller.run("command")
    check("a second pass reads, asks and sends nothing again", w.secondCalls.length === 4 && w.checks.length === 1)
    const state = readFileSync(join(w.dir, "state.json"), "utf8")
    const marks = clips(w).map(({ hex: _hex, ref: _ref, ...rest }) => rest)
    check("the state keeps reasons and counts, not the doubtful words", !/acmeko|panel|correo/i.test(JSON.stringify(marks)) && /unknown word/.test(state))
    const status = await w.controller.status()
    check("status: looked at, doubtful, sent, minutes saved", /8 dictations looked at, 4 doubtful, 4 sent for a doubt · 0\.7 min of audio saved/.test(status), status)
    check("status says that the agent reads phrases and how to stop it", /agent reads the doubtful phrases \(hexTuning\.filterModel false/.test(status))
    check("status has no words of a dictation besides the word pairs", !/panel|correo|despliegue/.test(status))
  }

  console.log("\n## The agent clears, stays silent or is off")
  {
    const clears = mk({ check: answers(() => true) })
    fill(clears)
    await clears.controller.run("command")
    check("it says they make sense: nothing is sent", clears.secondCalls.length === 0 && count(clears, "passed") === 8)
    check("and status counts them", /4 made sense to the agent/.test(await clears.controller.status()))

    const silent = mk({ check: async () => undefined })
    fill(silent)
    const first = await silent.controller.run("command")
    check("no answer: they wait and the pass says so", silent.secondCalls.length === 0 && count(silent, "asking") === 4 && /did not read/.test(first), first)
    await silent.controller.run("command")
    await silent.controller.run("command")
    check("after three passes without an answer they are sent", silent.secondCalls.length === 4 && count(silent, "asking") === 0)

    const off = mk({ filterModel: false })
    fill(off)
    await off.controller.run("command")
    check("filterModel false: no phrase goes to the agent, the filter decides", off.checks.length === 0 && off.secondCalls.length === 4)
    check("and status says it", /no phrase goes to the agent/.test(await off.controller.status()))

    const bare = mk({ redact: null })
    fill(bare)
    await bare.controller.run("command")
    check("nobody to hide secrets: no phrase goes to the agent", bare.checks.length === 0 && bare.secondCalls.length === 4)

    const secret = mk({ redact: (t) => t.replace(/clave-\w+/g, "<hidden>") })
    secret.addClip({ say: "entra en Acmeco con clave-abc123 y dime", hear: { Acmeco: "acmeko" } })
    await secret.controller.run("command")
    check("a secret is hidden before the question", secret.checks.length === 1 && /<hidden>/.test(secret.checks[0]!) && !/abc123/.test(secret.checks[0]!))
  }

  console.log("\n## Random sample")
  {
    let draws = 0
    const w = mk({ draw: () => (draws++ % 2 === 0 ? 0.01 : 0.9) })
    for (const say of FINE) w.addClip({ say, ...(say === FINE[0] ? { second: { kind: "text", text: "revisa el correo de la noche" } as const } : {}) })
    for (const say of FINE) w.addClip({ say: `${say} otra vez`, second: { kind: "text", text: `${say} otra ves` } })
    await w.controller.run("command")
    const s = sifted(clips(w))
    check("the ones drawn go although they look right", w.secondCalls.length === 4 && s.sample.compared === 4 && s.doubtful === 0)
    check("what it found is in the status", s.sample.differ > 0 && new RegExp(`Random sample of what looked right: 4 sent, ${s.sample.differ} differed`).test(await w.controller.status()))
    const none = mk({ samplePercent: 0, draw: () => 0 })
    fill(none)
    await none.controller.run("command")
    check("0 removes it", none.secondCalls.length === 4 && /Random sample: off/.test(await none.controller.status()))
    const every = mk({ samplePercent: 100 })
    fill(every)
    await every.controller.run("command")
    check("100 sends all", every.secondCalls.length === 8)
    const tail = mk({ draw: () => 0.0499 })
    for (const say of FINE) tail.addClip({ say })
    await tail.controller.run("command")
    check("5 percent by default", tail.config.samplePercent === 5 && tail.secondCalls.length === 4)
  }

  console.log("\n## Read once, and again when the terms or Hex's model change")
  {
    const known: [string, string][] = [["bifrost", "Bifrost"]]
    let draws = 0
    const w = mk({ known, filterModel: false, draw: () => (draws++, 0.9) })
    w.addClip({ say: "guarda la quesadilla en la rama del servidor" })
    w.addClip({ say: "el tren sale a las siete" })
    await w.controller.run("command")
    check("nothing to doubt with these terms", w.secondCalls.length === 0 && count(w, "passed") === 2)
    const seen = clips(w)[0]!.seen
    await w.controller.run("command")
    check("not read again while nothing changes", clips(w).every((c) => c.seen === seen))
    await w.hex.setVocabulary([{ term: "Kesadiya", soundsLike: [] }])
    await w.controller.run("command")
    check("a new term in Hex's list: read again, and now it sounds like it", w.secondCalls.length === 1 && clips(w).some((c) => c.reasons?.includes("sounds like a term")), JSON.stringify(clips(w).map((c) => [c.status, c.score])))
    check("the sample is not drawn again", draws === 2)
    const { readFake, writeFake } = await import("./hex-fake.js")
    const before = clips(w).find((c) => c.status === "passed")!.seen
    writeFake(w.stateFile, { ...readFake(w.stateFile), model: "m2" })
    await w.controller.run("command")
    check("another speech model: read again", clips(w).find((c) => c.status === "passed")!.seen !== before)

    w.advance(31 * 86_400_000)
    await w.controller.run("command")
    await w.hex.setVocabulary([{ term: "Otrotermino", soundsLike: [] }])
    await w.controller.run("command")
    check("a dictation whose text was deleted stays as it was", clips(w).filter((c) => c.status === "passed").every((c) => c.hex === undefined) && count(w, "passed") === 1)

    const m = mk({ check: answers(() => true) })
    fill(m)
    await m.controller.run("command")
    await m.hex.setVocabulary([{ term: "Zurbitor", soundsLike: [] }])
    await m.controller.run("command")
    check("the agent is not asked again for the same doubt", m.checks.length === 1 && count(m, "passed") === 8)
  }

  console.log("\n## filter: all, as before")
  {
    const w = mk({ filter: "all" })
    fill(w)
    await w.controller.run("command")
    check("every short dictation is sent and no phrase goes to the agent", w.secondCalls.length === 8 && w.checks.length === 0)
    check("status says the filter is off", /Filter: off/.test(await w.controller.status()))
    const back = mk({ samplePercent: 0 })
    fill(back)
    await back.controller.run("command")
    ;(back.config as { filter: string }).filter = "all"
    await back.controller.run("command")
    check("changing to all sends the ones that had passed, once", back.secondCalls.length === 8 && new Set(back.secondCalls).size === 8)
  }

  console.log("\n## Budgets, and a state written by 2.4.41")
  {
    const w = mk({ perHour: 1, filterModel: false })
    for (let i = 0; i < 9; i++) w.addClip({ say: `abre Acmeco número ${i + 2} ahora`, hear: { Acmeco: "acmeko" } })
    const text = await w.controller.run("command")
    check("the hour budget still counts", w.secondCalls.length === 6 && /hour budget/.test(text), text)
    const battery = mk({ battery: true })
    fill(battery)
    await battery.controller.run("command")
    check("on battery nothing is read, asked or sent", battery.checks.length === 0 && battery.secondCalls.length === 0 && count(battery, "queued") === 8)
    const old = mk({ filterModel: false })
    fill(old)
    changeState(old.dir, (s) => {
      for (const d of old.hex.history()) s.clips[d.id] = { id: d.id, at: d.at, audioMs: d.audioMs, status: "queued", hex: d.raw }
    })
    await old.controller.run("command")
    check("dictations an older version left waiting go through the filter", old.secondCalls.length === 4 && count(old, "passed") === 4)
  }

  console.log("\n## Only the doubtful stretch")
  {
    const long = "primero revisa el correo de la tarde y luego abre el panel de Acmeco ahora mismo y dime qué sale en la pantalla de la entrada"
    const run = async (reply: (piece: unknown) => string) => {
      const w = mk({ filterModel: false })
      w.addClip({ say: long, hear: { Acmeco: "acmeko" } })
      changeState(w.dir, (s) => {
        const d = w.hex.history()[0]!
        s.clips[d.id] = { id: d.id, at: d.at, audioMs: 28_000, status: "queued", hex: d.raw }
      })
      const sent: unknown[] = []
      const text = await runPass({ dir: w.dir, hex: w.hex, now: w.clock, config: w.config, known: async () => new Map([["acmeco", "Acmeco"]]), battery: () => false, proposals: w.proposals, ask: async () => undefined, piece: () => ({ fromMs: 8000, toMs: 19_000 }), second: async (_wav, piece) => (sent.push(piece), { kind: "text", text: reply(piece) }) })
      return { w, sent, text, clip: clips(w)[0]! }
    }
    const good = await run(() => "abre el panel de Acmeco ahora mismo y dime")
    check("one piece is sent and the reference is the whole dictation", good.sent.length === 1 && good.clip.status === "done" && good.clip.ref === long, JSON.stringify(good.clip))
    check("11 s are counted, not 28", good.clip.seconds === 11 && readState(good.w.dir).usage[0]!.seconds === 11 && sifted(clips(good.w)).saved === 17)
    const bad = await run((piece) => (piece ? "otra cosa que no encaja con nada" : long))
    check("a piece that does not fit: the whole recording goes after it", bad.sent.length === 2 && bad.sent[1] === undefined && bad.clip.status === "done" && bad.clip.ref === long)
    check("both are counted", bad.clip.seconds === 39 && readState(bad.w.dir).usage.reduce((s, u) => s + u.seconds, 0) === 39)
  }

  console.log("\n## Figures that do not jump because of the filter")
  {
    const now = Date.now()
    const clip = (id: string, at: number, more: Partial<ClipRecord>): ClipRecord => ({ id, at, audioMs: 5000, status: "done", ...more })
    // Before the change everything was compared (1 wrong of 12); after it, only the doubtful ones (4 of 12), and three times more passed.
    const before = Array.from({ length: 10 }, (_, i) => clip(`b${i}`, now - 3_600_000 - i, { words: 12, wrong: 1 }))
    const after = Array.from({ length: 10 }, (_, i) => clip(`a${i}`, now + 1000 + i, { words: 12, wrong: 4, route: "doubt", score: 1, doubtful: true }))
    const passed = Array.from({ length: 40 }, (_, i) => clip(`p${i}`, now + 2000 + i, { status: "passed", score: 0 }))
    const w = mk()
    const put = (list: ClipRecord[]) => changeState(w.dir, (s) => {
      s.clips = Object.fromEntries(list.map((c) => [c.id, c]))
      s.learned = [{ id: "l1", term: "Acmeco", heard: "acmeko", at: now, mode: "unsupervised", gain: { before: 1, after: 0, clips: 3 } }]
    })
    put([...before, ...after, ...passed])
    check("turning the filter on does not undo a good change", regressions(w.dir, now + 10_000).length === 0)
    put([...before, ...after.map((c) => ({ ...c, wrong: 12 })), ...passed.slice(0, 10)])
    check("a clear rise is still seen", regressions(w.dir, now + 10_000).join() === "l1")
    const sample = clip("s", now, { words: 12, wrong: 6, route: "sample", score: 0 })
    check("the errors of the sample count for the ones that were not sent", rateOf([...after, ...passed, sample]).rate > rateOf([...after, ...passed]).rate)
    const day = { words: 120, wrong: 40, clips: 10 }
    const state = { ...readState(w.dir), clips: Object.fromEntries([...after, ...passed].map((c) => [c.id, c])) }
    const d = new Date(now)
    state.days = { [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`]: day }
    check("the weekly rate counts them too", weekly(state)[0]!.rate < 0.1, String(weekly(state)[0]!.rate))

    const u = mk({ mode: "unsupervised", check: answers(() => true) })
    changeState(u.dir, (s) => void s.learned.push({ id: "l2", term: "Acmeco", heard: "acmeko", at: u.clock() - 3_600_000, mode: "unsupervised", gain: { before: 1, after: 0, clips: 3 } }))
    u.addClip({ say: "la casa de Acmeco es grande" })
    await u.controller.run("command")
    check("a dictation with a term learned on its own is always sent: it shows the harm", u.secondCalls.length === 1 && clips(u)[0]!.route === "watch")
  }

  console.log("\n## What looked right still protects")
  {
    const w = mk({ known: [["synter", "Synter"]], ask: proposing("Synter", ["sinter"]), check: answers((t) => /calle/.test(t)) })
    for (const say of ["abre Synter en el navegador", "reinicia Synter después del despliegue", "mañana configuro Synter otra vez"]) w.addClip({ say, hear: { Synter: "sinter" } })
    w.addClip({ say: "la calle sinter está cerrada hoy" })
    const text = await w.controller.run("command")
    check("a word really said in a dictation that was not sent is not replaced", readProposals(w.proposals).length === 0 && /really said elsewhere/.test(text), text)
  }

  console.log("\n## Nothing in the logs")
  {
    const sources = ["hex-sift", "hex-filter", "hex-check", "hex-cut", "hex-figures", "hex-lexicon"].map((n) => readFileSync(join(import.meta.dir, "..", "core", `${n}.ts`), "utf8")).join("\n")
    check("the filter has no log call and no network", !/console\.|pluginLog|fetch\(|node:https?/.test(sources))
    const off = mk()
    off.config.transcriber = ""
    fill(off)
    await off.controller.run("command")
    check("with no transcriber nothing is read or asked", off.checks.length === 0 && !existsSync(join(off.dir, "state.json")))
  }
} finally {
  for (const r of roots) rmSync(r, { recursive: true, force: true })
}
if (failed) process.exit(1)
console.log("\nall passed")
