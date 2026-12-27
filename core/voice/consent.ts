/**
 * `core/voice/consent.ts` — is what the person said a yes, a no, or neither (2.4.42)? Pure, by code, from the person's own transcribed words
 * only (never the voice model's reading). Patterns for Spanish and English and a few more (Portuguese, French, German, Italian, Russian).
 *
 * Verdicts:
 *   yes      a clear yes, with nothing against it. A long affirmative sentence counts ("sí claro hazlo", "te doy permiso para eso").
 *   no       a clear no ("no", "claro que no", "mejor no", "para" as an order, "nein", "non", "нет").
 *   unsure   a doubt ("creo que sí", "supongo", "maybe"), a condition ("sí, pero…", "only if"), a question, or yes and no together.
 *            Never granted: the call asks again.
 *   unknown  no pattern of any language fits (another language, a mangled word): code cannot tell. In the butler mode the butler may judge
 *            this, only for ordinary permissions asked just before (core/voice-call-butler.ts); for risky orders it asks again.
 *
 * What is not decided here: whether an order is risky (core/voice/risk.ts) and whether the question was asked just before.
 */

export type Verdict = "yes" | "no" | "unsure" | "unknown"

/** Edit distance, for words a recogniser mangled. */
export function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0]!
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const above = row[j]!
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1))
      diagonal = above
    }
  }
  return row[b.length]!
}

/** A word marks that the accent of "sí"/"sì" was heard: without it "si" is "if". */
const SI = "siyes"

const MAX_TOKENS = 14

