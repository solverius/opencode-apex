# HANDOFF — one `apex` MCP bridge in the daemon (branch `feat/2.4.42`)

Internal note for whoever continues or merges this branch. Delete it before publishing. Nothing private is in it: "the person" is the maintainer.

## The task (as the person decided it)

Build ONE `apex` MCP bridge for all projects, served by the apex daemon, for 2.4.42. Before: OpenCode started one stdio process (`mcp/apex-events.ts`) per project (8 processes, 23-49 MB each) even if unused.

Requirements:
1. One instance, no process per project. Projects connect as a remote MCP server on loopback with a secret per project, made and checked by the daemon. A project cannot ask for another by changing the path. The secret is not in logs, listings or chat.
2. Lose nothing: `opencode.event` (`project`, `match`, end of other projects' sessions), `apex.event`, `callback.received`, `credentials.changed`, tools `plan_view`, `plan_refresh`, `workbench_view`, `workbench_refresh` with their MCP App resources. Webhooks stay.
3. Events of other plugins (`rpc.*` not apex's) blocked by default; global setting `events.sources` (`opencode`, `plugins`, `external`; default opencode + external) on the settings page EN/ES. A trigger asking for a blocked kind gets an error naming the setting.
4. Near-zero cost at rest: the daemon opens an OpenCode server's event feed only while a subscription needs it, ONE connection per server shared by all its projects, closed when unused. Several OpenCode servers must not mix.
5. Reliability: daemon down when OpenCode connects, daemon restart/upgrade, port change, OpenCode restart, 60-min plugin unload. Existing automations on server `apex` keep working untouched. State what events can be lost. If reliability is not reached, do not enable by default.
6. Fallback: if the daemon cannot start, use the old stdio process and say so once. Internal setting to force it (`events.bridge: "process"`).
7. Redaction, size cap, rate limit and loop guard per project and stream, as before.
8. `modules.automations: false` removes everything. Prepare for 2.5 (module off by default): with the module off and automations on server `apex`, one notice; the `apex-automation` skill says how to turn it on.
Do not repeat discarded ideas: `pool: true` and on-demand start (see `docs/AUTOMATIONS.md` history and "Dead ends" below).
Gate: `bun install --frozen-lockfile`, build, `typecheck`, `typecheck:client`, `check:install`, suites one by one with a time limit (full `npm test` hangs sometimes: known Bun problem with `zod/v4/locales`). Commits in parts, English, imperative, ending with `Co-Authored-By: Claude Code <noreply@anthropic.com>`. Never push, open a PR or publish unless asked. Final report in Spanish.

## Done (commits on this branch, newest last)

- `feat(events): events.sources ...` — `mcp/events-core.ts` (`sourceOfType`, `sourceOfPattern`, `normalizeSources`, `blockedMessage`, option `sources`, lazy heartbeat timer), `mcp/opencode-io.ts` (redact RPC and session lookup shared), config key `events.sources` and `events.bridge` in `core/config.ts` (sensitive: global only), `core/settings-schema.ts`, `gui/settings-text.ts`, `gui/settings-layout.ts`, `docs/CONFIG.md` (generated), `mcp/apex-events.ts` reads `APEX_EVENT_SOURCES`.
- `feat(daemon): one apex MCP bridge ...` — `daemon/bridge.ts` (per project `createEvents`, per server shared feed, shared session lookup, callbacks from the daemon store, tools and resources), `daemon/bridge-id.ts` (identity and HMAC, no SDK), `daemon/main.ts` (route `/apex/<id>` on the mcp listener, `bridge.json` key 0600, auth headers per server, idle accounting, `/v1/state.bridge`, `/v1/mcp.bridge`, `/v1/server` no longer rewrites an unchanged registry), `daemon/shared.ts` (`paths.bridge`).
- `feat(endpoints): the apex MCP entry is remote ...` — `core/bridge-link.ts` (entry from `mcp.json` port + `bridge.json` key, first-run wait, shared watch every `APEX_BRIDGE_WATCH_MS` default 10 s, port-change reload, fallback after 2 failed rounds), `endpoints.ts` (`registerAutomationsBridge`, one-time person notice via a hidden message in the next idle root session, module-off notice), `index.ts` passes `sources` and `bridge`.
- Tests: `test/bridge.test.ts` (in process, official MCP client, fake OpenCode servers), `test/bridge-link.test.ts`, `test/bridge-daemon.test.ts` (real daemon process), updated `mcp-events`, `endpoints-mcp`, `defaults`. All in the `test:suites` chain of `package.json`.
- `scripts/bridge-e2e.ts`: real `opencode serve`, isolated (see below). Scenarios 1-11 all passed: remote entry and no per-project process, events fire only the own project, webhook, daemon killed, server restarted, daemon down at start, location unload, fallback, module-off notice, port moved.
- Docs: `docs/AUTOMATIONS.md` (how it runs, failure table), `docs/ENDPOINTS.md`, `docs/TROUBLESHOOTING.md`, `skills/apex-automation/SKILL.md`, `CHANGELOG.md` under `[2.4.42]` (Added, Changed).

Results at the last full run: 207 suites run one by one in isolated state dirs, 4 in parallel, 170 s limit: 207 pass, 0 fail, 0 timeouts (slowest 32 s). Build, both typechecks, `check:install` clean. E2E default run: 40 ok, 0 fail (before scenario 11), scenario 11 alone: 3 ok.

Measured (8 projects, real OpenCode 2.6.7, 9 locations because the server home is one): per-project processes 9 / 240 MB before, 0 after. Daemon idle 100.6 MB vs 97.2 MB without the bridge (+3 MB). Plugin side `start()+entry()` 0.023 ms per project when the files exist. Apex connected after server start: 2.8 s first ever (waits once for the daemon), 3.4-4.6 s with the daemon down at start.

## Left to do, in order

1. Rerun the gate once on the final commit (the last full suite run predates the `reload` safety fix and the e2e edits): `bun install --frozen-lockfile`, `npm run build`, `npm run typecheck`, `npm run typecheck:client`, `npm run check:install`, then every suite. Done when all pass.
2. Rerun `bun scripts/bridge-e2e.ts` (default, about 6 min) on the final tree; done when 0 fail.
3. Merge conflicts: `CHANGELOG.md` `[2.4.42]` and `package.json` `test:suites` are touched by other branches (voice, memory). Keep all entries.
4. Decide the small-setup trade-off (see Risks) with the person; no code needed unless they ask for a threshold.
5. Delete this file before publishing. Nothing was pushed.

## How to run

```sh
bun install --frozen-lockfile
npm run build && npm run typecheck && npm run typecheck:client && npm run check:install
# one suite (always with a throwaway state dir)
APEX_DAEMON_HOME=$(mktemp -d) bun test/bridge.test.ts
# every suite one by one with a limit: parse `test:suites` in package.json, plus test/wb-*.test.ts and the EXTRA list in scripts/test-workbench.sh;
# run each as `timeout 170 bun test/<name>.test.ts` with its own XDG_STATE_HOME/XDG_DATA_HOME/XDG_CONFIG_HOME/TMPDIR; kill daemons whose cwd is under that dir.
# real OpenCode, isolated (needs the OpenCode CLI binary, default /usr/share/opencode/opencode-cli; override with --cli)
bun scripts/bridge-e2e.ts            # all scenarios; --quick skips the last ones; --only-evict|--only-fallback|--only-off|--only-port; --measure; --keep
```

The e2e makes its own HOME/XDG dirs, a free port, a mock OpenAI-compatible model (no paid model, no network) and loads this checkout as the plugin through `OPENCODE_CONFIG_CONTENT`. It kills only what it started.

## Traps found

- Never `process.kill(0, ...)`: pid 0 is the process group. The e2e guards the daemon pid.
- A TCP "squatter" that accepts and never answers hangs `fetch`: do not fetch it in tests.
- Tests must not touch the person's daemon: use `APEX_DAEMON_HOME` or the XDG vars; only kill daemons whose cwd is in your temp root.
- `test/*.test.ts` scripts are run with `bun test/x.test.ts`, not `bun test`.
- OpenCode creates an EVENT automation only from a model tool call (Code Mode `execute`) in a local session. The HTTP endpoint refuses it, and `ctx.experimental.automation.create` from a plugin has no invocation so it fails too; `tools.run` has no `execute` tool. The e2e uses a mock chat-completions server that answers a marked prompt with an `execute` tool call. Provider config in OpenCode 2.6 is `providers: { id: { package: "@opencode/ai/providers/openai-compatible", settings: { baseURL, apiKey }, models: { m: { capabilities: { tools: true }, limit } } } }` and a session needs `model: { id, providerID }`.
- A location answers `GET /api/mcp` before its plugins finish loading: poll until the server shows `connected`.
- Settings texts have length limits (`settings-layout`: description ≤ 170 chars, Spanish help ≤ 190). Run `bun scripts/docs-config.ts --write` after any key or text change.
- `ctx` fakes in tests may lack `session.hook`; `personNotice` guards it.

## OpenCode findings (from its source and from running it)

- MCP client reconnect: a dropped event stream or `subscriptions/listen` is reopened after a jittered delay growing 1 s to 30 s, from the last cursor, replaying at most 1 hour. A remote server that never connected is retried after 2, 8, 32, 128, 512, 2048 s and then never. A transient network error (`TypeError` with a code) is retried; an HTTP 404/410 on first connect means "gone" and is NOT retried and drops saved tools; 401 means needs-auth. So the daemon answers 401 (no header) and 403 (bad secret), never 404, for a known path shape.
- When a server advertises `tools.listChanged`, OpenCode (modern protocol only) keeps one `subscriptions/listen` stream open per connection. The bridge advertises it: that stream is the "this location is loaded" signal that keeps the daemon alive and makes OpenCode reconnect after a daemon restart.
- `pool` defaults to true for remote servers and shares one connection across directories with an identical config. Entries differ per project by design; the entry sets `pool: false`.
- OpenCode unloads a location after 60 minutes without session activity (`experimental.location_idle_timeout`, swept once a minute), but a location that has an active event automation is retained (the follow stream retains it). Unloading closes that location's MCP connections; touching it again reloads plugins and reconnects.
- The feed `GET /api/event` sends some session events (`session.execution.*`, `session.usage.updated`) without `location`; the bridge resolves them with `GET /api/session/:id` once per server (shared cache) and forwards them as located events.
- A plugin can call `ctx.mcp.reload()` to rebuild the MCP config (the entry transform runs again). Used when the daemon's port moves.

## Dead ends (do not redo)

- `pool: true` on one shared stdio server: one connection without roots, key without the folder, so the server cannot tell the project of a request. Also in `docs/AUTOMATIONS.md` history.
- Registering the entry only for projects with an automation: the same server offers the plan and workbench views.
- Deriving the secret from the old global MCP token: that token opens any project on the legacy route. A separate key (`bridge.json`) is used.
- Awaiting the daemon at every plugin load: not needed, the entry is built from files; only the first load ever waits.
- Per-project feed connections: one per server, with per-project filtering inside `createEvents`.

## Risks and what is not proven

- Small setups: the daemon now stays up while any location is loaded (its stream counts), about 100 MB resident. With 1-3 projects and no tunnels or voice, the old stdio processes cost less (27 MB each). Break-even is about 4 projects; with a daemon already running for other reasons the bridge is strictly cheaper.
- Events OpenCode emits while the daemon is down are lost (nobody reads the feed). Window: up to the watch period (10 s) plus the client's 1-30 s reconnect. The first event after says `truncated: true`. After a daemon restart an unread callback may arrive twice (cursor in memory), never zero times.
- If the daemon dies while the plugin is unloaded, nothing restarts it until the next plugin load or apex tool call.
- Not tested: Windows and macOS; more than one real OpenCode server at once (covered only with fake servers in `bridge.test.ts`); `/api/experimental/*` routes were not checked for leaking the header (`/api/mcp`, `/api/config` and the debug log showed no secret); the person-only notice delivered into a session (the log line is tested, the hidden message is not).
- The session-lookup cache keeps "does not exist" for 10 minutes; a stream opened for a session id created later fails until then.
