# Informe: arreglos de la revisión, parte «puente, flags, CI y textos»

Rama `nube/arreglos-puente`, desde `feat/2.4.42` (`5eafe50`). Hallazgos: `git show origin/nube/revision:INFORME.md`.

**Resultado: los 21 hallazgos de esta parte están cerrados.** 20 se han arreglado aquí; R1 ya lo estaba en la rama base y solo se le ha añadido una prueba. Todas las pruebas pasan.

## Hallazgos

Las pruebas nuevas de P1 a P10 y F1 a F4 se ejecutaron también con el código anterior y allí fallan.

| Hallazgo | Estado | Qué se hizo | Prueba |
| --- | --- | --- | --- |
| **C1** | arreglado | La matriz copia también `test/fixtures/**/*.json` | `npm run typecheck:host` |
| **P1** | arreglado | Cada stream `callback.received` lleva en su cursor el último callback entregado y, al abrirse, pide los no leídos posteriores. No importa qué se reinicie ni qué stream vuelva antes | `bridge-replay` 1, 3 y 4; `bridge-e2e` 12 |
| **P2** | arreglado | Los callbacks no se descartan por ritmo: esperan y salen a uno por segundo, en orden | `bridge-replay` 2 y 3 |
| **P3** | arreglado | Las rondas de vigilancia no se solapan. Tras pasar a un proceso propio se vuelve a probar el daemon (1 min, luego cada vez menos, hasta 10) y se regresa a él | `bridge-link` |
| **P4** | arreglado | Si no se vio empezar el turno, se pregunta a OpenCode quién lo abrió, una vez por sesión | `bridge-replay` 5 |
| **P5** | arreglado | Solo esperan los eventos de la sesión que no responde, y comparten una consulta | `bridge-replay` 6 |
| **P6** | arreglado | La marca `truncated` se guarda por stream; también la lleva el primer evento tras reiniciar el daemon | `bridge-replay` 7 |
| **P7** | arreglado | `announce` incluye `name` | `bridge-replay` 1; `bridge-e2e` 12 |
| **P8** | arreglado (texto) | `apex_daemon stop` y la documentación dicen que el puente lo relanza en unos 10 s, y cómo dejarlo apagado | `endpoints-mcp` |
| **P9** | arreglado | Con un servidor `apex` propio no se arranca ni se vigila el daemon, tampoco la primera vez en la máquina | `endpoints-mcp` |
| **P10** | arreglado | Sin `mcp.reload`, o si falla, ya no cuenta como fallo del daemon. Sin él se avisa de que hay que reiniciar OpenCode | `bridge-link` |
| **F1** | arreglado | Un bloqueo entre procesos cubre estado y configuración, también en el aviso de `suggest` | `host-flags-write` (10 carreras de dos procesos reales) |
| **F2** | arreglado | Lo deshecho no se vuelve a escribir solo; `/apex-flags apply` sí lo repone. La tabla lo dice | `host-flags-write` |
| **F3** | arreglado | Los pasos y herramientas renuevan la marca de ocupada. Queda documentado el límite de 30 minutos sin actividad | `host-flags-off` |
| **F4** | arreglado | Solo cuenta el último bloque `experimental`. Comprobado con OpenCode 2.6.7: ignora el del otro archivo | `host-flags-write` |
| **F5** | arreglado | El hash que nadie leía se quitó del código y de la documentación | revisión y typecheck |
| **R1** | ya corregido en la base (`5b5fecb`) | Solo se añade una prueba que impide que vuelva | `retired-keys` |
| **R2** | arreglado | La descripción de `apex_callback_endpoint` habla de automatizaciones | `retired-keys` |
| **R3** | arreglado | Sección «nobody wakes up» reescrita: `delivered: []` es lo normal | lectura; `docs-links` |
| **R4** | arreglado | El servidor `apex` ya no se llama «stdio» | lectura |
| **R5** | arreglado | Fuera la palabra clave `dictation` | `retired-keys` |

El mismo fallo en sitios parecidos:

- El respaldo por proceso (`mcp/feed.ts`) perdía callbacks igual que P1. Usa ahora el mismo sistema.
- Textos con el mismo problema que R1 a R5: título de `events` en `docs/CONFIG.md`, comentario de `index.ts`, la habilidad `apex-automation` y la etiqueta `[event]` en `docs/ADVISOR.md`.

## Comprobaciones

| Comprobación | Resultado |
| --- | --- |
| `bun install --frozen-lockfile`, `build-kdbx`, build, `typecheck`, `typecheck:client`, `check:install` | bien |
| `typecheck:host` | bien con 2.6.0, 2.6.3 y 2.6.7 |
| Suites de `test:suites` y `test-workbench.sh`, de 3 en 3 y aisladas | **225 archivos, 225 bien, 0 fallos** |
| `scripts/bridge-e2e.ts` entera, OpenCode 2.6.7 real y aislado | **46 bien, 0 fallos** (43 anteriores y 3 nuevas) |

La e2e nueva mata el daemon y envía un callback antes de que vuelva nadie, otro con los eventos ya reconectados y los callbacks no, y otro al final. Llegaron los tres, una vez cada uno.

## Decisiones distintas de la propuesta

- **P1.** La revisión proponía repetir por stream y no avanzar sin destinatario. Guardar la posición en el cursor de cada stream logra lo mismo y evita repetir todo lo no leído en cada reinicio.
- **P4.** Tratar como propio todo fin de turno sin inicio visto callaría también el de una persona. Preguntar a OpenCode distingue los dos.
- **P5.** No se recuerdan los fallos de consulta: ya no frenan a nadie, y recordarlos haría perder el fin de turno siguiente.
- **P8.** Se corrigió el texto en vez de respetar la parada: un daemon parado deja las automatizaciones mudas sin aviso.

## Cambios que se notan

- **El `id` del evento `callback.received` es ahora el `messageID`.** OpenCode se salta los repetidos entre los últimos 100 que vio.
- **Un callback puede llegar dos veces** mientras no se lea: al actualizar desde la 2.4.41 o si se borra la carpeta del daemon. Está documentado.
- Una automatización nueva de callbacks recibe primero **todo lo no leído**. Antes solo le pasaba a la primera del proyecto.
- `/v1/state` incluye `bridge.callbackStreams`; lo usa la e2e.

## Riesgos y lo no probado

- P4: si OpenCode no responde o el mensaje no está entre los últimos 100, el evento se entrega (como mucho, un disparo de más). Si entra otro mensaje justo al acabar el turno, puede atribuirse mal ese único evento.
- F2: `undo` no cubre flags que apex aún no había escrito, por ejemplo los de una versión nueva de OpenCode. Está documentado.
- La vuelta al daemon tras el respaldo (P3), P4 y P10 se probaron con dobles, no con OpenCode real.
- No probado: Windows, macOS, discos de red, `--measure` y `test/browser.test.ts`, que el repo excluye. Las comprobaciones se hicieron con Node 22; la CI usa Node 24.
- Archivos compartidos con los otros dos trabajos: `CHANGELOG.md`, `package.json`, `events.ts`, `index.ts` (un comentario), `docs/CONFIG.md`, `docs/ADVISOR.md` y `core/settings-jsonc.ts` (solo exporta `withLock`). Puede haber conflictos pequeños al fusionar.

Pendiente de esta parte: nada.
