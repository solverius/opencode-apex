# HANDOFF — memory move for opencode-apex 2.4.42 (branch `feat/2.4.42-memory`, from `feat/2.4.42`)

Delete this file before the branch is merged.

## The assignment (complete)

Finish and test the **memory move** of opencode-apex for 2.4.42. `memory.store` (`"apex"` | `"opencode"`) and `/apex-memory-store`
(copy only) already existed. Decisions by the person who owns the project:

- The person can switch between apex's memory and OpenCode's (`home_memory` layout) whenever they want, both ways, losing nothing.
- In 2.5.0 `memory.store` is `"opencode"` by default **only for new installs**; whoever already has memory in apex stays as is until
  they decide to move. In 2.4.42 the default does NOT change, but everything is ready and tested, with one function that resolves the
  effective default ("new install" = no earlier apex memory and no written value) that 2.5 only has to switch on.
- Memory is synced between two machines by git (memorySync): the move must work with it.

Work items: (1) audit and list gaps first; (2) round-trip move without loss (entities, log, standing orders, marks (sources,
superseded), history, learned skills, indexes): copy, check (count and hash), then switch, old kept, repeatable after a cut, merge
without overwriting and show conflicts, `--dry-run`, undo; (3) concurrent writers (sessions, daemon, daily pass, sync) cannot write
the old place during or after; (4) memorySync with two machines (one moved, both moved, at once, back): define and test each case,
unsafe mixes detected and stopped with a clear message, never corrupt or duplicate, `scripts/` never synced; (5) OpenCode's
`home_memory` flag on at the same time: no double write, no double injection; (6) clear command: status / move / back; texts EN/ES in
a catalog, command names untranslated, model-facing text English and short; option visible in settings; (7) `memory.import.claude`
stays off by default and coexists with both stores. A 2.4.41 config must behave the same.

Rules: work only in this worktree; never read or touch the real user memory or config; temp HOME/XDG and invented data only; no
push, PR or publish. Commits in English, imperative, ending with `Co-Authored-By: Claude Code <noreply@anthropic.com>`. Gate:
`bun install --frozen-lockfile`, `npm run build`, `npm run typecheck`, `npm run typecheck:client`, `npm run check:install`, tests.
CHANGELOG section 2.4.42; `docs/CONFIG.md` through `bun scripts/docs-config.ts --write`. Another agent works on voice calls in a
sibling worktree: do not touch voice; keep edits in `core/config.ts`, `CHANGELOG.md`, `docs/CONFIG.md` small.

A later instruction added: **memory sync held a whole month log back for days because one line looked like a secret** (396 skipped
cycles, only a log warning). Fix: leave out only that entry/line, sync the rest, never alter or delete the local file, one visible
notice with file and line (never the value), with a test. Done (see below).

## Done (commit `034b661`, "wip: ...")

Design: `<state>/apex/memory-store.json` is the **pointer** (where the memory IS). It names the active side and the retired side
(a backup). Without a pointer nothing changes (2.4.41 behaviour).

| File | What |
| --- | --- |
| `core/memory-home.ts` | leaf module: pointer read/write cache, `assertWritable`, `forwardPath`, `liveDir`, `movingNow`, `hasApexMemory`, `resolveMemoryStore` (pointer > written value > serial default), `NEW_INSTALL_STORE` (the one constant 2.5 flips), `explicitStore` |
| `core/memory-move.ts` | engine: `moveMemory` (pass 1 unlocked, pass 2 under both wiki locks, verify by re-reading with sha256, write record + pointer, note in old folder), `undoMove`, `sideStats`, journal, test seams `hook(point)` and `step(n)` |
| `core/memory-move-text.ts` | EN/ES catalog (`memoryText(lang)`); commands answer English today because the site has no language setting yet |
| `core/memory-store-command.ts` | `status`, `move <store> [--dry-run]`, `back`, `undo` |
| `memory-import.ts` | `runStoreCommandAsync` (new), legacy `migrate` kept (refuses after a first move) |
| `index.ts` | resolves the store at load; passes `apexWikiDir`, `resolved`; flags manager gets `memoryStore` |
| `core/wiki.ts`, `memory-orders.ts`, `wiki-recall.ts`, `learn-librarian.ts`, `learn-store.ts`, `memory-import-claude.ts`, `memory-sources.ts`, `learn.ts`, `core/memory-admin.ts` | writers/readers follow the moved folder (`liveDir`, `followMemory`); the wiki lock refuses the retired folder; ledger paths are remapped; learned skills of a retired store are not loaded or written |
| `core/memory-sync-cycle.ts`, `memory-sync.ts` | cycle follows the memory, skips with a clear message while a move runs, docs/ not synced after a move back to apex, status line; **per-entry secret handling** (`stripSecretItems`, `SyncState.secretSeen`, `Plan.full`) |
| `memory.ts`, `core/wiki-recall-hook.ts`, `core/host-flags*.ts`, `host-flags.ts` | `home_memory` on with store opencode: recall injects nothing, automatic writers already stop, flags line says "apex steps back" |
| docs | `docs/MEMORY-IMPORT.md` (move section), `docs/MEMORY-SYNC.md` (two-machine table), `docs/HOST-FLAGS.md`, `docs/CONFIG.md` (generated), `CHANGELOG.md` (2.4.42), skills references, tour text |
| tests (all in `package.json` `test:suites`) | `memory-home`, `memory-move`, `memory-move-crash` (a cut at every named point and after every file, both directions, real process kills), `memory-move-procs` (writers during a move, two movers), `memory-move-sync` (two machines over a local git remote), `memory-move-scale` (5000 entities; set `APEX_SCALE_ENTRIES`), `memory-sync-secret`; helper `test/helpers/memory-fixture.ts` |

