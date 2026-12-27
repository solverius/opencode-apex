/**
 * What the app does for a call on a server's behalf (2.4.42). A call asks the app for requests in two cases: the butler of a server reaches
 * sessions of another server, and the helper (mode session on a server with no apex) talks to its session. Both come from outside the window,
 * so the app checks each one here before it makes it, whatever the sender says it is for. Pure.
 *
 * Allowed: listing and reading sessions, projects and models, sending a prompt, interrupting, switching model or agent, creating a session, and
 * LOOKING at pending permissions and forms. Never allowed: answering a permission or a form (a yes by voice is decided by the call's own
 * logic, on its own server, and never reaches another one), deleting, archiving, or anything outside /api/session, /api/permission/request,
 * /api/form, /api/project and /api/model.
 */

export type Method = "GET" | "POST" | "PATCH" | "DELETE"

const ID = "[A-Za-z0-9_.-]{1,120}"
const GET_PATHS: readonly RegExp[] = [
  new RegExp("^/api/session$"),
  new RegExp("^/api/session/active$"),
  new RegExp(`^/api/session/${ID}$`),
  new RegExp(`^/api/session/${ID}/message$`),
  new RegExp(`^/api/session/${ID}/permission$`),
  new RegExp("^/api/permission/request$"),
  new RegExp("^/api/form$"),
  new RegExp("^/api/project$"),
  new RegExp("^/api/model$"),
]
const POST_PATHS: readonly RegExp[] = [
  new RegExp("^/api/session$"),
  new RegExp(`^/api/session/${ID}/(prompt|interrupt|model|agent)$`),
]

function split(path: string): { pathname: string; query: string } | null {
  if (path.length > 600 || /[\u0000-\u001f\\]|\.\./.test(path)) return null
  const at = path.indexOf("?")
  const pathname = at < 0 ? path : path.slice(0, at)
  const query = at < 0 ? "" : path.slice(at + 1)
  // `location[...]` is added by the app itself from the directory: a caller's own is refused.
  if (/location/i.test(query)) return null
  return { pathname, query }
}

/** Whether the app may make this request for a call. */
export function relayAllowed(method: string, path: string): boolean {
  const parts = split(path)
  if (!parts) return false
  if (method === "GET") return GET_PATHS.some((re) => re.test(parts.pathname))
  if (method === "POST") return POST_PATHS.some((re) => re.test(parts.pathname))
  return false
}

/** The helper's own decider (mode session, no apex): its one session, nothing else. */
export function helperAllowed(method: string, path: string, sessionID: string): boolean {
  if (!relayAllowed(method, path)) return false
  const parts = split(path)!
  const base = `/api/session/${sessionID}`
  if (method === "POST") return parts.pathname === `${base}/prompt`
  return parts.pathname === `${base}/message` || parts.pathname === `${base}/permission`
}