function normalize(text: string): string {
  let t = text.normalize("NFC").toLowerCase()
  // "sí, dale" and "si, dale": a yes at the very start, with its comma or alone. Else an unaccented "si" is "if".
  t = t.replace(/(^|[^\p{L}])s[ií]{2,}(?![\p{L}])/gu, ` ${SI} `)
  t = t.replace(/^\W*s[ií]\W*(?:,|$)/u, ` ${SI} `).replace(/(^|[^\p{L}])s[ìí](?![\p{L}])/gu, ` ${SI} `)
  if (/\p{Script=Cyrillic}/u.test(t)) t = t.replace(/ё/g, "е")
  else t = t.normalize("NFD").replace(/\p{M}/gu, "")
  return ` ${t.replace(/['’`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `
}

const has = (flat: string, phrases: readonly string[]): boolean => phrases.some((p) => flat.includes(` ${p} `))

/** Said as one thing: yes in disguise. */
const IDIOMS_YES = ["no hay problema", "no pasa nada", "sin problema", "por mi no hay problema", "no problem", "no worries", "no problemo", "sem problema", "pas de probleme", "kein problem", "nessun problema", "нет проблем"]
/** Said as one thing: a plain no. */
const IDIOMS_NO = ["claro que no", "por supuesto que no", "desde luego que no", "ni hablar", "of course not", "certainly not", "absolutely not", "bien sur que non", "natuerlich nicht", "natürlich nicht", "certo que nao", "certo che no", "конечно нет", "не делай", "не надо", "не нужно", "no lo hagas", "ne fais pas", "ne le fais pas", "ne le faites pas", "nao faca"]

const DOUBT = [
  // es
  "creo", "supongo", "quizas", "quiza", "tal vez", "a lo mejor", "no se", "no estoy seguro", "no estoy segura", "puede ser", "igual si", "no lo tengo claro", "depende",
  // en
  "i think", "i guess", "i suppose", "maybe", "perhaps", "probably", "not sure", "i dont know", "dont know", "might", "depends",
  // pt fr de it ru
  "acho", "talvez", "nao sei", "je crois", "je pense", "peut etre", "je suppose", "je ne sais pas", "ich glaube", "vielleicht", "ich weiss nicht", "ich denke", "credo", "forse", "non so", "penso che",
  "наверное", "может быть", "возможно", "думаю", "не знаю",
]
const CONDITION = [
  // es
  "pero", "aunque", "siempre que", "siempre y cuando", "solo si", "salvo", "excepto", "a menos que", "con la condicion", "antes quiero", "primero",
  // en
  "but", "unless", "only if", "except", "as long as", "provided", "if", "first",
  // pt fr de it ru
  "mas", "exceto", "mais", "sauf", "seulement si", "aber", "wenn", "ausser", "nur wenn", "tranne", "solo se", "но", "если", "кроме", "только если", "сначала",
]

// Spanish "si" (if) is deliberately a condition word only when it is NOT the heard "sí".
const CONDITION_SI = [" si "]

const YES = [
  // es
  SI, "vale", "dale", "ok", "okey", "okay", "claro", "adelante", "hazlo", "hazla", "hazlas", "hazlos", "acepto", "acepta", "aceptalo", "permite", "permitelo", "permitido", "autorizo", "autorizado", "autorizalo",
  "apruebo", "aprobado", "apruebalo", "de acuerdo", "correcto", "exacto", "perfecto", "venga", "procede", "proceda", "proceder", "confirma", "confirmalo", "confirmala", "confirmo", "lo confirmo", "la confirmo",
  "confirmado", "afirmativo", "por supuesto", "desde luego", "tienes permiso", "te doy permiso", "doy permiso", "permiso concedido", "te lo permito", "puedes hacerlo", "puedes", "mandalo", "envialo", "ejecutalo", "lanzalo",
  // en
  "yes", "yeah", "yep", "yup", "sure", "go ahead", "go for it", "do it", "please do", "allow", "allowed", "approve", "approved", "confirm", "confirmed", "proceed", "affirmative", "alright", "fine", "of course", "absolutely", "definitely", "sounds good",
  "permission granted", "you have permission", "you have my permission", "you can", "i allow", "i approve", "i authorize", "authorized",
  // pt
  "sim", "pode", "pode fazer", "faca", "faz isso", "aprovado", "com certeza", "vai em frente", "tudo bem", "tem permissao", "dou permissao",
  // fr
  "oui", "ouais", "daccord", "vas y", "allez y", "bien sur", "je confirme", "jautorise", "autorise", "fais le", "permission accordee",
  // de
  "ja", "jawohl", "doch", "mach das", "mach es", "mach schon", "einverstanden", "genehmigt", "ich erlaube", "ich bestatige", "natuerlich", "gerne",
  // it
  "certo", "va bene", "fallo", "procedi", "vai", "confermo", "autorizzo", "dai", "avanti", "daccordo",
  // ru
  "да", "давай", "ладно", "хорошо", "окей", "конечно", "делай", "разрешаю", "подтверждаю", "согласен", "вперед",
]

const NO = [
  // es
  "no", "nunca", "jamas", "ni", "cancela", "cancelalo", "deniega", "deniegalo", "rechaza", "rechazalo", "espera", "detente", "mejor no", "prohibido", "denegado",
  // en
  "not", "never", "dont", "do not", "wait", "stop", "cancel", "deny", "denied", "reject", "nope", "nah", "hold on", "hold it",
  // pt fr de it ru
  "nao", "nem", "pare", "non", "jamais", "arrete", "attends", "annule", "surtout pas", "nein", "nicht", "nie", "kein", "warte", "stopp", "abbrechen", "auf keinen fall", "mai", "aspetta", "ferma", "annulla",
  "нет", "не", "никогда", "стой", "подожди", "отмена",
]

/** A single short word that sounds like a yes ("sei", "se", "sii", "ci", "bale", "yess"): the recogniser's version of one. */
const soundsLikeYes = (flat: string): boolean => {
  const tokens = flat.trim().split(" ")
  if (tokens.length !== 1) return false
  const t = tokens[0]!
  return /^(s[eiy]+|ci+|zi+)$/.test(t) || (t.length >= 3 && t.length <= 5 && ["yes", "vale", "dale"].some((y) => editDistance(t, y) <= 1))
}

/**
 * What the person's words are. `afterQuestion`: a yes/no question was asked a moment ago, so a single word that merely sounds like a yes
 * ("sei") counts. Never for orders that destroy, publish, spend or send: the caller passes false for those.
 */
export function verdictOf(words: string, afterQuestion = false): Verdict {
  if (words.includes("?") || words.includes("¿")) return "unsure"
  let flat = normalize(words)
  if (flat.trim() === "") return "unknown"
  if (flat.trim().split(" ").length > MAX_TOKENS) return "unsure"
  for (const idiom of IDIOMS_NO) flat = flat.split(` ${idiom.normalize("NFD").replace(/\p{M}/gu, "")} `).join(" no ")
  if (has(flat, DOUBT)) return "unsure"
  for (const idiom of IDIOMS_YES) flat = flat.split(` ${idiom} `).join(` ${SI} `)
  // A negation right before a yes ("don't do it", "no lo hagas", "не делай") or right after it ("mach das nicht") is a no.
  const NEGATORS = "no|not|dont|do not|never|nunca|nein|non|nao|nem|ne|не|ни"
  const AFTER = "nicht|pas|не"
  for (const phrase of YES) {
    if (phrase === SI) continue
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    flat = flat.replace(new RegExp(` (?:${NEGATORS}) ${escaped} `, "gu"), " no ").replace(new RegExp(` ${escaped} (?:${AFTER}) `, "gu"), " no ")
  }
  const condition = has(flat, CONDITION) || CONDITION_SI.some((s) => flat.includes(s))
  // "para" (stop) is an order only alone or first: "te doy permiso para eso" is not one.
  const first = flat.trim().split(" ")[0]
  const stop = first === "para" || flat.trim() === "para"
  const no = stop || has(flat, NO)
  const yes = has(flat, YES)
  if (no && (yes || condition)) return "unsure"
  if (no) return "no"
  if (condition) return "unsure"
  if (yes) return "yes"
  if (afterQuestion && soundsLikeYes(flat)) return "yes"
  return "unknown"
}

export const isYes = (words: string, afterQuestion = false): boolean => verdictOf(words, afterQuestion) === "yes"
export const isNo = (words: string): boolean => verdictOf(words) === "no"

// ---------------------------------------------------------------------------
// The question
// ---------------------------------------------------------------------------

const ASKS: Readonly<Record<string, { whole: (what: string) => string; fallback: string }>> = {
  es: { whole: (w) => `${w} ¿Lo autorizo? Di «sí, procede» o «no lo hagas».`, fallback: "¿Lo autorizo? Di «sí, procede» o «no lo hagas»." },
  en: { whole: (w) => `${w} Shall I authorize it? Say "yes, go ahead" or "no, don't".`, fallback: 'Shall I authorize it? Say "yes, go ahead" or "no, don\'t".' },
  pt: { whole: (w) => `${w} Autorizo? Diga "sim, pode fazer" ou "não faça".`, fallback: 'Autorizo? Diga "sim, pode fazer" ou "não faça".' },
  fr: { whole: (w) => `${w} Je l'autorise ? Dites « oui, vas-y » ou « non, ne le fais pas ».`, fallback: "Je l'autorise ? Dites « oui, vas-y » ou « non, ne le fais pas »." },
  de: { whole: (w) => `${w} Soll ich es erlauben? Sagen Sie „ja, mach das“ oder „nein, nicht“.`, fallback: "Soll ich es erlauben? Sagen Sie „ja, mach das“ oder „nein, nicht“." },
  it: { whole: (w) => `${w} Lo autorizzo? Di' «sì, procedi» o «no, non farlo».`, fallback: "Lo autorizzo? Di' «sì, procedi» o «no, non farlo»." },
  ru: { whole: (w) => `${w} Разрешить? Скажите «да, давай» или «нет, не делай».`, fallback: "Разрешить? Скажите «да, давай» или «нет, не делай»." },
}

/** The language of the call's window (`es-ES` → `es`); English when unknown. */
export const callLanguage = (lang: string): string => {
  const code = /^[a-z]{2,3}/i.exec(lang)?.[0]?.toLowerCase() ?? "en"
  return code in ASKS ? code : "en"
}

/**
 * The question that asks for a permission: what would happen, and the words that answer it, in the call's language. A longer answer is
 * invited so that the transcription has more to work with than a lone "sí".
 */
export const permissionQuestion = (lang: string, what = ""): string => {
  const ask = ASKS[callLanguage(lang)]!
  return what.trim() === "" ? ask.fallback : ask.whole(what.trim())
}
