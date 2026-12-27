/**
 * `core/voice/permission-speech.ts` — what the voice reads out before it asks for a yes to a permission (2.4.42). It says what will really
 * run: the command or the file, which session, shortened when it is long but never leaving out the dangerous part, and with no secret
 * (the redaction engine; none available means the details are not read at all). Pure.
 */

import { permissionQuestion } from "./consent.js"
import { risksOf } from "./risk.js"

const spanish = (lang: string): boolean => /^es\b/i.test(lang)
/** Longest the thing read out may be. */
export const SPOKEN_MAX = 200
/** Parts of a long command, split where one step ends and the next begins. */
const STEPS = /\s*(?:&&|\|\||;|\||\n)\s*/

const clip = (text: string, max: number): string => (text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, "")}…`)

/**
 * The text cut to about `max` characters. A long command keeps its first step and every step that looks risky (core/voice/risk.ts), each
 * in full up to 80 characters; one long step with the danger in the middle keeps the stretch around it. Never just the harmless start.
 */
export function shorten(text: string, max = SPOKEN_MAX, es = false): string {
  const flat = text.replace(/\s+/g, " ").trim()
  if (flat.length <= max) return flat
  const parts = flat.split(STEPS).filter(Boolean)
  const risky = parts.slice(1).filter((p) => risksOf(p).length > 0)
  if (parts.length > 1) {
    const first = parts[0]!
    const kept = [clip(first, risksOf(first).length > 0 ? 80 : 50), ...risky.map((p) => clip(p, 80))]
    const left = parts.length - kept.length
    const more = left <= 0 ? "" : es ? `, y ${left} ${left === 1 ? "paso más" : "pasos más"}` : `, and ${left} more step${left === 1 ? "" : "s"}`
    return `${kept.join(es ? ", luego " : ", then ")}${more}`.slice(0, max + 120)
  }
  for (let at = 0; at < flat.length; at += 20) {
    const window = flat.slice(at, at + 80)
    if (risksOf(window).length > 0) return `${at > 0 ? "…" : ""}${window.trim()}${at + 80 < flat.length ? "…" : ""}`
  }
  return clip(flat, max)
}

/** `action: resources (message)` of a permission line → its action and what it touches. */
export function partsOf(line: string): { action: string; what: string } {
  const at = line.indexOf(": ")
  return at < 0 ? { action: "", what: line } : { action: line.slice(0, at).trim(), what: line.slice(at + 2).trim() }
}

/** Does the permission need a yes that the code itself understands? What risk.ts marks, and what a guard rule forced to ask. */
export const isDelicate = (line: string, forced = false): boolean => forced || risksOf(line).length > 0

export type Reading = "full" | "brief" | "notice"

const RISK_ES: Readonly<Record<string, string>> = {
  deletes: "borra", overwrites: "sobrescribe", "publishes or deploys": "publica o despliega", pushes: "sube cambios", "spends money": "gasta dinero",
  "touches credentials": "toca credenciales", "messages other people": "escribe a otras personas", "changes system settings": "cambia la configuración del sistema",
}
const RISK_EN: Readonly<Record<string, string>> = {
  deletes: "deletes", overwrites: "overwrites", "publishes or deploys": "publishes or deploys", pushes: "pushes changes", "spends money": "spends money",
  "touches credentials": "touches credentials", "messages other people": "messages other people", "changes system settings": "changes system settings",
}

const SHELL = /^(shell|bash|execute|run|command|sh)$/i

/** The first words of a command, as far as they name the program and what it does (never a path, a value or a quoted argument). */
const programOf = (command: string, max = 4): string => {
  const words = command.trim().split(/\s+/).filter((w) => !/^[A-Za-z_]+=/.test(w))
  // Two words name a program and its verb ("git push", "apt install"), three after sudo and the like; flags ride along, values never.
  const limit = /^(sudo|doas|env|time|nohup|xargs)$/.test(words[0] ?? "") ? Math.min(3, max) : Math.min(2, max)
  const out: string[] = []
  let named = 0
  for (const w of words) {
    const flag = w.startsWith("-")
    if (out.length > 0 && /[\/=$"'`~]|\./.test(w) && !flag) break
    if (!flag && named >= limit) break
    if (flag && out.length === 0) break
    out.push(w)
    if (!flag) named++
  }
  return out.join(" ")
}

const baseName = (path: string): string => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path