Audit gaps found in the old copy (all closed): non-atomic copy (a cut made duplicates), no hash check, skipped `.history`, `.import`
and files over 2 MB (sync would read a missing file as a deletion), conflict copies inside `entities/` (recalled and synced), record
written only at the end, no switch and no writer exclusion, custom wiki dir ignored on the apex side, ledger absolute paths, orders and
import ledgers written without the wiki lock, no status/back, no single default function, double recall injection with `home_memory`.

## Remaining, in order (done = criterion)

1. **Full gate green.** A suite-by-suite runner was in progress; results of the last run are not recorded here. Re-run: `npm run build &&
   npm run typecheck && npm run typecheck:client`, then every suite of `package.json` `test:suites` plus `scripts/test-workbench.sh`
   suites, each `timeout 300 bun test/<name>.test.ts`, up to 3 attempts, with `XDG_STATE_HOME`, `XDG_DATA_HOME`, `XDG_CONFIG_HOME` and
   `TMPDIR` in a throwaway folder. Done = every suite passes or fails identically on `a45dbe9` (list which).
2. `npm run check:install` (packs and installs; needs network). Done = passes.
3. Re-run `memory-move-procs` and `memory-move-crash` 5 times for flakiness.
4. Report numbers at 20000 entities: `APEX_SCALE_ENTRIES=20000 bun test/memory-move-scale.test.ts` (5000: dry run 76 ms, move 351 ms,
   143 ms with the writers' lock held).
5. Remove this file; final commits in the repo style (no `wip:`).

## How to run here

Bun is `/usr/bin/bun`. Tests are scripts (`bun test/<name>.test.ts`), never `bun test`. Set the three XDG variables to a temp folder
by hand; `memory-move*` tests set their own. Build: `npm run build`. `npm test` as a whole may hang on a known Bun problem
(zod/v4/locales import, 100 % CPU): run suite by suite with a time limit and retry.

## Known failures not caused by this work

- `test/helper-dir.test.ts` ("the same, sticky and world-writable like /tmp: the parent is accepted") fails in this environment; the
  code and the test are byte-identical to `a45dbe9` (empty `git diff a45dbe9`), so it is environmental. Not run on a baseline checkout.
- Intermittent hangs of any suite that imports zod (`wb-embed`, `memory-move-scale`, `endpoints`, `redact-incremental`): pass on retry.

## Traps and discarded paths

- Pointer wins over `memory.store` after a move; the config is only the wish. Writing the config from the command was rejected
  (global config editing, locks, comments): a mismatch is reported in `status` and the log instead.
- A sentinel file in the old folder was rejected as the switch: the pointer, written under the old wiki lock, is the single commit
  point; the note `.moved-to.txt` is courtesy only.
- Throwing in every stale writer was rejected as the only measure: a session started before the move would be crippled until reload.
  Primitives forward to the active folder (`liveDir`, `followMemory` retries once when it met the switch while waiting for the lock);
  `withWikiLock` still throws `MemoryMovedError` for code that built its own paths.
- Conflict copies as `<name>.from-apex.md` (old behaviour) were rejected: they live in `entities/`, are recalled and synced. Now in
  `.conflicts/` of the destination (never read nor pushed).
- Entity/log merge uses `mergeEntityPage` / `mergeLogFile` with base null (set union) after a "contains every line" check, so it is
  idempotent; the replaced page is kept as `.history/<rel>.<hash12>.premove` (hash, not time, so repeats do not multiply).
- The mover holds the **sync lease** for the whole move (serialises with cycles and with other movers). It re-reads the pointer after
  getting the lease (another mover may have finished: `alreadyThere`).
- Wiki locks are stale after 10 s for every other writer: the locked phase must stay short (143 ms at 5000 entities). A killed
  mover's lock needs up to 10 s to age out before a repeat can lock.
- Tests that switch machines must set `XDG_STATE_HOME` inside the call and never run two machines concurrently in one process
  (shared `process.env`).
- Recall depends on file mtimes (entry dates): copies keep mtime (`utimes`); merged files get the newer mtime.
- `tsc` also checks `test/`: implicit-any in tests fails `npm run typecheck`.
- `docs/CONFIG.md` and the settings help texts: help must be one short sentence or two (`settings-layout` test).

## Risks

- A plugin older than 2.4.42 on the same machine knows nothing of the pointer and keeps writing/syncing the old folder. Update all
  windows first. Not detectable from 2.4.42.
- Running processes follow the move for writes, recall, orders, sync and imports, but anything holding raw paths (guard rules for
  the librarian read access, built at load) updates only after `opencode reload`.
- Settings page shows the config value, not the effective store; `status` is the truth. No button in the page to move.
- Commands answer English only; the ES catalog is wired but unused until the site exposes a language.
- 2.5.0 to-do: flip `NEW_INSTALL_STORE` in `core/memory-home.ts`, update `docs/CONFIG.md` default wording, decide whether a serial
  decision should be frozen in the pointer (not done: the rule is stable because it looks at apex's folder only).
- Move recommendation for a real memory: update every OpenCode window and both machines' apex first; run `status` and
  `move opencode --dry-run`; back up the folder by hand; move on one machine, sync, then the other; keep the old folder a few days.
