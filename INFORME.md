# Informe: un solo ajuste de autonomía, y limpieza

Rama `nube/autonomia`, desde `feat/2.4.42`.

## Qué se hizo

- **`autonomy`** (`manual`, `supervised`, `unattended`; sin fijar de serie). Rellena solo las funciones cuya clave no está escrita. La tabla y sus motivos, EN y ES, en `core/autonomy-table.ts`; las reglas en `core/autonomy.ts`; se aplica en `index.ts` antes de que ningún módulo lea la configuración.
- **Solo global o personal**: está en `SENSITIVE_CONFIG_PATHS`, como todas las claves de la tabla.
- **Dónde se ve**: tarjeta propia en la página de ajustes, bajo el resumen y antes de los grupos (nivel, valor efectivo de cada función, origen, si está apagada y si necesita su propia clave); lista de ajustes del terminal; `apex_stats` (`autonomy`); `/apex-tour config` (explicación y un campo en el formulario).
- **Limpieza**: ver más abajo.
- **Docs**: `docs/AUTONOMY.md` y enlaces, `docs/CONFIG.md` (tabla generada y sección "Retired and old keys"), `CHANGELOG.md`, plantilla y skill `apex-setup`.

## La tabla

| Función | `manual` | `supervised` | `unattended` |
| --- | --- | --- | --- |
| `workbench.autonomy` | `manual` | `supervised` | `unattended` |
| `maintenance.stuck.mode` | `shadow` | `supervised` | `unattended` |
| `maintenance.stuck.gate` | `earned` | `earned` | `earned` |
| `advisor.learn.autoApply` | `off` | `off` | `wiki` |
| `hexTuning.mode` | `supervised` | `supervised` | sin cambio (`unsupervised` pide su clave) |
| `hostFlags.mode` | sin cambio | sin cambio | sin cambio (`manage` pide su clave) |

Busqué más ajustes del mismo tipo. Los que se parecen y quedan fuera, con su motivo, están en `AUTONOMY_NOT_COVERED` (mismo archivo): permisos del agente (`advisor.decisive`, `advisor.evaluate`, `guard.mode`, `grants.enabled`, `swarm.autoAllow`), confianza en repositorios (`projectConfig.trust`), gasto o envío (`swarm.fallbackProviders`, `memorySync.repo`) e interruptores sin modo que pregunte (`plan.checks`, `advisor.learn.wiki.apply`, `advisor.learn.consolidate.enabled`).

## Decisiones que conviene revisar

1. **`unattended` pone el aprendizaje en `wiki`**, no en `quoted`. `quoted` aún deja lecciones esperando, así que no es "lo hace". `wiki` también guarda lo que mostraron agentes y herramientas (tope de 10 al día, se deshace con `/learn-rollback`). Para algo más prudente basta cambiar esa celda.
2. **`supervised` es más estricto que lo de serie en aprendizaje**: pasa de `quoted` a `off`, porque `quoted` escribe sin preguntar.
3. **El general nunca abre la puerta del vigilante** (`gate`). Con `unattended`, el vigilante sigue sin actuar solo hasta reunir 50 detecciones revisadas.
4. **`hostFlags` no cambia con ningún nivel**: su modo es también su interruptor, y el general no debe encender nada.
5. **La clave de la función gana siempre**, incluso escrita en el archivo global frente a un `autonomy` del personal.
6. El formulario del tour y `apex_stats` van en inglés, como el resto del texto de servidor (no conoce el idioma de la persona); la página y el terminal, en EN y ES.

## Limpieza: lista completa

**No hacen nada.** Siguen aceptadas; un aviso único por proceso nombra las que queden escritas:

| Clave | Antes |
| --- | --- |
| `plan.minSteps`, `advisor.learn.nudge.hidden`, `advisor.learn.recall.embeddings.dim` | sin retirar ni avisar; ahora retiradas |
| `tour.model`, `tour.demos.cred` | retiradas sin aviso; ahora avisan |
| `extras.credentialUse.enabled`, `.package`, `.secretInput`, `.urlAccess`, `.approvalMinutes`, `.approvalUses` | avisaba también a quien no la había escrito, si usaba `cred.kdbx`; ahora solo si está escrita |
| `advisor.hints.manyCallsThreshold`, `cred.mobile.allowTyped`, `cred.llm`, `events.enabled`, `events.listener`, `events.subscriptions`, `events.routing`, `voice.stt.*`, `voice.maxSeconds`, motores antiguos de `voice.tts.*` | ya retiradas; su aviso sale ahora una vez por proceso, no en cada carga |

