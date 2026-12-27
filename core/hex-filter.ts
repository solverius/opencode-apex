/**
 * The local filter of the Hex tuner (docs/HEX.md): reads what Hex wrote and says how suspicious it is, with reasons. Code only: no
 * model, no network, no files besides the word list. It looks for words that exist in neither language, words that sound like a known
 * term, repetitions, broken sentences and odd mixes of languages. Pure: the same text and terms give the same answer.
 *
 * Reasons are names of signals, never text. The spots (which words) stay in memory: the state file keeps reasons and counts only.
 */
import { bareWord } from "./hex-lexicon-format.js"
import type { Lexicon } from "./hex-lexicon.js"
import { EVERYDAY_WORDS, TECHNICAL } from "./hex-terms.js"

export type Reason = "stock phrase" | "unknown word" | "sounds like a term" | "split word" | "repetition" | "broken sentence" | "language mix" | "cut off"

export interface Spot {
  readonly reason: Reason
  readonly points: number
  /** First and last word (index in `tokens`). */
  readonly from: number
  readonly to: number
  /** The term it sounds like. */
  readonly near?: string
}

export interface Suspicion {
  /** Points of the strongest signal and a part of the others; `DOUBT` or more is doubtful. */
  readonly score: number
  readonly doubtful: boolean
  readonly reasons: readonly Reason[]
  readonly spots: readonly Spot[]
}

/** From this many points a dictation is doubtful when the filter decides alone. */
export const DOUBT = 0.65
/** The agent reads from here: it clears nearly all the good ones, so asking about a few more finds more mistakes and sends no more audio. */
export const ASK = 0.55

/** Weights chosen on the two development sets of test/fixtures (never on the held-out one); figures in docs/HEX.md. */
const W = {
  /** Likeness from which a sound counts, and how much more makes it count whole. */
  alike: 0.61,
  width: 0.18,
  /** How suspicious a word is by how often people say it: hardly ever, now and then, often, all the time. */
  rare: 1,
  sometimes: 0.8,
  often: 0.75,
  always: 0.35,
  /** In a message full of software words even a very common word may be a term gone wrong. */
  software: 0.5,
  /** A message that is not about software. */
  home: 0.35,
  /** The first word of a sentence: usually an order (abre, sube). */
  first: 0.6,
  /** Phrases made of very common words, and phrases that begin or end in a joint (el, de, que…). */
  plain: 0.25,
  loose: 0.85,
  /** A word of the other language that is not a known term. */
  mix: 0.35,
  /** An unknown word with a capital: probably a name. */
  capital: 0.5,
  /** What the other signals add to the strongest one. */
  rest: 0.05,
} as const

export interface Token {
  readonly text: string
  readonly bare: string
  readonly start: number
  readonly end: number
  /** A capital that is not the start of a sentence: probably a name. */
  readonly name: boolean
  /** A pause mark (comma, period…) comes right before. */
  readonly breakBefore: boolean
  readonly sentenceStart: boolean
  /** Part of something written as code: created_at, useEffect, v2.1. */
  readonly code: boolean
}

