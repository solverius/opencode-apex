/**
 * The local filter of Hex tuning: signals one by one, the word list, the question to the agent, the cut of a recording, and the bar
 * on the development sentences. The held-out sentences are NOT measured here (scripts/hex-filter-eval.ts, docs/HEX.md).
 * Invented sentences. Run: bun test/hex-filter.test.ts
 */
import { statSync } from "node:fs"
import { join } from "node:path"
import { checkItem, parseCheck, renderCheck } from "../core/hex-check.js"
import { cutWav, planCut, readWav, splice } from "../core/hex-cut.js"
import { createFilter, soundsLike, sound, tokens } from "../core/hex-filter.js"
import { lexicon } from "../core/hex-lexicon.js"
import { judged, measure } from "../scripts/hex-filter-eval.js"

let failed = 0
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) console.log(`  ✓ ${name}`)
  else {
    failed++
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`)
  }
}
const TERMS = ["Acmeco", "faro-sync", "Bifrost"]
const filter = createFilter(lexicon(), TERMS)
const why = (text: string) => filter.judge(text)

console.log("\n## The word list")
{
  const l = lexicon()
  check("Spanish forms, without accents, the ñ kept", l.spanish("despliegue") && l.spanish("tambien") && l.spanish("año") && !l.spanish("acmeko"))
  check("English words with their use", l.english("server") && !l.english("diploi") && l.commonEn("the") > l.commonEn("server"))
  check("a word nobody writes is in neither", !l.spanish("yeison") && !l.english("yeison"))
  check("the file is under half a megabyte", statSync(join(import.meta.dir, "..", "core", "hex-lexicon.bin")).size < 500_000)
}

console.log("\n## Signals")
{
  const has = (text: string, reason: string) => {
    const d = why(text)
    check(`${reason}: ${text}`, d.doubtful && d.reasons.includes(reason as never), JSON.stringify(d))
  }
  has("abre el panel de acmeko ahora", "unknown word")
  has("el servidor devuelve un yeison vacío", "unknown word")
  has("haz un comité con los cambios de la rama", "sounds like a term")
  has("revisa la confi gura ción del servidor", "split word")
  has("eso es, eso es, eso es, eso es", "repetition")
  has("llama al banco y pregunta por la", "cut off")
  has("guarda el fichero gracias por ver el vídeo", "stock phrase")
  has("la petición muestra un y falla", "broken sentence")
  has("lo dejamos для следующей недели", "language mix")
  for (const text of ["revisa el correo de la tarde", "mañana hablamos con calma de Acmeco", "please update the readme before friday", "pásamelo cuando puedas, que estoy revisándolo", "haz un merge de la rama y luego un deploy", "faro-sync se queda colgado con carpetas grandes", "renombra el campo created_at y el useEffect"]) check(`fine: ${text}`, !why(text).doubtful, JSON.stringify(why(text)))
  check("a term in the list is no longer strange", why("abre el panel de Zurbitor ahora mismo").score > createFilter(lexicon(), ["Zurbitor"]).judge("abre el panel de Zurbitor ahora mismo").score)
  check("the same text gives the same answer", JSON.stringify(why("el yeison vacío")) === JSON.stringify(why("el yeison vacío")))
  check("no words, no doubt", !why("").doubtful && !why("...").doubtful)
  check("sound: the same said in two ways is close, others are not", soundsLike(sound("acmeko"), sound("Acmeco")) === 1 && soundsLike(sound("diploi"), sound("deploi")) > 0.85 && soundsLike(sound("mesa"), sound("kubernetes")) < 0.5)
  const long = Array.from({ length: 30 }, () => "revisa el correo de la tarde y prepara la reunión.").join(" ")
  const t = performance.now()
  why(`${long} ${long}`)
  check("a very long text is read at once (under a second)", performance.now() - t < 1000, `${performance.now() - t} ms`)
}

console.log("\n## The question to the agent")
{
  const text = `mi clave es SECRETO123 y mañana compramos pan, fruta, leche, arroz, tomates y algo de queso para la cena del sábado con mis padres en su casa nueva del pueblo, y el servidor devuelve un yeison vacío`
  const doubt = why(text)
  const hidden = checkItem(text, doubt, (t) => t.replace("SECRETO123", "<hidden>"))!
  check("the secret is hidden in the text and in the words", !JSON.stringify(hidden).includes("SECRETO123") && hidden.text.includes("<hidden>"))
  const cut = checkItem(text, doubt, (t) => t)!
  check("with nothing to hide, only the stretch around the doubt", cut.text.startsWith("… ") && cut.text.endsWith("yeison vacío") && cut.odd.includes("yeison"))
  check("no redactor: nothing to send", checkItem(text, doubt, undefined) === undefined && checkItem(text, doubt, () => undefined) === undefined)
  check("several in one question", renderCheck([cut, hidden]).startsWith("CHECK") && /"n": 2/.test(renderCheck([cut, hidden])))
  const got = parseCheck('sure:\n```json\n{"checks":[{"n":1,"ok":true},{"n":2,"ok":"yes"},{"n":9,"ok":false},null]}\n```', 2)!
  check("answers read one by one; strange ones ignored", got.get(1) === true && got.size === 1)
  check("an unreadable answer is none", parseCheck("they all look fine", 2) === undefined)
}

console.log("\n## Cutting a recording")
{
  const RATE = 16_000
  /** Bursts of noise (words) of `word` ms with `gap` ms between them; a pause of `pause` ms after the words listed. */
  const speech = (count: number, pauses: number[], quiet = 0) => {
    const parts: number[] = []
    const add = (ms: number, loud: number) => {
      for (let i = 0; i < (ms * RATE) / 1000; i++) parts.push(Math.round(Math.sin(i * 0.3) * loud))
    }
    for (let i = 0; i < count; i++) {
      add(350, 9000)
      add(pauses.includes(i) ? 500 : 50, quiet)
    }
    const data = Buffer.alloc(parts.length * 2)
    parts.forEach((v, i) => data.writeInt16LE(v, i * 2))
    const head = cutWav(Buffer.concat([header(4), Buffer.alloc(4)]), { fromMs: 0, toMs: 1 })!.subarray(0, 44)
    head.writeUInt32LE(36 + data.length, 4)
    head.writeUInt32LE(data.length, 40)
    return Buffer.concat([head, data])
  }
  function header(size: number): Buffer {
    const h = Buffer.alloc(44)
    h.write("RIFF", 0)
    h.writeUInt32LE(36 + size, 4)
    h.write("WAVEfmt ", 8)
    h.writeUInt32LE(16, 16)
    h.writeUInt16LE(1, 20)
    h.writeUInt16LE(1, 22)
    h.writeUInt32LE(RATE, 24)
    h.writeUInt32LE(RATE * 2, 28)
    h.writeUInt16LE(2, 32)
    h.writeUInt16LE(16, 34)
    h.write("data", 36)
    h.writeUInt32LE(size, 40)
    return h
  }
  const list = Array.from({ length: 60 }, (_, i) => `palab${"abcdefghij"[Math.floor(i / 10)]}${"abcdefghij"[i % 10]}`)
  const text = list.join(" ")
  const at = (i: number) => text.indexOf(list[i]!)
  const wav = speech(60, [9, 19, 29, 39, 49])
  const options = { least: 10_000, worth: 3000 }
  const piece = planCut(wav, text, at(30), at(32), options)
  const wordMs = (i: number) => i * 400 + [9, 19, 29, 39, 49].filter((p) => p < i).length * 450
  check("a long recording is cut at pauses, with the doubt well inside", !!piece && piece.fromMs < wordMs(30) - 1500 && piece.toMs > wordMs(32) + 1500 && piece.toMs - piece.fromMs < 20_000, JSON.stringify(piece))
  const cut = cutWav(wav, piece!)!
  const shape = readWav(cut)!
  check("the piece is a WAV of its own with that length", Math.abs((shape.bytes / 2 / RATE) * 1000 - (piece!.toMs - piece!.fromMs)) < 2)
  check("a short recording is not cut (10 s are billed anyway)", planCut(speech(20, [9]), list.slice(0, 20).join(" "), 0, 5, options) === undefined)
  check("no pauses: sent whole", planCut(speech(60, []), text, at(30), at(32), options) === undefined)
  check("noise as loud as the voice: sent whole", planCut(speech(60, [9, 19, 29, 39, 49], 5000), text, at(30), at(32), options) === undefined)
  check("not a WAV apex can read: sent whole", planCut(Buffer.from("{}"), text, 0, 5, options) === undefined && cutWav(Buffer.from("{}"), { fromMs: 0, toMs: 1 }) === undefined)

  const hex = "Mañana reviso el correo. Luego abre el panel de acmeko ahora mismo y dime qué sale. Y compra pan."
  const spot = { from: hex.indexOf("acmeko"), to: hex.indexOf("acmeko") + 6 }
  const open = { start: false, end: false }
  const ok = splice(hex, "abre el panel de Acmeco ahora mismo y dime", spot, open)
  check("the piece goes back in its place", ok?.reference === "Mañana reviso el correo. Luego abre el panel de Acmeco ahora mismo y dime qué sale. Y compra pan." && ok.window === "abre el panel de acmeko ahora mismo y dime", JSON.stringify(ok))
  check("a piece that starts inside the doubt does not fit", splice(hex, "de Acmeco ahora mismo y dime", spot, open) === undefined)
  check("a piece with other words does not fit", splice(hex, "gracias por ver el vídeo", spot, open) === undefined)
  check("two places fit: not used", splice("abre el panel y abre el panel de acmeko ahora mismo", "abre el panel de Acmeco ahora mismo", { from: 32, to: 38 }, open) === undefined)
  check("the start of the recording needs no words before", splice("acmeko no carga hoy y mañana ya veremos", "Acmeco no carga hoy y mañana", { from: 0, to: 6 }, { start: true, end: false })?.reference === "Acmeco no carga hoy y mañana ya veremos")
}

console.log("\n## The bar, on the development sentences")
for (const name of ["dev", "dev2"]) {
  const list = judged(name)
  const m = measure(list)
  console.log(`  ${name}: nonsense ${(m.nonsense.share * 100).toFixed(1)}%, good sent ${(m.good.share * 100).toFixed(1)}%, audio not sent ${(m.audioSaved * 100).toFixed(1)}%`)
  // A guard against getting worse, not the measure of quality: these sentences helped to choose the weights.
  check(`${name}: no worse than when it was tuned`, m.nonsense.share >= 0.79 && m.good.share <= 0.29)
  check(`${name}: every spot points at real words`, list.every((i) => i.doubt.spots.every((s) => s.from >= 0 && s.to < tokens(i.heard).length && s.from <= s.to)))
}
if (failed) process.exit(1)
console.log("\nall passed")