**Repiten a otra.** Siguen funcionando, marcadas como nombre antiguo:

| Antigua | Usar |
| --- | --- |
| `voice.call.brain.enabled` | `voice.call.mode` |
| `voice.call.brain.model` | `voice.call.butler.model` |
| `extras.credentialUse.environment` | `cred.kdbx.*` |

La página llamaba "retiradas" a las tres; era falso, porque aún se leen.

**Parecidas, sin tocar**: `extras.mcp` hace lo mismo que `mcp.servers` de OpenCode, pero no repite otra clave de apex. `idleCompact.minContextTokens` y `idleCompact.minTokens` son el mismo umbral para dos modos. El módulo `browser` está obsoleto entero, pero funciona.

**Código quitado**, sin ninguna referencia en plugin, cliente, daemon, scripts ni pruebas (el paquete no lo exporta):

- `core/config.ts`: gestor "last-good" completo (`configManager`, `getConfig`, `getLastGoodConfig`, `loadAndApplyConfig`, `disposeConfig`), `resolveEnvVariables`, `apexPluginOptions`.
- Funciones y constantes: `dailyCount`, `allEntries`, `OPT_IN_BUNDLES`, `DEFAULT_WATCH_DAYS`, `DEFAULT_UNATTENDED_CAP`, `HINT_HASH_CAP`, `ACKNOWLEDGEMENTS`, `SOURCES`, `isShown`, `markEntryShown`, `formatTime`, `LEARN_REQUESTS_KEY`, `LOCK_STALE_MS` de `core/grants.ts`.
- Tipos: `CredRecord`, `ExploreConfig`, `DelegationProgress`, `Vocabulary`, `CredPendingOutput`, `CredSettledEvent`, `ProposalsKey`, `InternalEvent`.
- Imports y variables sin uso, dos reglas inalcanzables de `gui/settings-layout.ts`, el parámetro `cred` de `planExtras`, y de la plantilla `opencode-apex.jsonc` las claves retiradas.

**Candidato que no toqué**: `detectSignals` (`core/advisor-signals.ts`) ya solo lo llaman las pruebas. Hay más funciones así; quitarlas obliga a rehacer esas pruebas.

## Pruebas

- Todos los archivos de `test:suites` y de `scripts/test-workbench.sh`, de 3 en 3 y cada uno con HOME, XDG_* y TMPDIR propios: **222 de 222 bien**. La rama base, medida igual antes de empezar: 220 de 220. En la pasada completa falló uno, `project-layers`, que usaba `plan.minSteps` como ejemplo de clave sin avisos; corregido el ejemplo, pasa. Los archivos tocados después de esa pasada (`autonomy`, `project-layers`) se repitieron sueltos.
- `bun install --frozen-lockfile`, `build-kdbx`, build, `typecheck`, `typecheck:client`, `check:install`, tipos de `gui/` y carga de `index.ts`: bien.

Nuevas: `test/autonomy.test.ts` (tabla entera, prioridades, capas, repositorio hostil, config vacía y de la 2.4.41, página, tour) y `test/retired-keys.test.ts`. Cambié cuatro existentes: `config-trust` y `project-layers` usaban claves ahora retiradas como ejemplo de clave normal; `extras` y `compat-host`, por el aviso que pasó a la carga y el parámetro retirado.

## Riesgos

- Quien tenga escrita una clave retirada verá una línea nueva en el log. Es el único cambio con una config de la 2.4.41, además de desaparecer el aviso falso de `extras.credentialUse`.
- La página de ajustes vuelve a leer la configuración completa en cada consulta (cada 4 s mientras está abierta), para enseñar lo mismo que cargaría el plugin.
- Si el general ya da a una función el valor X, elegir X en su fila no cuenta como cambio: para fijarlo hay que escribirlo en el archivo.

## No probado

- La página y la lista del terminal dentro de OpenCode real: compilan, pasan tipos y sus modelos tienen pruebas, pero nadie las ha visto dibujadas.
- El formulario del tour contra un servidor real.
- `test/browser.test.ts`, que el propio repositorio deja fuera, y `typecheck:host`, que el encargo no pide.
