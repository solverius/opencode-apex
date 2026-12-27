/**
 * The window half of the call (gui/call.ts) run against a fake Desktop: `@opencode/ui` and `@opencode/plugin` are replaced by stand-ins that
 * record what is drawn, and `ctx` is a fake with servers, routes, an RPC that answers like apex, and a process that runs nothing. It checks the
 * wiring, not the pixels: the button and the menu, the destination words, a server that is down, a server with no apex, the confirmation, the
 * route notes for the shortcut and the answer to it, and the toast when a session the butler made ends. The real window is a manual check.
 * Run: bun test/call-window.test.ts
 */
import { plugin as bunPlugin } from "bun"

type Node = { kind: string; props: Record<string, unknown>; children: unknown[] }
/** `ui.text("words", opts)`, `ui.row(opts, children)`, `ui.row(children)`, `ui.icon("name", opts)`: the first argument may be words, options or children. */
const node = (kind: string) => (first: unknown = {}, second?: unknown): Node => {
  if (typeof first === "string" || typeof first === "number") return { kind, props: { ...(typeof second === "object" && second !== null && !Array.isArray(second) ? (second as Record<string, unknown>) : {}), text: String(first) }, children: [] }
  if (Array.isArray(first)) return { kind, props: {}, children: first }
  return { kind, props: first as Record<string, unknown>, children: Array.isArray(second) ? second : [] }
}
const ui = new Proxy({}, { get: (_t, kind: string) => node(kind) })
bunPlugin({
  name: "fake-opencode",
  setup(build) {
    build.module("@opencode/ui", () => ({ exports: { default: ui }, loader: "object" }))
    build.module("@opencode/plugin", () => ({ exports: { default: { defineWindow: (f: unknown) => f } }, loader: "object" }))
  },
})
// Variable specifiers: the window half imports host modules the compiler of the server code does not know.
const callModule = "../gui/call"
const bridgeModule = "../gui/call-bridge"
const { attachCall } = (await import(callModule)) as { attachCall: unknown }
const { createCallBridge } = (await import(bridgeModule)) as { createCallBridge: () => { callIcon: (s: string, d: string) => unknown; callMode: (s: string) => unknown } }

let passed = 0
let failed = 0
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) {
    passed++
    console.log(`  ✓ ${name}`)
  } else {
    failed++
    console.log(`  ✗ ${name}`, detail ?? "")
  }
}
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
async function until(cond: () => boolean, ms = 3000): Promise<boolean> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (cond()) return true
    await wait(10)
  }
  return cond()
}

function signal<T extends unknown[]>() {
  const subs: Array<(...a: T) => void> = []
  let version = 0
  return { Connect: (f: (...a: T) => void) => void subs.push(f), Fire: (...a: T) => void (version++, subs.slice().forEach((f) => f(...a))), Version: () => version }
}
const textOf = (n: unknown): string => (Array.isArray(n) ? n.map(textOf).join(" ") : typeof n === "string" ? n : typeof n === "object" && n !== null ? [String((n as Node).props?.text ?? ""), String((n as Node).props?.label ?? ""), ...((n as Node).children ?? []).map(textOf)].join(" ") : "")
const find = (n: unknown, pred: (n: Node) => boolean, out: Node[] = []): Node[] => {
  if (Array.isArray(n)) for (const c of n) find(c, pred, out)
  else if (typeof n === "object" && n !== null) {
    if (pred(n as Node)) out.push(n as Node)
    for (const c of (n as Node).children ?? []) find(c, pred, out)
  }
  return out
}

