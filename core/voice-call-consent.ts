/**
 * The spoken yes in the call's mode session (2.4.42): no butler, no extra model. When the session being followed waits for a permission,
 * the call asks it aloud, with what would happen and the words that answer it; the person's next words are read by code only
 * (core/voice/consent.ts). A clear yes allows it once, a clear no denies it, anything else (a doubt, a condition, another language, a
 * mangled word) asks again, and after a few tries it sends the person to the screen. The voice model's reading never counts: only
 * words the person's own transcription carries. A permission a guard rule forces to ask is for the screen, never for the voice.
 */

import type { ButlerServer } from "./voice-call-butler.js"
import { permissionQuestion, verdictOf } from "./voice/consent.js"
import { readPermission, type Reading } from "./voice/permission-speech.js"

/** A yes counts for the last question and for this long after it. */
export const CONSENT_TTL_MS = 60_000
/** Times the question is repeated before the call says to answer on the screen. */
export const REASK_MAX = 2

export interface Consent {
  /** The spoken question for a permission of that session that nobody was asked about yet, or null. */
  asks(sessionID: string): Promise<string | null>
  /** The person's words. The spoken reply when a question was pending and these words answered it (or must be asked again); null: nothing was pending. */
  turn(words: string, heard: boolean): Promise<string | null>
  /** A permission of that session may be answered aloud. */
  canAnswer(sessionID: string): boolean
  /** What the last question said first and the short form to say again. */
  lastAsk(): { essential: string; again: string } | undefined
  /** The question was cut before anything useful was heard and the request is not on view: it counts as not read, and is asked again. */
  unread(): void
}

const spanish = (lang: string): boolean => /^es\b/i.test(lang)

const SAID = {
  allowed: ["Hecho, autorizado.", "Done, allowed."],
  denied: ["Vale, no lo hago.", "Okay, I will not."],
  screen: ["No te he entendido. Respóndelo en la pantalla.", "I did not get that. Please answer it on the screen."],
  already: ["Eso ya estaba respondido en la pantalla.", "That was already answered on the screen."],
} as const

export function createConsent(server: Pick<ButlerServer, "permissions" | "allow"> & Partial<Pick<ButlerServer, "info">>, lang: string, options: { now?: () => number; redact?: (text: string) => string | undefined; reading?: () => Reading } = {}): Consent {
  const now = options.now ?? Date.now
  const told = new Set<string>()
  let pending: { id: string; sessionID: string; line: string; tries: number; screenOnly: boolean; at: number; what: string } | undefined
  const at = spanish(lang) ? 0 : 1
  let last: { essential: string; again: string } | undefined
  return {
    lastAsk: () => last,
    unread() {
      if (pending) told.delete(pending.id)
      pending = undefined
    },
    async asks(sessionID) {
      const fresh = (await server.permissions(sessionID)).filter((p) => !told.has(p.id))
      const next = fresh.find((p) => !p.screenOnly)
      for (const p of fresh) told.add(p.id)
      if (!next) return null
      const title = (await server.info?.(next.sessionID).catch(() => null))?.title ?? ""
      const read = readPermission(lang, { line: next.line, sessionTitle: title, reading: options.reading?.() ?? "brief", redact: options.redact ?? (() => undefined) })
      last = { essential: read.essential, again: read.again }
      pending = { id: next.id, sessionID: next.sessionID, line: next.line, tries: 0, screenOnly: false, at: now(), what: read.again }
      return read.spoken
    },
    async turn(words, heard) {
      const p = pending
      if (!p) return null
      if (!heard || words.trim() === "") return permissionQuestion(lang)
      // A yes counts for the last question only, and only for a minute: after that it is asked again.
      if (now() - p.at > CONSENT_TTL_MS) {
        p.at = now()
        p.tries = 0
        return p.what
      }
      const verdict = verdictOf(words)
      if (verdict === "yes" || verdict === "no") {
        pending = undefined
        const done = await server.allow(p.sessionID, p.id, verdict === "yes")
        // Answered on the screen first: nothing to do, and no error for the person.
        return done ? SAID[verdict === "yes" ? "allowed" : "denied"][at] : SAID.already[at]
      }
      if (++p.tries > REASK_MAX) {
        pending = undefined
        return SAID.screen[at]
      }
      return p.what
    },
    canAnswer: (sessionID) => pending?.sessionID === sessionID,
  }
}
