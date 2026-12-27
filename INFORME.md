# Informe: los textos para la persona, en el idioma de su OpenCode

Rama `nube/idioma`, desde `feat/2.4.42` (`3ce9ffc`).

## Qué se hizo

**1. Cómo se sabe el idioma** (mirado en los tipos de `@opencode/plugin` 2.6.7 y en el código abierto de OpenCode)

| Sitio | De dónde sale |
| --- | --- |
| Escritorio y Web | `App.Locale()`, y `App.LocaleChanged` cuando cambia |
| Terminal | `LC_ALL`, `LC_MESSAGES`, `LANG`. La interfaz de terminal de OpenCode está solo en inglés y no ofrece ningún idioma |
| Servidor | No lo sabe: ni en el contexto del plugin, ni en las peticiones, ni en la configuración |

- Cada ventana y cada terminal se lo dicen a apex con un método nuevo, `ui.language`, al abrirse, al cambiar de idioma o de sesión y cada minuto.
- Va en el espacio RPC `apex`, que está siempre. `apex-ui` necesita `modules.ui`, y los comandos existen sin él.
- El último idioma se guarda en `<estado>/apex-language.json`.
- La clave `language` (`en` o `es`, sin valor de serie, solo global o personal) lo fija a mano, también en las pantallas.

**2. Una sola pieza de textos.** `core/text/*-text.ts` tiene los del servidor, con `EN` y `ES`, leídos con `personSay`, que usa `gui/i18n.ts`. No se copió ninguna tabla. `test/person-text.test.ts` falla si falta una traducción o un hueco, o si aparece un texto suelto en respuestas, avisos, formularios o permisos.

**3. Dónde se aplica**
- Las descripciones de los 25 comandos y las respuestas de `/apex-*`, `/learn-*`, `/advisor-stats` y `/memory-sync`.
- Los avisos y los formularios: plan, aprendizaje, asesor, confianza en repositorios, recorrido y atajo de llamada.
- Las credenciales, con el aviso y la página del teléfono, y los permisos de lectura en voz alta y de descarga de modelos.
- Los motivos que se ven en la página de ajustes.

**4. Lo que lee un modelo sigue en inglés.** Fuera de un comando, aviso o formulario el idioma es siempre inglés. Cuando un resultado tiene dos lectores, se escribe dos veces.

**5. Llamada de voz.** `voice.call.instructions`, `silenceSeconds` y `workMinutes` cuentan solo desde la configuración global o personal, con prueba, documentación y CHANGELOG.

Documentación: `docs/LANGUAGE.md` (nueva), `CONFIG.md`, `SETTINGS.md`, `README.md` de docs, `AGENTS.md`, `UI-REVIEW.md` y CHANGELOG 2.4.42.

## Resultados

Sobre el código final de la rama:

| Comprobación | Resultado |
| --- | --- |
| `bun install --frozen-lockfile`, `build-kdbx`, build | bien |
| `typecheck`, `typecheck:client`, `check:install`, `typecheck:host` | bien |
| `tsc -p gui` | bien |
| Todos los archivos de `test:suites` y `test-workbench.sh`, de 3 en 3 y aislados | **233 de 233** (231 de antes y 2 nuevos) |
| `scripts/bridge-e2e.ts` entera, con OpenCode 2.6.7 real | **46 bien, 0 fallos** |
| Idioma con OpenCode 2.6.7 real (guion suelto, no está en el repo) | bien: al avisar una ventana en español cambian las descripciones, ocho comandos responden en español, y al usar otra en inglés la lista vuelve al inglés |

Antes de empezar, las 231 pruebas de la rama base pasaban: no había fallos de otros trabajos. Las 7 que fallaron por el camino comprobaban textos o listas cambiados aquí y se ajustaron (seis pruebas, y un escape de más en la página del teléfono, que era mío).

## Decisiones

- **Varias ventanas en idiomas distintos.** Una respuesta va en el idioma de la ventana que muestra esa sesión; si hay varias, la que se usó la última. La lista de comandos sigue a la última ventana usada, porque OpenCode tiene una sola lista para todas.
- **«Última usada» se mide con el reloj del servidor**, porque una ventana puede estar en otro equipo con otra hora.
- **Antes del primer aviso de una ventana, inglés**, como hasta ahora. No se usa el `LANG` del servidor: puede no ser el de la persona.
- **Lo ya guardado en inglés** (estado de Hex, sincronización, motivos de la configuración) se traduce al mostrarlo, así cambia con el idioma. La prueba avisa si esas frases cambian en el código.
- **`/apex-tour`** lo cuenta el agente: su guion sigue en inglés y le dice que hable en español si la interfaz está en español.

## Riesgos

- Algunas respuestas en inglés cambian un poco (`3 plans` en vez de `3 plan(s)`). Un script que las lea lo notaría.
- Un repositorio que ponía los tres ajustes de la llamada deja de tener efecto; `/apex-config` lo dice.
- `gui/` cambia, así que Desktop pedirá aprobar otra vez el plugin.
- Tocado de las llamadas: en `gui/call.ts`, solo cómo se entera del cambio de idioma; y las tres claves en `core/config.ts`.

## Se queda en inglés

- El motivo de un permiso cuando dos sesiones chocan: lo leen la persona y el agente en el mismo campo.
- El archivo del plan (`apex_plan_show`), que también lee el modelo.
- La evidencia de las propuestas del banco de trabajo, salvo las de Hex.
- Las vistas del plan y del banco de trabajo dentro de la conversación (`mcp/*-app.ts`).
- Los mensajes de `bin/apex-call` y de su lanzador.
- Los errores que vienen de git, del sistema o de un proveedor.

## No probado

- La aplicación Desktop y la terminal reales: solo tipos, compilación y pruebas. Lo que envían sí se probó contra un servidor real.
- El móvil: la página de credenciales se probó con peticiones, no en un teléfono.
- Que otra persona hispanohablante lea los textos.