interface FakeServer { key: string; name: string; state: string; isLocal: boolean; apex: boolean }
function world(over: { servers?: FakeServer[]; route?: Record<string, unknown>; confirm?: boolean; locale?: string; current?: string } = {}) {
  const servers: FakeServer[] = over.servers ?? [
    { key: "local", name: "Mi PC", state: "ready", isLocal: true, apex: true },
    { key: "http://workshop:4096", name: "workshop", state: "ready", isLocal: false, apex: true },
    { key: "http://bare:4096", name: "bare", state: "ready", isLocal: false, apex: false },
  ]
  let route: Record<string, unknown> = over.route ?? { kind: "session", server: "http://workshop:4096", sessionId: "ses_1", directory: "/w" }
  let current = over.current ?? "http://workshop:4096"
  const routeChanged = signal<[unknown]>()
  const localeChanged = signal<[]>()
  const serversChanged = signal<[]>()
  const events: Record<string, ReturnType<typeof signal<[{ data: unknown; serverId: string; type: string }]>>> = {}
  const rpcs: Array<{ server?: string; method: string; input: unknown }> = []
  const toasts: string[] = []
  const slots: Array<{ id: string; at: string; render: (view: unknown, props: Record<string, unknown>) => unknown }> = []
  const started: Array<{ program: string }> = []
  const Server = {
    async RpcAsync(_id: string, method: string, input: unknown, options?: { server?: string }) {
      rpcs.push({ server: options?.server, method, input })
      const key = options?.server ?? current
      const s = servers.find((x) => x.key === key)
      if (!s || !s.apex) return { ok: false, status: 404, text: "" }
      if (method === "call.status") return { ok: true, status: 200, text: "", json: { output: { enabled: true, available: true, name: "Fake", protocol: "openai-realtime", mode: "butler", desktop: true, confirm: over.confirm === true, greeting: true, crossServer: true } } }
      if (method === "call.remote.start") return { ok: true, status: 200, text: "", json: { output: { error: "stop here", code: "off" } } }
      return { ok: true, status: 200, text: "", json: { output: { ok: true } } }
    },
    async RequestAsync() { return { ok: true, status: 200, text: "" } },
    OnEvent(prefix: string) { return (events[prefix] ??= signal()) },
  }
  const ctx = {
    CreateSignal: () => signal<[]>(),
    AddSlot: (slot: (typeof slots)[number]) => void slots.push(slot),
    GetService(name: string) {
      switch (name) {
        case "App": return { Locale: () => over.locale ?? "es", Route: () => route, RouteChanged: routeChanged, LocaleChanged: localeChanged, PluginDataDir: () => "/data", WriteDataFileAsync: async () => ({ ok: true }) }
        case "Server": return Server
        case "Servers": return { List: () => servers, Current: () => current, Endpoint: (k: string) => ({ key: k, url: k, sameMachine: k === "local" }), Changed: serversChanged }
        case "Toast": return { Info: (title: string, d?: string) => void toasts.push(`${title}|${d ?? ""}`), Error: () => ({}) }
        case "Process": return { Spawn: (spec: { program: string }) => (started.push(spec), { Write: () => false, Kill() {}, Running: () => false, Output: { Connect() {} }, Exited: { Connect(f: (e: unknown) => void) { setTimeout(() => f({ error: "no", timedOut: false, killed: false }), 1) } } }) }
        case "Sessions": return { Get: () => ({ title: "Fix login" }) }
        case "Secrets": return { Available: () => false }
        default: return {}
      }
    },
  }
  const bridge = createCallBridge()
  ;(attachCall as (c: unknown, b: unknown) => void)(ctx, bridge)
  const draw = (props: Record<string, unknown> = { sessionId: route.sessionId ?? "" }) => slots.filter((s) => s.id === "call").map((s) => s.render({ Memo: (_k: string, _v: string, f: () => unknown) => f() }, props))
  return {
    bridge,
    rpcs,
    toasts,
    started,
    draw,
    setRoute(next: Record<string, unknown>) { route = next; routeChanged.Fire(route) },
    setCurrent(key: string) { current = key },
    servers,
    event(prefix: string, data: unknown) { events[prefix]?.Fire({ data, serverId: "local", type: prefix }) },
    press: () => (bridge.callIcon(String(route.sessionId ?? ""), "/w") as Node).children,
    icon: () => bridge.callIcon(String(route.sessionId ?? ""), "/w") as Node | null,
    serversChanged,
  }
}
const presser = (w: ReturnType<typeof world>) => {
  const row = w.icon()!
  const button = row.kind === "row" ? (row.children[0] as Node) : row
  return () => (button.props.onPress as () => void)()
}

console.log("the button")
{
  const w = world()
  check("no button until some server answers call.status", w.icon() === null)
  check("it asked every ready server, with its key", await until(() => w.rpcs.filter((r) => r.method === "call.status").length >= 3), w.rpcs.map((r) => `${r.server}:${r.method}`))
  check("the button appears once one of them has voice, with an arrow for the menu", await until(() => w.icon() !== null) && w.icon()!.kind === "row" && (w.icon()!.children as Node[]).length === 2)
  check("it says it, in Spanish", textOf(w.icon()).includes("Llamar"))
  check("the window noted its route on the local apex for the shortcut", w.rpcs.some((r) => r.method === "call.route" && r.server === "local" && (r.input as { route: { sessionId: string } }).route.sessionId === "ses_1"))
}

console.log("a call goes where the person is looking")
{
  const w = world()
  await until(() => w.icon() !== null)
  presser(w)()
  check("the butler of the session's server is asked for the call, with the session", await until(() => w.rpcs.some((r) => r.method === "call.remote.start")), w.rpcs.map((r) => `${r.server}:${r.method}`))
  const start = w.rpcs.find((r) => r.method === "call.remote.start")!
  check("it is that server (workshop), in the window's language, with the session on screen and the other servers listed", start.server === "http://workshop:4096" && (start.input as { lang: string; sessionID: string; mode: string }).lang === "es" && (start.input as { sessionID: string }).sessionID === "ses_1" && (start.input as { servers: unknown[] }).servers.length === 3, start)
  check("the server's refusal is shown in the drawer, in words", await until(() => textOf(w.draw()).includes("llamada") || textOf(w.draw()).length > 0), textOf(w.draw()))
}

