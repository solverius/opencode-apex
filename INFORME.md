# Informe: revisión y arreglos de las llamadas desde el escritorio

Rama `nube/revision2`, desde `origin/feat/2.4.42` (`c6be59d`). Encargo: probar y revisar lo nuevo de la última unión (la app de escritorio hace la llamada con un ayudante local) y arreglar lo que falle.

## ¿Lo publicaría?

**Tal como estaba (`c6be59d`), no.** Un servidor ajeno podía hacer que la app creara en tu equipo una sesión con todos los permisos, y un «sí» podía contar para un permiso que no estaba a la vista.

**Con esta rama, sí, con dos condiciones:** que decidas el punto 1 de «Decisiones tuyas» y que hagas la prueba manual con la app, el micrófono y los altavoces reales ([pasos](docs/WORKBENCH.md#manual-check-of-the-desktop-call)). Eso no se puede probar en la nube.

## Hallazgos (todos arreglados)

Cada uno tiene una prueba que falla en `c6be59d` y pasa ahora, salvo donde se dice. Pruebas: **S** = `test/call-review-server.test.ts`, **A** = `test/call-review-app.test.ts`, **Y** = `test/call-yes-helper.test.ts`, **W** = `test/call-window.test.ts`.

| # | Gravedad | Archivo | Qué pasaba (repro) | Arreglo | Prueba |
| --- | --- | --- | --- | --- | --- |
| 1 | Crítica | `gui/call-relay-policy.ts`, `gui/call-desktop.ts` | La app miraba la ruta pero no el contenido de lo que otro servidor le pedía: `POST /api/session` con `permissions: allow *` y luego un prompt daba una sesión sin límites en tu equipo. También pasaban archivos adjuntos en un prompt y un cambio de agente | La app rehace cada petición solo con los campos necesarios. Crear sesiones queda prohibido (nada lo usaba). El agente solo cambia si el mayordomo es de este equipo y la persona lo nombró | A |
| 2 | Alta | `core/wb-voice-call-rpc.ts` | En una llamada de la app todo permiso contaba como «a la vista», porque la app sincroniza siempre: un «sí» sobre las primeras palabras autorizaba algo no oído ni visto | Cuenta como visto solo si la ventana muestra la sesión que lo pide | Y |
| 3 | Alta | `gui/call-desktop.ts` | Un servidor ajeno decía «mi servidor de voz no necesita clave» y recibía la del llavero del sistema | El llavero solo se lee para un servidor de este equipo | A |
| 4 | Alta | `core/voice-call-remote.ts`, `gui/call-desktop.ts` | Si se perdía una respuesta entre app y servidor, la petición se hacía dos veces y se perdía lo que el servidor decía en ella (la pregunta, el resultado o el «cuelga») | Cada envío lleva número: se repite igual, se aplica una vez y recibe la misma respuesta | S, Y |
| 5 | Alta | `gui/call-desktop.ts`, `daemon/call-helper.ts` | El ayudante quedaba con el micrófono abierto si se colgaba mientras conectaba, si el servidor se reiniciaba o si se colgaba desde otra ventana | Los tres casos cierran el ayudante; si el servidor se fue, se dice | A, S |
| 6 | Alta | `core/wb-voice-call-rpc.ts` | Dos ventanas a la vez creaban dos llamadas mezcladas, y una ventana podía colgar o hablar en la llamada de otra | Cada llamada tiene identificador; la segunda se rechaza | S |
| 7 | Alta | `core/wb-voice-call-rpc.ts`, `core/voice-call-federation.ts` | El mayordomo nunca llegaba a las sesiones de otros servidores: el mensaje iba al suyo con un id desconocido. Tampoco veía sus permisos, por mirar en otra carpeta | Se envía por la app, y los permisos se buscan en la carpeta de la sesión | S, e2e |
| 8 | Media | `core/voice-call-extras.ts` | «Procede» valía por nombrar al agente `pro`, y «rebuild», al agente `build` | Nombre entero y dicho como agente («cambia el agente a…») | S |
| 9 | Media | `core/voice-call-butler.ts` | Una automatización de palabras inofensivas se creaba sin revisión ni sí, incluso en un paso que nadie pidió en voz alta | Siempre pasa por la revisión, que ve cada cuánto se repite; nunca sale de un paso sin voz | S, e2e |
| 10 | Media | `core/voice-call-federation.ts`, `core/voice/butler.ts` | Títulos, ids y permisos de otro servidor podían abrir líneas falsas (`[person] sí`) en lo que lee el mayordomo | Una sola línea sin corchetes, ids comprobados, y la nota del mayordomo dice que son datos | S |
| 11 | Media | `gui/call-desktop.ts` | Otro servidor recibía las direcciones de todos tus servidores | Recibe solo sus nombres | A, W |
| 12 | Media | `gui/call-desktop.ts` | Otro servidor podía dirigir el ayudante a servicios de tu `localhost`, elegir una fuente que graba lo que suena, o nombrar cualquier carpeta de otro servidor | Solo `wss` fuera de `localhost`; la fuente de otra máquina se ignora; solo carpetas que su servidor haya nombrado | A |
| 13 | Media | `gui/call.ts` | El archivo del ayudante se ejecutaba aunque no se hubiera podido escribir, con lo que hubiera en su sitio; las versiones viejas se quedaban | Se compara con el original antes de cada llamada y, si no coincide, no se ejecuta; las viejas se borran | W |
| 14 | Media | `daemon/call-helper.ts` | Dos llamadas en el mismo equipo (a servidores distintos) abrían dos micrófonos | Una por equipo | A |
| 15 | Media | `daemon/call-helper-main.ts`, `gui/call-desktop.ts` | El ayudante se mataba de golpe y dejaba cargada la cancelación de eco del sistema | Se le pide cerrar y solo se mata si no lo hace | A |
| 16 | Media | `gui/call-desktop.ts` | El temporizador de colgar mataba la llamada siguiente si se empezaba enseguida | El temporizador es de una sola llamada | A |
| 17 | Media | `core/wb-voice-call-rpc.ts` | Si moría la ventana de la llamada y otra la miraba, la llamada no acababa nunca | Solo cuenta la ventana que la lleva | S |
| 18 | Media | `gui/call.ts` | `crossServer` lo decidía solo el servidor al que se llama, también uno ajeno | El apagado del apex local vale para todos | W |
| 19 | Baja | `gui/call.ts` | Tras una llamada propia, una recogida del atajo no se podía colgar; dos pulsaciones rápidas dejaban el botón sin efecto; con confirmación, el saludo ignoraba su ajuste | Corregido | W |
| 20 | Baja | `core/wb-voice-call-rpc.ts` | Las palabras corregidas por una sesión iban al daemon y no a la llamada de la app | Van a la llamada en curso | S |
| 21 | Baja | `gui/call-text.ts` | Los errores de configuración del modelo de voz y el de versión de Node salían en inglés | En el catálogo EN y ES | sin prueba propia |
| 22 | Baja | `gui/call-desktop.ts` | Colgar durante el paso a otro mayordomo podía llamar al otro igualmente | Colgar anula el paso. En `c6be59d` no llegó a reproducirse: arreglo por lectura del código | A |
| 23 | Baja | `docs/WORKBENCH.md`, `gui/plugin.toml` | Afirmaciones falsas: el uso del llavero, las acciones del mayordomo, «hasta un sí» para toda automatización | Corregidas | `docs-*` |

Revisado y sin fallo: la clave real no aparece en argumentos, respuestas ni en lo que escribe el ayudante; un permiso de otro servidor nunca se responde de palabra; las frases dudosas o con condición no valen como sí.

## Decisiones tuyas (no las he tomado)

1. **`voice.call.crossServer` viene encendido.** Con él, el mayordomo de **cualquier** servidor al que llames puede leer las sesiones de los otros, el tuyo incluido, y mandarles mensajes. Los permisos de cada sesión siguen valiendo, pero una sesión que lo permite todo haría lo que le pidan. Mi consejo: que venga encendido solo para el mayordomo de este equipo y haya que permitirlo para los demás. Hoy se corta apagándolo en el apex local.
2. **«Estoy en la misma máquina» lo dice la app** y el servidor no puede comprobarlo: quien tenga la contraseña del servidor puede pedir así la clave de voz entera. Esa persona ya puede leer los archivos del servidor; lo he documentado y no lo he cambiado.

## Resultados

| Comprobación | `c6be59d` | Esta rama |
| --- | --- | --- |
| `bun install`, `build-kdbx`, build, typecheck, typecheck:client, check:install | bien | bien |
| Todas las suites, de 3 en 3 y aisladas | 242 de 242 | 245 de 245 |
| `npm run typecheck:host` (2.6.0, 2.6.3 y 2.6.7) | bien | bien |
| `scripts/bridge-e2e.ts` entera, con OpenCode 2.6.7 real | 46 bien, 0 fallos | 48 bien, 0 fallos |
| `scripts/desktop-call-e2e.ts` entera, con dos OpenCode 2.6.7 reales | 20 bien, 0 fallos | 28 bien, 0 fallos (8 comprobaciones nuevas) |
| Pruebas nuevas S, A e Y | 19, 30 y 11 fallos | 0 fallos (27, 39 y 37 comprobaciones) |

- La primera pasada completa dio 244 de 245: `call-yes-helper` fallaba a veces porque la prueba adelantaba 65 s el reloj de golpe y el servidor daba la ventana por muerta. No se autorizó nada en ese fallo. Corregida la prueba, pasó 10 de 10 repeticiones con carga, y la pasada completa se repitió entera: 245 de 245.
- `bridge-e2e` hace más o menos comprobaciones según los reinicios que necesita, de ahí 46 y 48.
- El e2e del escritorio cubre ahora al mayordomo: manda trabajo a una sesión real de otro servidor, crea una automatización real tras el sí y cambia el agente nombrado.
- Cambié dos pruebas anteriores que fijaban lo inseguro: `call-relay-policy` (permitía crear sesiones) y `call-window` (esperaba las direcciones de los servidores).

## Riesgos y límites

- Si el sistema mata el ayudante de golpe, la cancelación de eco queda cargada hasta la siguiente llamada, que la limpia.
- «A la vista» quiere decir que la ventana muestra esa sesión; la app no dice si está minimizada.
- El aviso de «sesión terminada» tras reiniciar OpenCode solo llega si el servidor vuelve en la misma dirección. Está documentado, no arreglado.
- El cambio de agente reconoce la palabra «agente», «modo» o «cambia» en siete idiomas; en otros, el mayordomo pedirá que se diga de otra forma.
- App y servidor deben llevar las dos esta versión de la 2.4.42.

## Lo no probado

- La ventana real de la app, micrófono, altavoces y cancelación de eco reales: todo con audio falso.
- Servidores de voz reales (OpenAI Realtime y GPT-Live), sus claves temporales y un mayordomo con un modelo real.
- El cierre real de la app a mitad de llamada: se probó cerrando la entrada, la salida y con señales al proceso.
- Windows y macOS (el audio es solo de Linux).