/**
 * The essentials of a permission in a few words: what it does, to what, and in which session ("sudo apt install, in invoices"). Never the
 * whole command spelled out: it says what the command does and the exact text is on the screen. What is dangerous is always in it: the
 * kinds of risk of `core/voice/risk.ts` and the first words of every risky step.
 */
export function essentialOf(lang: string, line: string, sessionTitle = ""): string {
  const es = spanish(lang)
  const { action, what } = partsOf(line)
  const where = sessionTitle ? (es ? `, en la sesión «${sessionTitle.replace(/\s+/g, " ").slice(0, 40)}»` : `, in the session "${sessionTitle.replace(/\s+/g, " ").slice(0, 40)}"`) : ""
  const names = risksOf(what).map((r) => (es ? RISK_ES : RISK_EN)[r] ?? r)
  const risk = names.length > 0 ? ` (${names.join(", ")})` : ""
  if (SHELL.test(action) || (action === "" && /\s/.test(what))) {
    const steps = what.replace(/\s+/g, " ").trim().split(STEPS).filter(Boolean)
    const parts = [programOf(steps[0] ?? "")]
    for (const step of steps.slice(1)) if (risksOf(step).length > 0) parts.push(programOf(step, 2))
    const run = parts.filter(Boolean).join(es ? ", luego " : ", then ")
    return es ? `Permiso para ejecutar «${run || "un comando"}»${risk}${where}.` : `Permission to run "${run || "a command"}"${risk}${where}.`
  }
  const target = baseName(what.split(/;\s*/)[0] ?? "")
  const verbs: Readonly<Record<string, [string, string]>> = { read: ["leer", "read"], edit: ["editar", "edit"], write: ["escribir", "write"], glob: ["buscar archivos en", "search files in"], grep: ["buscar texto en", "search text in"], list: ["listar", "list"], webfetch: ["abrir la página", "open the page"], websearch: ["buscar en la web", "search the web for"] }
  const verb = verbs[action.toLowerCase()]?.[es ? 0 : 1] ?? action
  const thing = /^(webfetch|websearch)$/i.test(action) ? "" : target
  return es ? `Permiso para ${verb || "hacer algo"}${thing ? ` «${thing.slice(0, 60)}»` : ""}${risk}${where}.` : `Permission to ${verb || "do something"}${thing ? ` "${thing.slice(0, 60)}"` : ""}${risk}${where}.`
}

export interface Reads {
  /** What is said first, in a few words. */
  readonly essential: string
  /** The whole sentence that asks: the essentials, then the detail of the reading chosen, then the question. */
  readonly spoken: string
  /** What is said again when the reading was cut by something that was no answer: the essentials and the short question. */
  readonly again: string
}

/**
 * The sentence that asks for the permission, in the call's language. `reading`: `brief` (default) says the essentials and that the exact
 * text is on the screen; `full` adds the command or file, shortened but with the dangerous part; `notice` only says there is a permission on the
 * screen. `redact` is the redaction engine: without it (undefined result) nothing of the request is read.
 */
export function readPermission(lang: string, input: { line: string; sessionTitle?: string; reading?: Reading; redact?: (text: string) => string | undefined }): Reads {
  const es = spanish(lang)
  const reading = input.reading ?? "brief"
  const title = input.sessionTitle ?? ""
  const clean = input.redact ? input.redact(input.line) : input.line
  const hidden = clean === undefined
  const essential =
    reading === "notice" || hidden
      ? es ? `Hay un permiso en la pantalla${title ? `, en la sesión «${title.replace(/\s+/g, " ").slice(0, 40)}»` : ""}.` : `There is a permission on the screen${title ? `, in the session "${title.replace(/\s+/g, " ").slice(0, 40)}"` : ""}.`
      : essentialOf(lang, clean, title)
  const screen = es ? "El texto exacto está en la pantalla." : "The exact text is on the screen."
  const detail = reading === "full" && !hidden ? shorten(partsOf(clean).what, SPOKEN_MAX, es) : ""
  const body = [essential, detail === "" ? (reading === "notice" ? "" : screen) : `${detail}.`].filter(Boolean).join(" ")
  return { essential, spoken: permissionQuestion(lang, body), again: permissionQuestion(lang, essential) }
}

/** The whole sentence that asks (see readPermission). */
export const spokenPermission = (lang: string, input: { line: string; sessionTitle?: string; reading?: Reading; redact?: (text: string) => string | undefined }): string => readPermission(lang, input).spoken