export function tokens(text: string): Token[] {
  const clean = text.normalize("NFC")
  const out: Token[] = []
  let end = 0
  for (const m of clean.matchAll(/[\p{L}\p{N}]+/gu)) {
    const between = clean.slice(end, m.index)
    const sentenceStart = out.length === 0 || /[.!?…\n¿¡:]/.test(between)
    out.push({ text: m[0], bare: bareWord(m[0]), start: m.index, end: m.index + m[0].length, name: !sentenceStart && /^\p{Lu}/u.test(m[0]), breakBefore: out.length === 0 || /[^\s\-_/'’]/.test(between), sentenceStart, code: /\p{Ll}\p{Lu}/u.test(m[0]) || clean[m.index - 1] === "_" || clean[m.index + m[0].length] === "_" })
    end = m.index + m[0].length
  }
  return out
}

// ---------- sound ----------

/** A word (or several joined) as it sounds, one letter for each sound, read as Spanish. The same rules read both sides. */
export function sound(word: string): string {
  return bareWord(word)
    .replace(/[^a-zñ]/g, "")
    .replace(/sch|sh|ch|tch/g, "C")
    .replace(/ph/g, "f")
    .replace(/th/g, "z")
    .replace(/ck|qu(?=[ei])|q|c(?![eiC])|k/g, "k")
    .replace(/x/g, "ks")
    .replace(/g(?=[ei])/g, "j")
    .replace(/gu(?=[ei])/g, "g")
    .replace(/h/g, "")
    .replace(/[zc]/g, "s")
    .replace(/v/g, "b")
    .replace(/w/g, "u")
    .replace(/ll/g, "y")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/y(?![aeiou])/g, "i")
    .replace(/(.)\1+/g, "$1")
}

const VOWEL = /[aeiou]/
const CLOSE = ["pb", "td", "kg", "sC", "mn", "rl", "yC", "bf", "yi", "gj", "kj", "ub", "ug", "nñ", "yj"]
const close = new Set(CLOSE.flatMap((p) => [p, `${p[1]}${p[0]}`]))
const gap = (c: string): number => (VOWEL.test(c) ? 0.5 : c === "s" || c === "n" ? 0.8 : 1)
const swap = (a: string, b: string): number => (a === b ? 0 : (VOWEL.test(a) && VOWEL.test(b)) || close.has(a + b) ? 0.5 : 1.2)

/** The costs above by letter code, and two rows used again: this runs thousands of times for each dictation. */
const code = (c: string): number => c.charCodeAt(0) & 63
// `sound` never leaves a c or a q (the ñ takes the code of the q).
const LETTERS = [..."abdefghijklmnoprstuvwxyzñC"]
const GAP = new Float64Array(64)
const SWAP = new Float64Array(64 * 64)
for (const a of LETTERS) {
  GAP[code(a)] = gap(a)
  for (const b of LETTERS) SWAP[code(a) * 64 + code(b)] = swap(a, b)
}
const codes = (key: string): Uint8Array => Uint8Array.from(key, code)
let above = new Float64Array(256)
let current = new Float64Array(256)

/** 1: they sound the same. Vowels and neighbouring consonants cost half: that is how speech models miss. Under `least`: 0. */
function likeness(a: Uint8Array, b: Uint8Array, least: number): number {
  const longest = Math.max(a.length, b.length)
  if (longest === 0 || longest > 250) return 0
  const most = (1 - least) * longest + 1e-9
  if (Math.abs(a.length - b.length) * 0.5 > most) return 0
  above[0] = 0
  for (let j = 0; j < b.length; j++) above[j + 1] = above[j]! + GAP[b[j]!]!
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!
    const drop = GAP[x]!
    let left = above[0]! + drop
    let lowest = left
    current[0] = left
    for (let j = 0; j < b.length; j++) {
      const y = b[j]!
      left = Math.min(above[j]! + SWAP[x * 64 + y]!, above[j + 1]! + drop, left + GAP[y]!)
      current[j + 1] = left
      if (left < lowest) lowest = left
    }
    if (lowest > most) return 0
    const swapped = above
    above = current
    current = swapped
  }
  return Math.max(0, 1 - above[b.length]! / longest)
}

export const soundsLike = (a: string, b: string): number => likeness(codes(a), codes(b), 0)

// ---------- words ----------

const set = (text: string): ReadonlySet<string> => new Set(text.trim().split(/\s+/))
const EVERYDAY = new Set(EVERYDAY_WORDS.map(bareWord))
const TECH = new Set(TECHNICAL.map((t) => bareWord(t.term)))
/** Spanish words that say the message is about software: a word that sounds like a technical term is more suspicious next to them. */
const WORKSHOP = set(`rama ramas fichero ficheros archivo archivos carpeta carpetas codigo funcion funciones variable variables tabla tablas migracion servidor servidores base consulta consultas pantalla pantallas formulario boton menu usuario usuarios sesion clave campo linea lineas version versiones
proyecto proyectos repositorio despliegue desplegar produccion contenedor contenedores imagen cola colas proceso procesos dependencia dependencias paquete paquetes interfaz pagina peticion peticiones respuesta error errores fallo fallos comando instala instalar ejecuta ejecutar ejecutes compila arranca reinicia servicio servicios modulo clase metodo objeto elementos vacio cambios datos
ruta rutas esquemas firma firmas licencia licencias producto productos tipo tipos grafica graficas metrica metricas alerta alertas pago pagos pedido pedidos copia copias modelo modelos nodo nodos disco discos externo indice indices mensaje mensajes registro registros vista vistas cuenta cuentas evento eventos parametro parametros valor valores prueba pruebas texto textos correo correos cabecera barra capa capas entorno entornos memoria red tarea tareas permiso permisos cadena cadenas bloque bloques lista listas columna columnas fila filas filtro filtros
ventana ventanas pestaña pestañas opcion opciones ajustes documento documentos plantillas etiqueta etiquetas icono iconos imagenes esquema modulos clases metodos componentes proceso hilo hilos puerto puertos direccion conexion conexiones cliente clientes panel tablero plugin informe informes pulsa termina terminal responde borrar guardar crear crea crean cargar carga descarga ejecucion compilar entrada salida pagina paginas paginar validar valida validas
autenticacion contraseña enlace buscador navegador componente configuracion extension plantilla actualiza borra unitarios subir comillas
file files folder code function table server user users run rebuild build page image packages reload restart restarts dies returns return database screen field branch line lines version app error errors fix deploy command`)
/** Of those, the ones people also say at home: it takes two of them to say the message is about software. */
const AT_HOME = set(`lista listas carga cargar descarga cuenta cuentas correo correos valor valores memoria tarea tareas entrada salida red direccion conexion puerto puertos barra capa texto textos proceso procesos cadena cadenas imagen imagenes pagina paginas linea lineas campo clave base menu boton tabla tablas mensaje mensajes ventana ventanas tipo tipos producto productos
licencia licencias firma firmas pago pagos pedido pedidos cambios crear crea crean guardar borrar cliente clientes registro registros paquete paquetes panel informe informes version respuesta responde documento documentos modelo modelos copia copias disco discos externo evento eventos ruta rutas prueba pruebas servicio servicios error errores fallo fallos pantalla pantallas columna columnas
fila filas vista vistas permiso permisos bloque bloques filtro filtros opcion opciones ajustes etiqueta etiquetas icono iconos hilo hilos usuario metodo objeto elementos vacio datos carpeta carpetas archivo archivos termina terminal enlace componente actualiza subir arranca grafica graficas metrica metricas alerta alertas
image page line lines table table run running returns return field build order`)
const WEAK_END = set(`el la los las un una unos unas de del al en con por para sin sobre entre que y o ni pero porque cuando si mi tu su mis tus sus muy the a an of to in on at with for from and or but my your his her its our their is are very`)
const DETERMINERS = set(`el los las un una unos unas del al the an`)
const ENGLISH_ONLY = set(`the of and to is are was were with for from that this these those what when where which who how have has had been would could should will your they them their there our we you it its on at by an but not don doesn didn isn can can't i my`)
const SPANISH_ONLY = set(`el los las un una unos unas del de que y en por para con sin pero porque cuando como donde es son esta estan muy mas se su sus lo le les al ya yo tu ni si esto eso ese esa este`)

/** What speech models add by themselves to silence: the closing lines of videos and their subtitles. */
const STOCK = /gracias por (?:ver|vernos|su atencion|escuchar|mirar)|hasta la proxima|suscribete|subtitulos (?:por|realizados|creados)|amara org|dale (?:a )?like|thanks? (?:you )?for (?:watching|listening)|see you (?:in the )?next|(?:like and|please) subscribe|subtitles by/
/** Nearly never follow each other: an article before a joint, a joint before another. */
const ARTICLE = set(`un una unos unas el los del al`)
const NOT_AFTER_ARTICLE = set(`y o e u en con por para sin al del a si como pero porque se me te nos lo le les fue es son era hay ha han hubo esta estan tiene tienen`)
const JOINT = set(`de a en con por para sin`)
const NOT_AFTER_JOINT = set(`de al del y o en con pero se me te es son ha han`)

const CLITICS = /^(.{3,}?)(?:(?:me|te|se|nos|os)?(?:lo|la|los|las|le|les)|me|te|se|nos|os|melo|mela)$/

/** A word people really say that the list may lack: verbs with pronouns, diminutives, anglicisms made verbs. */
function derived(word: string, lex: Lexicon): boolean {
  const c = CLITICS.exec(word)
  if (c && (/(?:[aei]r|ndo)$/.test(c[1]!) || c[1]!.length >= 3) && lex.spanish(c[1]!)) return true
  // vámonos, sentémonos: the s falls before "nos".
  if (/monos$/.test(word) && lex.spanish(`${word.slice(0, -3)}s`)) return true
  const mente = /^(.{4,})mente$/.exec(word)
  if (mente && lex.spanish(mente[1]!)) return true
  const small = /^(.{3,}?)(?:c?it[oa]s?|ill[oa]s?|azos?|ísimo|isim[oa]s?)$/.exec(word)
  if (small && ["o", "a", "e", "", "os", "as"].some((e) => lex.commonEs(small[1]! + e) >= 3 || (small[1]!.length >= 5 && lex.spanish(small[1]! + e)))) return true
  const verb = /^(.{3,}?)(?:e(?:ar|a|o|as|an|e|es|en|ado|ada|ados|adas|ando|amos|aba|aban|aste|aron|are|ara|aria)|ar|ado|ada|ando|ice|ices|icen|ique|iques|iquen|iza|izas|izan|izo|izar|izado|izada)(?:me|te|se|lo|la|los|las|le|les|melo|telo|selo)?$/.exec(word)
  if (verb && [verb[1]!, `${verb[1]!}e`, verb[1]!.replace(/(.)\1$/, "$1")].some((s) => TECH.has(s) || lex.commonEn(s) >= 7)) return true
  // changelog, lockfile: two common English words in one.
  if (word.length >= 7 && word.length <= 14) for (let i = 3; i <= word.length - 3; i++) if (lex.commonEn(word.slice(0, i)) >= 7 && lex.commonEn(word.slice(i)) >= 7) return true
  const prefixed = /^(?:re|des|pre|sub|super|auto|multi|micro|anti|ultra|semi|inter|mini|un|non|over|under)(.{4,})$/.exec(word)
  if (prefixed && (lex.commonEs(prefixed[1]!) >= 3 || (prefixed[1]!.length >= (/^(?:re|des)/.test(word) ? 5 : 7) && lex.spanish(prefixed[1]!)) || lex.commonEn(prefixed[1]!) >= 5)) return true
  return false
}

/** Points of a likeness, 0 to 1. */
const closeness = (like: number): number => Math.max(0, Math.min(1, (like - W.alike) / W.width))

/** Longer technical terms, for the words of a phrase that only share a root with one (el componente, cliente y). */
const TECH_ROOTS = TECHNICAL.filter((t) => t.term.length >= 5).map((t) => ({ term: t.term, own: false }))

/** The word and the term share their root (importes, import): that is how it is said, not a mistake. */
function related(word: string, target: { term: string; own: boolean }, english: boolean): boolean {
  const term = bareWord(target.term)
  let shared = 0
  while (shared < word.length && shared < term.length && word[shared] === term[shared]) shared++
  return shared === term.length ? shared >= 3 : !english && !target.own && shared >= Math.max(4, term.length * 0.6)
}

/** bórrame, súbele: an order with its pronoun, stressed as Spanish does. Speech models do not turn English terms into that. */
const withPronoun = (text: string, lex: Lexicon): boolean => /[áéíóú].*(?:me|te|se|nos|l[aeo]s?)$/i.test(text) && lex.spanish(CLITICS.exec(bareWord(text))?.[1] ?? "-")

export interface Listener {
  judge(text: string): Suspicion
}

interface Target {
  readonly term: string
  readonly key: string
  readonly codes: Uint8Array
  /** Letters of the key, one bit each: two keys that share few cannot sound alike. */
  readonly letters: number
  /** One of the person's own terms, not of the general list. */
  readonly own: boolean
}

const bits = (key: string): number => [...key].reduce((sum, c) => sum | (1 << (c.charCodeAt(0) & 31)), 0)
const ones = (n: number): number => {
  let count = 0
  for (let rest = n; rest !== 0; rest &= rest - 1) count++
  return count
}

/** Most of the person's own terms compared by sound: a huge dependency list would make every word sound like something. */
const MAX_OWN = 1500

/** `terms`: the person's known terms (folders, repositories, dependencies, Hex's list). */
export function createFilter(lex: Lexicon, terms: Iterable<string>): Listener {
  const ownWords = new Set<string>()
  const targets: Target[] = []
  const add = (term: string, said: string, own: boolean): void => {
    const key = sound(said)
    if (key.length >= (own ? 4 : 3)) targets.push({ term, key, codes: codes(key), letters: bits(key), own })
  }
  for (const t of TECHNICAL) for (const s of t.sounds) add(t.term, s, false)
  let n = 0
  for (const term of terms) {
    const parts = term.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    for (const p of parts) ownWords.add(bareWord(p))
    ownWords.add(bareWord(parts.join("")))
    if (n++ < MAX_OWN && parts.length > 0) add(term, parts.join(""), true)
  }
  const byLength = new Map<number, Target[]>()
  for (const t of targets) byLength.set(t.key.length, [...(byLength.get(t.key.length) ?? []), t])

  /** Terms of several words, as they are written: their words are known together. */
  const phrases = new Set<string>()
  for (const term of terms) {
    const parts = term.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(bareWord)
    if (parts.length > 1) phrases.add(parts.join(" "))
  }
  const cache = new Map<string, { target: Target; like: number } | undefined>()
  /** The term that sounds most like `said`, from `least` up. */
  const nearest = (said: string, least: number): { target: Target; like: number } | undefined => {
    const id = `${least} ${said}`
    if (cache.has(id)) return cache.get(id)
    const key = sound(said)
    let best: { target: Target; like: number } | undefined
    if (key.length >= 3) {
      const mine = bits(key)
      const own = codes(key)
      const reach = Math.ceil(key.length * 0.6)
      for (let l = Math.max(3, key.length - reach); l <= key.length + reach; l++)
        for (const target of byLength.get(l) ?? []) {
          const floor = Math.max(least, best?.like ?? 0)
          if (Math.max(ones(mine & ~target.letters), ones(target.letters & ~mine)) * 0.5 > (1 - floor) * Math.max(l, key.length)) continue
          const like = likeness(own, target.codes, floor)
          if (like >= least && like > (best?.like ?? 0)) best = { target, like }
        }
    }
    if (cache.size > 20_000) cache.clear()
    cache.set(id, best)
    return best
  }

  const isTerm = (w: string): boolean => ownWords.has(w) || TECH.has(w) || (w.endsWith("s") && (TECH.has(w.slice(0, -1)) || ownWords.has(w.slice(0, -1))))
  const isWord = (w: string): boolean => lex.spanish(w) || lex.english(w)
  const memo = <T>(of: (w: string) => T): ((w: string) => T) => {
    const seen = new Map<string, T>()
    return (w) => {
      if (!seen.has(w)) {
        if (seen.size > 20_000) seen.clear()
        seen.set(w, of(w))
      }
      return seen.get(w)!
    }
  }
  const exists = memo((w) => isWord(w) || isTerm(w) || EVERYDAY.has(w) || derived(w, lex))
  const rootedEs = memo((w) => TECH_ROOTS.some((t) => related(w, t, false)))
  const rootedEn = memo((w) => TECH_ROOTS.some((t) => related(w, t, true)))
  const rooted = (w: string, english: boolean): boolean => (english ? rootedEn(w) : rootedEs(w))

  return {
    judge(text) {
      const list = tokens(text)
      const spots: Spot[] = []
      const put = (reason: Reason, points: number, from: number, to = from, near?: string): void => {
        if (points > 0) spots.push({ reason, points, from, to, ...(near ? { near } : {}) })
      }
      const words = list.map((t) => t.bare)
      const letters = (i: number): boolean => /^\p{L}+$/u.test(words[i]!)
      // Terms said right: nothing in them is compared.
      const right = words.map((w, i) => isTerm(w) || list[i]!.code)
      for (let size = 2; size <= 4; size++) for (let i = 0; i + size <= words.length; i++) if (phrases.has(words.slice(i, i + size).join(" "))) right.fill(true, i, i + size)
      const known = words.map((w, i) => !letters(i) || right[i]! || exists(w))

      // The language of the message: words of only one of them vote.
      let es = 0
      let en = 0
      for (const w of words) {
        const a = lex.commonEs(w)
        const b = lex.commonEn(w)
        if (SPANISH_ONLY.has(w) || (a >= 5 && b < 5)) es++
        if (ENGLISH_ONLY.has(w) || (b >= 7 && a < 3)) en++
      }
      const english = en > es
      const common = (w: string): number => (english ? lex.commonEn(w) - 2 : lex.commonEs(w))
      const workshop = words.reduce((sum, w) => sum + (AT_HOME.has(w) ? 0.5 : WORKSHOP.has(w) || isTerm(w) ? 1 : 0), 0)

      // 1. Words that exist nowhere, and letters of another alphabet.
      for (let i = 0; i < list.length; i++) {
        if (known[i]) continue
        const w = words[i]!
        if (!/^[a-zñ]+$/.test(w)) {
          put("language mix", 1, i)
          continue
        }
        const near = nearest(w, 0.55)
        // Said with a capital inside a sentence: a name nobody told us about, unless it sounds like a term.
        if (list[i]!.name || (list[i]!.sentenceStart && /^\p{Lu}/u.test(list[i]!.text))) put("unknown word", near && near.like >= 0.75 ? 1 : W.capital, i, i, near && near.like >= 0.75 ? near.target.term : undefined)
        else if (/^\p{Lu}{2,5}$/u.test(list[i]!.text)) continue
        else put("unknown word", 1, i, i, near && near.like >= 0.7 ? near.target.term : undefined)
      }

      // 2. Real words that sound like a term but are not usual here.
      for (let i = 0; i < list.length; i++) {
        const w = words[i]!
        if (!known[i] || !letters(i) || right[i] || EVERYDAY.has(w) || w.length < 4 || withPronoun(list[i]!.text, lex) || (list[i]!.name && lex.commonEs(w) < 3)) continue
        const near = nearest(w, 0.55)
        if (!near || related(w, near.target, english)) continue
        const c = common(w)
        // Rare words weigh more, words said every day almost nothing.
        const rarity = Math.max(workshop >= 2 ? W.software : 0, c <= 4 ? W.rare : c <= 6 ? W.sometimes : c <= 8 ? W.often : W.always)
        const place = (list[i]!.sentenceStart ? W.first : 1) * (/[íó]$/.test(list[i]!.text) ? 0.5 : 1) * (workshop >= 1 ? 1 : W.home)
        const own = near.target.own ? 1.1 : 1
        put("sounds like a term", WORKSHOP.has(w) ? 0 : closeness(near.like) * rarity * place * own, i, i, near.target.term)
      }

      // 3. Two to four words that together are one word or one term.
      for (let size = 2; size <= 4; size++) {
        for (let i = 0; i + size <= list.length; i++) {
          const part = words.slice(i, i + size)
          if (list.slice(i + 1, i + size).some((t) => t.breakBefore) || part.some((_, k) => !letters(i + k))) continue
          if (part.some((_, k) => right[i + k])) continue
          const joined = part.join("")
          if (joined.length < 5) continue
          const odd = part.filter((w) => !isTerm(w) && (lex.commonEs(w) < 4 || !lex.spanish(w)) && (lex.commonEn(w) < 6 || !english)).length
          const letter = /^[aeoy]$/.test(part[0]!) || /^[aeoy]$/.test(part[size - 1]!)
          if (odd > 0 && !(letter && part.every((w) => w.length === 1 || isWord(w))) && (lex.commonEs(joined) >= 2 || lex.commonEn(joined) >= 4 || (lex.spanish(joined) && joined.length >= 8))) put("split word", 1, i, i + size - 1)
          else if (!part.some((w) => rooted(w, english))) {
            const near = nearest(joined, 0.72)
            if (near && near.target.key.length >= 5 && !part.some((w) => w === bareWord(near.target.term))) {
              const loose = SPANISH_ONLY.has(part[0]!) || ENGLISH_ONLY.has(part[0]!) || WEAK_END.has(part[size - 1]!)
              put("sounds like a term", closeness(near.like) * (near.target.own ? 1.1 : 1) * (odd > 0 ? 1.1 : part.every((w) => common(w) >= 7) ? (near.target.own ? 0.85 : W.plain) : 0.8) * (loose ? W.loose : 1), i, i + size - 1, near.target.term)
            }
          }
        }
      }

      // 4. Repetitions.
      for (let size = 1; size <= 10; size++) {
        for (let i = 0; i + 2 * size <= words.length; i++) {
          let times = 1
          while (i + (times + 1) * size <= words.length && words.slice(i, i + size).join(" ") === words.slice(i + times * size, i + (times + 1) * size).join(" ")) times++
          if (times === 1) continue
          const points = times >= 3 ? 1 : size >= 4 ? 1 : size >= 2 ? 0.6 : /^(?:no|si|muy|ya|eh|bueno|vale|that|had|very|yes|\d+)$/.test(words[i]!) ? 0 : 0.6
          put("repetition", points, i, i + times * size - 1)
          i += times * size - 1
        }
      }

      // 5. Sentences that do not hold: joints that never follow each other, two articles in a row, an end in the air.
      for (let i = 1; i < list.length; i++) {
        if (list[i]!.breakBefore) continue
        const pair = `${words[i - 1]} ${words[i]}`
        // "Por si", "el de" and the like do follow each other.
        if (!english && ((ARTICLE.has(words[i - 1]!) && NOT_AFTER_ARTICLE.has(words[i]!) && !/^(?:el|los) (?:en|con|por|para|sin|si|como|a|se|me|te)$/.test(pair)) || (JOINT.has(words[i - 1]!) && NOT_AFTER_JOINT.has(words[i]!) && !/^(?:de|para) en|^por (?:de|en)|^para con|^de (?:se|me|te|es|y|o)$/.test(pair)))) put("broken sentence", 0.8, i - 1, i)
        if (DETERMINERS.has(words[i - 1]!) && DETERMINERS.has(words[i]!) && words[i - 1] !== words[i]) put("broken sentence", 0.7, i - 1, i)
      }
      const last = list.length - 1
      if (last > 0 && WEAK_END.has(words[last]!) && !right[last] && !/[?!…]\s*$/.test(text)) put("cut off", 1, last)

      const stock = STOCK.exec(words.join(" "))
      if (stock) {
        const from = words.join(" ").slice(0, stock.index).split(" ").length - 1
        put("stock phrase", 1, from, Math.min(last, from + stock[0].split(" ").length - 1))
      }

      // 6. A lone word of the other language that is not a term.
      for (let i = 0; i < list.length; i++) {
        const w = words[i]!
        if (!letters(i) || isTerm(w) || EVERYDAY.has(w) || list[i]!.name) continue
        if (!english && !lex.spanish(w) && lex.english(w)) put("language mix", W.mix, i)
        else if (english && !lex.english(w) && lex.spanish(w)) put("language mix", 0.3, i)
      }

      // A last word that is only the beginning of a word: the recording was cut.
      if (last > 2 && letters(last) && !right[last] && !/[.?!…]\s*$/.test(text) && words[last]!.length >= 3 && !known[last]) put("cut off", 1, last)

      // The same words may raise several signals: each word counts once for each reason, with its strongest.
      const score = total(spots)
      // Only the ones that matter are named: a weak one far away would only widen what is read and sent.
      const best = Math.max(0, ...spots.map((s) => s.points))
      const strong = spots.filter((s) => s.points >= Math.max(0.35, best * 0.6)).sort((a, b) => b.points - a.points)
      return { score: Math.round(score * 100) / 100, doubtful: score >= DOUBT, reasons: [...new Set(strong.map((s) => s.reason))], spots: strong }
    },
  }
}

/** Points of a text: the strongest spot counts whole and the others a part, so a long message is not doubtful only for being long. */
function total(spots: readonly Spot[]): number {
  const best = [...spots].sort((a, b) => b.points - a.points)
  return best.reduce((sum, s, i) => sum + s.points * (i === 0 ? 1 : W.rest / i), 0)
}
