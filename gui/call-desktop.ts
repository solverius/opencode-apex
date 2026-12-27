/**
 * A voice call made by the Desktop app (2.4.42; docs/WORKBENCH.md#voice-call): the part that is not drawing. It starts the helper on the person's
 * computer (`Process.Spawn`; it holds the microphone, the speakers and the socket to the voice server, and dies with the window), asks a server for
 * what the helper needs, and relays: what the helper hears goes to the server whose butler (or session decider) decides, what that answers goes back.
 *
 *   window ──stdin──▶ helper   start (with the credential: stdin only), result, say, bye, mute, stop…
 *   window ◀─stdout── helper   started, state (snapshot, requests of the voice), request (its own decider's session calls), ended
 *   window ◀─RPC────▶ server   call.remote.start, then call.remote.sync every 300 ms: state up, commands and relays down
 *
 * No `@opencode/ui` and no host types here: the host is the small `DesktopHost` below, so a test runs all of it with a fake helper or the real
 * one. The window half has no `TextDecoder` and no `Intl`; text in, text out.
 */

import { HELPER_PROGRAMS, lineSplitter, parseEvent, type HelperEvent, type HelperSnapshot } from "./call-helper-link"
import { helperAllowed, relayAllowed } from "./call-relay-policy"
import type { Destination } from "./call-target-model"

type Obj = Record<string, unknown>
const isObj = (value: unknown): value is Obj => value !== null && typeof value === "object" && !Array.isArray(value)

export interface ProcExit {
  code?: number
  error?: string
  timedOut: boolean
  killed: boolean
}

/** The part of `ProcessHandle` this uses. */
export interface ProcLike {
  Write(text: string, close?: boolean): boolean
  Kill(): void
  Running(): boolean
  readonly Output: { Connect(callback: (stream: string, text: string) => void): unknown }
  readonly Exited: { Connect(callback: (exit: ProcExit) => void): unknown }
}

export interface SpawnSpec {
  program: string
  args: string[]
  stdin: string
  keepStdin: boolean
  encoding: "utf8"
}

export interface Reply {
  ok: boolean
  status?: number
  json?: unknown
}

/** What the call needs from the app: all of it is `ctx.GetService(...)` in gui/call.ts. */
export interface DesktopHost {
  spawn(spec: SpawnSpec): ProcLike
  /** An RPC of apex on that server. Undefined: nothing answered (no apex, or the server is gone). */
  rpc(server: string, method: string, input: unknown, timeoutSeconds?: number): Promise<Reply | undefined>
  /** A request to a server of the app. */
  request(server: string, method: "GET" | "POST", path: string, body: unknown, directory: string): Promise<Reply | undefined>
  /** Writes the helper to the plugin's data folder and says where. Null: it could not. */
  helperFile(): Promise<string | null>
  /** A secret of the OS keyring (`Secrets`), or null. */
  secret(key: string): Promise<string | null>
  /** The servers the app lists now (ready or not). */
  servers(): Array<{ key: string; name: string; ready: boolean }>
  sameMachine(server: string): boolean
  now(): number
  sleep(ms: number): Promise<void>
  /** The interface language (greeting and errors of the helper are in it). */
  locale(): string
  log?(line: string): void
}

export interface StartInput {
  readonly dest: Destination
  readonly lang: string
  readonly greeting?: string
  readonly crossServer: boolean
}

export type StartResult = { ok: true } | { ok: false; code: string; error: string }

export interface DesktopHooks {
  /** The picture changed (snapshot, ended). */
  changed(): void
  /** The butler asked to pass the call to the butler of another server (`handoff`): called after this call has ended. */
  handoff(server: string): void
}

export const SYNC_MS = 300
/** The helper has this long to say it connected. */
const STARTED_MS = 20_000
/** Syncs lost for this long end the call: the server is gone. */
const LOST_MS = 15_000
const HELPER_TRY_MS = 1500

export interface DesktopCall {
  start(input: StartInput): Promise<StartResult>
  stop(): void
  mute(muted: boolean): void
  active(): boolean
  /** The latest snapshot, or null. */
  snapshot(): HelperSnapshot | null
  /** Where the call is made (server key of the host) and what it is, once started. */
  destination(): Destination | null
}

