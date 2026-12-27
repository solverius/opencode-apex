# Informe: el mayordomo atiende los dos modos, con acciones distintas en cada uno

Rama `nube/alcances`, desde `feat/2.4.42`.

## Qué se hizo

**Siempre contesta el mayordomo; el modo dice de qué se ocupa.**

| `voice.call.mode` | En la ventana | Qué es |
| --- | --- | --- |
| `butler` (de serie) | Global | todas las sesiones, como hasta ahora |
| `session` | Sesión | el mayordomo, solo para la sesión en pantalla al llamar y sus subsesiones |
| `direct` | no sale | sin mayordomo, la voz habla directa con la sesión. `brain.enabled: false` de la 2.4.41 pasa a ser esto |

- **Las listas se aplican en el código.** `core/voice/call-scopes.ts` tiene las dos, cada acción con su motivo. En modo sesión, una acción fuera de la lista, o que nombre otra sesión, no se hace: el mayordomo recibe por qué y apex pregunta «¿Paso a global?». La nota técnica se escribe con esas listas, así que solo enseña las del modo en que está.
- **Cambiar de alcance sin colgar.** «Pasa a global» y «quédate en esta sesión» (y en inglés) los entiende el código, sin llamar al modelo. Con otras palabras apex pregunta, y solo vale un sí claro a esa pregunta. También con el selector de la ventana. El cambio se confirma en una frase, y el mayordomo y su conversación siguen siendo los mismos.
- **Otra sesión en pantalla.** La llamada no salta. Cuando la persona vuelve a hablar, tras contestarle, pregunta una vez «¿Seguimos con …?».
- **Ventana.** Selector «Sesión | Global» antes y durante la llamada, menú «Esta sesión» y «Mayordomo de …», y saludos nuevos en español e inglés. Un título largo o que no es un nombre se dice «en esta sesión».
- **Servidor sin apex, modo sesión.** Atiende el mayordomo local a través de la app, con los permisos en pantalla. `helper-session.ts` queda solo para `direct`.
- **Listas propias.** `voice.call.butler.actions.session` y `.global`, vacías de serie: `"nombre"` añade y `"-nombre"` quita. Solo cuentan desde la configuración global o personal.
- Textos EN y ES, `docs/WORKBENCH.md` (apartado «Session and Global»), `docs/CONFIG.md` regenerado y CHANGELOG 2.4.42.

## Llamadas al modelo por caso

Modelo simulado, el mismo antes y después, sin contar la apertura (siempre una). Cada cifra es «llamadas al mayordomo + encargos a una sesión».

| Lo que se dice | Antes, sesión (hoy `direct`) | Antes, mayordomo | Ahora, Sesión | Ahora, Global |
| --- | --- | --- | --- | --- |
| Un encargo claro | 0 + 1 | 1 + 1 | **1 + 1** | 1 + 1 |
| ¿Cómo va? | 0 + 1 | 2 + 0 | 2 + 0 | 2 + 0 |
| Para | 0 + 1 | 1 + 0 | 1 + 0 | 1 + 0 |
| Cambiar de modelo | no podía | 3 + 0 | 3 + 0 | 3 + 0 |
| Sí a un permiso | 0 + 0 | 1 + 0 | 1 + 0 | 1 + 0 |
| Colgar | 0 + 1 | 0 + 0 | 0 + 0 | 0 + 0 |
| «Pasa a global» | no existía | no existía | 0 + 0 | 0 + 0 |
| «Pasa a global y que pagos…» | no existía | no existía | 1 + 1 | 1 + 1 |
| Algo de otra sesión | no podía | 1 + 1 | 2 + 1, con el sí por medio | 1 + 1 |

- **Un encargo claro en modo sesión cuesta una llamada más que el modo sesión de antes**, la del mayordomo, y las mismas que el mayordomo de antes. Es el precio de que siempre conteste él; `direct` conserva las cero.
- La columna «Antes, sesión» sale de leer el código (cada frase era un mensaje a la sesión); las otras tres están medidas.
- Primer mensaje al mayordomo en esa medida: 3814 caracteres antes, 3582 en Sesión y 4227 en Global. En Sesión tampoco se piden las listas de sesiones ni de proyectos.

## Resultados

| Comprobación | Resultado |
| --- | --- |
| `bun install`, `build-kdbx`, build, typecheck, typecheck:client, check:install, carga de `index.ts` | bien |
| `npm run typecheck:host` (2.6.0, 2.6.3 y 2.6.7) | bien |
| Pruebas, de 3 en 3 y aisladas | 243 archivos, 243 bien, sobre el código final |
| `scripts/desktop-call-e2e.ts` entera, con dos OpenCode 2.6.7 reales | 38 bien, 0 fallos |
| `scripts/bridge-e2e.ts` entera, con OpenCode 2.6.7 real | 46 bien, 0 fallos; pasada antes del último arreglo, que solo toca el mayordomo |

- **Pruebas nuevas:** `test/call-scopes.test.ts` (163 comprobaciones: cada acción en cada modo, intentos de salirse, cambio a media llamada, subsesiones, sin apex, `direct` y configuración antigua) y `test/call-scopes-rules.test.ts`, que repite en modo sesión las cinco baterías del sí hablado, la lectura de permisos y `crossServer`.
- El e2e del escritorio tiene ahora un caso de cada modo, con un cambio de alcance a media llamada entre sesiones reales.
- Las pruebas que cubrían el modo sesión sin mayordomo cubren ahora `direct`: se les cambió el modo, no lo que exigen.

## Decisiones

- **Tres acciones más en la lista de Sesión** que las de la tabla del encargo: `models` (sin ella no se puede poner un modelo por su nombre), `watch` sobre su propia sesión (para avisar cuando acabe) y `confirm` (el sí a una orden retenida).
- **Añadir una acción a Sesión no levanta el límite:** sigue sin poder nombrar otra sesión.
- **Con otra sesión en pantalla, el encargo va a la sesión de la llamada** y la pregunta llega después. Preguntar antes habría retrasado cada encargo.
- **«Quédate en esta sesión» con otra en pantalla** pregunta cuál, porque «esta» puede ser cualquiera de las dos.
- **Sesión en un servidor sin apex, con `crossServer: false`:** no hay llamada y la ventana dice por qué. Antes sí funcionaba, por el camino directo; `direct` lo conserva.
- **Al quedarse en una sesión**, los permisos de las otras quedan en pantalla y se sueltan las órdenes retenidas. El trabajo ya mandado sigue y su resultado se dice.
- Con `direct` en la configuración no se enseña el selector, porque lo desharía.

## Riesgos

- El código controla qué hace el mayordomo, no lo que escribe. Si en modo sesión redacta para su sesión un encargo sobre otro proyecto, le llega a esa sesión, con sus propios permisos.
- Que ofrezca global en vez de mandar a su sesión algo de fuera depende del modelo cuando no intenta ninguna acción prohibida.
- Las frases para cambiar de alcance se entienden por código solo en español e inglés; en otros idiomas hace falta el sí.
- `voice.call.mode: "session"` cambia de significado para quien lo hubiera puesto a mano probando la 2.4.42 sin publicar.

## Sin probar

- La ventana real de la app, con micrófono y altavoces: el selector durante la llamada y los saludos se probaron con una ventana simulada. Los pasos a mano están en `docs/WORKBENCH.md`.
- Un modelo de verdad como mayordomo en modo sesión: cuánto acierta al distinguir lo de dentro y lo de fuera, y el tiempo real de cada vuelta.
- La pregunta «¿Seguimos con …?» entre dos servidores reales.