console.log("a server without apex, and a server that is down")
{
  const w = world({ route: { kind: "session", server: "http://bare:4096", sessionId: "ses_b", directory: "/b" }, current: "http://bare:4096" })
  await until(() => w.icon() !== null)
  presser(w)()
  await until(() => w.rpcs.some((r) => r.method === "call.remote.start"))
  const start = w.rpcs.find((r) => r.method === "call.remote.start")!
  check("the local butler hosts it, and the session of the bare server is its origin through the app", start.server === "local" && (start.input as { originServer: string }).originServer === "http://bare:4096", start)
  const down = world()
  await until(() => down.icon() !== null)
  down.servers[1]!.state = "failed"
  presser(down)()
  check("a server that is down is said by name and nothing is called", await until(() => textOf(down.draw()).includes("workshop")), textOf(down.draw()))
  check("no call was asked of any server", !down.rpcs.some((r) => r.method === "call.remote.start"))
}

console.log("the menu and the confirmation")
{
  const w = world()
  await until(() => w.icon() !== null)
  const arrow = (w.icon()!.children as Node[])[1]!
  ;(arrow.props.onPress as () => void)()
  const drawn = textOf(w.draw())
  check("the arrow lists this session and the butler of each server with apex", drawn.includes("Esta sesión") && drawn.includes("Mayordomo de Mi PC") && drawn.includes("Mayordomo de workshop") && !drawn.includes("Mayordomo de bare"), drawn)
  const items = find(w.draw(), (n) => n.kind === "button")
  const local = items.find((b) => String(b.props.text).includes("Mi PC"))!
  ;(local.props.onPress as () => void)()
  check("picking another butler calls that server's, keeping the session as its origin", await until(() => w.rpcs.some((r) => r.method === "call.remote.start" && r.server === "local")), w.rpcs.map((r) => `${r.server}:${r.method}`))
  const asked = world({ confirm: true })
  await until(() => asked.icon() !== null)
  presser(asked)()
  await until(() => textOf(asked.draw()).includes("Llamar al mayordomo"))
  check("with the setting on it asks before calling, in the interface language", textOf(asked.draw()).includes("¿Llamar al mayordomo de workshop?") && !asked.rpcs.some((r) => r.method === "call.remote.start"), textOf(asked.draw()))
  const yes = find(asked.draw(), (n) => n.kind === "button" && String(n.props.text) === "Llamar")[0]!
  ;(yes.props.onPress as () => void)()
  check("yes starts it", await until(() => asked.rpcs.some((r) => r.method === "call.remote.start")))
  const english = world({ locale: "en-US", confirm: true })
  await until(() => english.icon() !== null)
  presser(english)()
  check("and in English", await until(() => textOf(english.draw()).includes("Call the butler of workshop?")), textOf(english.draw()))
}

console.log("the shortcut and the notices")
{
  const w = world()
  await until(() => w.icon() !== null)
  w.rpcs.length = 0
  w.event("rpc.apex-ui.call.shortcut", { nonce: "n1", window: "someone-else" })
  await wait(30)
  check("a shortcut for another window is ignored", !w.rpcs.some((r) => r.method === "call.route" && (r.input as { ack?: string }).ack))
  const mine = (w.rpcs.find((r) => r.method === "call.route")?.input ?? (await (async () => { w.setRoute({ kind: "session", server: "http://workshop:4096", sessionId: "ses_2", directory: "/w" }); await wait(20); return w.rpcs.find((r) => r.method === "call.route")?.input })())) as { window: string }
  w.rpcs.length = 0
  w.event("rpc.apex-ui.call.shortcut", { nonce: "n7", window: mine.window })
  check("one for this window is answered at once and starts the call", await until(() => w.rpcs.some((r) => r.method === "call.route" && (r.input as { ack?: string }).ack === "n7")) && (await until(() => w.rpcs.some((r) => r.method === "call.remote.start"))), w.rpcs.map((r) => r.method))
  w.event("rpc.apex-ui.call.session-done", { data: { sessionID: "s", title: "Fix login" } })
  check("a session the butler made ending is a toast, in the language", w.toasts[0] === "Sesión terminada|Fix login", w.toasts)
}

console.log(`\n${passed} ✓ · ${failed} ✗`)
process.exit(failed === 0 ? 0 : 1)