export function createDesktopCall(host: DesktopHost, hooks: DesktopHooks): DesktopCall {
  let proc: ProcLike | undefined
  let dest: Destination | null = null
  let snap: HelperSnapshot | null = null
  let running = false
  let hostKey = ""
  let ended = false
  let handoff: string | undefined
  let crossServer = false
  let sessionID = ""
  let directory = ""
  let decider: "server" | "helper" = "server"
  /** Reported by the helper, not yet sent to the server. */
  let pending: { snapshot: HelperSnapshot | null; delegations: Obj[]; askCuts: Obj[] } | undefined
  let answers: Array<{ id: string; status: number; json?: unknown }> = []
  let wake: (() => void) | undefined
  /** Whether the helper connected: the first of started, failed or ended. */
  let outcomeEvent: HelperEvent | undefined
  /** The helper was just started: a `failed` of code `runtime` is for `launch` to read (it tries the next runtime), not an end. */
  let launching = false

  const log = (line: string): void => host.log?.(line)
  const send = (command: Obj): boolean => (proc?.Running() ? proc.Write(`${JSON.stringify(command)}\n`) : false)

  function finish(error?: { code: string; error: string }): void {
    if (ended) return
    ended = true
    running = false
    if (error) snap = { ...(snap ?? { muted: false, elapsedMs: 0, heard: "", said: "", model: "" }), phase: "ended", error: error.error, errorCode: error.code }
    else if (snap && snap.phase !== "ended") snap = { ...snap, phase: "ended" }
    else if (!snap) snap = { phase: "ended", muted: false, elapsedMs: 0, heard: "", said: "", model: "" }
    try {
      proc?.Kill()
    } catch {
      // already gone
    }
    if (decider === "server" && hostKey !== "") void host.rpc(hostKey, "call.stop", {}, 5)
    wake?.()
    hooks.changed()
    const server = handoff
    handoff = undefined
    if (server !== undefined) hooks.handoff(server)
  }

  /** The helper's events. */
  function onEvent(event: HelperEvent): void {
    if (outcomeEvent === undefined && (event.ev === "started" || event.ev === "failed" || event.ev === "ended")) outcomeEvent = event
    switch (event.ev) {
      case "state": {
        if (event.snapshot) snap = event.snapshot
        const before = pending
        pending = { snapshot: event.snapshot, delegations: [...(before?.delegations ?? []), ...event.delegations], askCuts: [...(before?.askCuts ?? []), ...(event.askCuts ?? [])] }
        hooks.changed()
        wake?.()
        if (event.snapshot?.phase === "ended") finish(event.snapshot.error ? { code: event.snapshot.errorCode ?? "failed", error: event.snapshot.error } : undefined)
        break
      }
      case "request":
        void answerRequest(event)
        break
      case "failed":
        if (launching && event.code === "runtime") break
        finish({ code: event.code, error: event.error })
        break
      case "ended":
        finish()
        break
      case "started":
        break
    }
  }

  /** The helper's own decider asks for a request on its session's server (mode session, no apex there). */
  async function answerRequest(event: Extract<HelperEvent, { ev: "request" }>): Promise<void> {
    const origin = dest?.origin
    if (!origin || !helperAllowed(event.method, event.path, sessionID)) {
      send({ op: "response", id: event.id, status: 403 })
      return
    }
    const reply = await host.request(origin.server, event.method, event.path, event.body, directory).catch(() => undefined)
    send({ op: "response", id: event.id, status: reply?.status ?? 0, ...(reply?.json !== undefined ? { json: reply.json } : {}) })
  }

  /** A request the server's butler wants made on another server. Only what core allows, and only to a server of this app that answers. */
  async function relay(request: Obj): Promise<void> {
    const id = typeof request.id === "string" ? request.id : ""
    if (id === "") return
    const server = typeof request.server === "string" ? request.server : ""
    const method = typeof request.method === "string" ? request.method : ""
    const path = typeof request.path === "string" ? request.path : ""
    const known = host.servers().find((s) => s.key === server && s.ready)
    if (!crossServer || !known || server === hostKey || (method !== "GET" && method !== "POST") || !relayAllowed(method, path)) {
      answers.push({ id, status: 403 })
      return
    }
    const reply = await host.request(server, method, path, request.body, typeof request.directory === "string" ? request.directory : "").catch(() => undefined)
    answers.push({ id, status: reply?.status ?? 0, ...(reply?.json !== undefined ? { json: reply.json } : {}) })
    wake?.()
  }

  async function syncLoop(): Promise<void> {
    let lostSince = 0
    while (running) {
      const state = pending
      pending = undefined
      const mine = answers
      answers = []
      const reply = await host.rpc(hostKey, "call.remote.sync", {
        ...(state ? { state: { snapshot: state.snapshot, delegations: state.delegations, ...(state.askCuts.length > 0 ? { askCuts: state.askCuts } : {}) } } : {}),
        ...(mine.length > 0 ? { answers: mine } : {}),
        servers: host.servers().filter((s) => s.ready).map((s) => ({ key: s.key, name: s.name })),
      }, 8)
      if (!running) break
      const out = reply?.ok && isObj(reply.json) ? (isObj(reply.json.output) ? reply.json.output : isObj(reply.json.data) && isObj(reply.json.data.output) ? reply.json.data.output : reply.json) : undefined
      if (!out) {
        // What was not sent stays for the next try.
        const newer = pending as typeof state
        if (state) pending = { snapshot: newer?.snapshot ?? state.snapshot, delegations: [...state.delegations, ...(newer?.delegations ?? [])], askCuts: [...state.askCuts, ...(newer?.askCuts ?? [])] }
        answers = [...mine, ...answers]
        lostSince ||= host.now()
        if (host.now() - lostSince > LOST_MS) {
          send({ op: "stop" })
          finish({ code: "lost-server", error: "The server stopped answering." })
          break
        }
      } else {
        lostSince = 0
        if (Array.isArray(out.commands)) for (const command of out.commands) if (isObj(command)) send(command)
        if (Array.isArray(out.relays)) for (const request of out.relays) if (isObj(request)) void relay(request)
        if (isObj(out.handoff) && typeof out.handoff.server === "string") handoff = out.handoff.server
        // The server ended the call (window gone, or hang-up by the butler): the helper was sent `stop`.
        if (out.active === false && snap?.phase === "ended") break
      }
      await Promise.race([host.sleep(SYNC_MS), new Promise<void>((done) => (wake = done))])
      wake = undefined
    }
  }

  async function launch(line: string): Promise<{ ok: true } | { ok: false; code: string; error: string }> {
    const file = await host.helperFile()
    if (!file) return { ok: false, code: "helper", error: "The call helper could not be written." }
    for (const { program, flags } of HELPER_PROGRAMS) {
      const split = lineSplitter()
      let exit: ProcExit | undefined
      let heard = false
      outcomeEvent = undefined
      launching = true
      const child = host.spawn({ program, args: [...flags, file], stdin: line, keepStdin: true, encoding: "utf8" })
      proc = child
      child.Output.Connect((stream, text) => {
        if (stream !== "stdout") return
        for (const raw of split.push(text)) {
          const event = parseEvent(raw)
          if (!event) continue
          heard = true
          if (proc === child) onEvent(event)
        }
      })
      child.Exited.Connect((e) => {
        exit = e
        if (proc === child && running && !ended && !launching) finish(heard ? undefined : { code: "helper", error: "The call helper stopped." })
      })
      // A program that does not exist exits at once with an error: the next runtime is tried.
      const began = host.now()
      while (!exit && outcomeEvent === undefined && host.now() - began < HELPER_TRY_MS) await host.sleep(50)
      launching = false
      // It ended before saying anything (it does not exist, or it crashed at once): the next one.
      if (exit && outcomeEvent === undefined) {
        proc = undefined
        continue
      }
      // A runtime that cannot hold the socket: the next one.
      const first = outcomeEvent as HelperEvent | undefined
      if (first?.ev === "failed" && first.code === "runtime") {
        try {
          child.Kill()
        } catch {
          // gone
        }
        proc = undefined
        outcomeEvent = undefined
        continue
      }
      return { ok: true }
    }
    launching = false
    return { ok: false, code: "helper", error: "Neither node nor bun could start the call helper on this computer." }
  }

  return {
    async start(input) {
      if (running) return { ok: false, code: "in-call", error: "A call is already running." }
      dest = input.dest
      ended = false
      snap = null
      handoff = undefined
      pending = undefined
      outcomeEvent = undefined
      answers = []
      crossServer = input.crossServer
      hostKey = input.dest.host
      decider = input.dest.decider
      sessionID = input.dest.origin?.sessionId ?? ""
      directory = input.dest.origin?.directory ?? ""
      running = true
      hooks.changed()
      const origin = input.dest.origin
      // Decider `server`: the server of the butler or session runs the call. Decider `helper`: the settings come from this host, no pump.
      const started = await host.rpc(hostKey, "call.remote.start", {
        lang: input.lang,
        mode: input.dest.mode,
        sameMachine: host.sameMachine(hostKey),
        pump: decider === "server",
        ...(decider === "server" && origin ? { sessionID: origin.sessionId, directory: origin.directory, ...(origin.server !== hostKey ? { originServer: origin.server } : {}) } : {}),
        servers: host.servers().filter((s) => s.ready).map((s) => ({ key: s.key, name: s.name })),
      }, 30)
      const out = started?.ok && isObj(started.json) ? (isObj(started.json.output) ? started.json.output : isObj(started.json.data) && isObj(started.json.data.output) ? started.json.data.output : started.json) : undefined
      if (!out) {
        running = false
        return { ok: false, code: "daemon", error: "The server did not answer." }
      }
      if (out.ok !== true || !isObj(out.helper)) {
        running = false
        return { ok: false, code: typeof out.code === "string" ? out.code : "failed", error: typeof out.error === "string" ? out.error : "The call could not start." }
      }
      const info = out.helper
      let target = isObj(info.target) ? { ...info.target } : undefined
      if (!target) {
        running = false
        return { ok: false, code: "failed", error: "The server gave no voice server." }
      }
      // The keyring is the backup for a server that has a key it cannot hand over and the person keeps one for the app.
      if (info.credential === "none" && target.authorization === undefined) {
        const secret = await host.secret("call.authorization").catch(() => null)
        if (secret) target = { ...target, authorization: /^\S+\s+\S+/.test(secret) ? secret : `Bearer ${secret}` }
      }
      const line = `${JSON.stringify({ op: "start", lang: input.lang, config: info.config, target, context: info.context, ...(input.greeting ? { greeting: input.greeting } : {}), decider: decider === "server" ? "remote" : "session", ...(decider === "helper" && origin ? { session: { sessionID: origin.sessionId, directory: origin.directory } } : {}) })}\n`
      const launched = await launch(line)
      if (!launched.ok) {
        running = false
        if (decider === "server") void host.rpc(hostKey, "call.stop", {}, 5)
        return launched
      }
      // Wait for the helper to say it connected, or why not.
      const waitUntil = host.now() + STARTED_MS
      while (outcomeEvent === undefined && host.now() < waitUntil && !ended) await host.sleep(50)
      const outcome = (outcomeEvent ?? "timeout") as HelperEvent | "timeout"
      if (outcome === "timeout" || outcome.ev !== "started") {
        const failure = outcome === "timeout" ? { code: "connect", error: "The call helper did not connect." } : outcome.ev === "failed" ? { code: outcome.code, error: outcome.error } : { code: "failed", error: "The call helper ended." }
        finish(failure)
        return { ok: false, ...failure }
      }
      if (decider === "server") void syncLoop()
      return { ok: true }
    },
    stop() {
      if (!running && !proc) return
      send({ op: "stop" })
      if (decider === "server") void host.rpc(hostKey, "call.stop", {}, 5)
      // The helper says goodbye by itself; if it does not, the process is killed shortly after.
      void host.sleep(2500).then(() => {
        if (running) finish()
      })
    },
    mute(muted) {
      send({ op: "mute", muted })
      if (snap) {
        snap = { ...snap, muted }
        hooks.changed()
      }
    },
    active: () => running,
    snapshot: () => snap,
    destination: () => dest,
  }
}
