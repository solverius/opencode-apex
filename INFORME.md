# Informe: arreglos de la revisión, parte «llamadas» (V1 a V12)

Rama `nube/arreglos-llamadas`, desde `origin/feat/2.4.42` (`5eafe50`). Los doce hallazgos eran reales y están arreglados. `typecheck:host` sigue fallando, solo por C1, que es de otro trabajo.

## 1. Hallazgos

| Hallazgo | Arreglado | Prueba que lo cubre |
| --- | --- | --- |
| V1. Frases que no son un sí | sí | `wb-voice-yes` (915 comprobaciones: síes y noes reales en siete idiomas, con todas las frases del informe) |
| V2. Dos permisos a la vez | sí | `wb-voice-answer`: «V2 and V3, mode butler», «mode session» y «all together» |
| V3. El sí a A concede B | sí | las mismas, y «a question still behind another sound was not heard» |
| V4. La lectura breve calla pasos | sí | `wb-voice-permission-read`: «V4» |
| V5. Riesgo evaluado sobre texto cortado | sí | `wb-voice-permission-read`: «V5» |
| V6. Corte no detectado tras `response.done` | sí | `wb-voice-answer`: «V6 and V7» |
| V7. La repetición pierde sus datos | sí | la misma |
| V8. Cuenta lo dicho antes de la pregunta | sí | `wb-voice-answer`: «V8 and V3» y «mode session» |
| V9. El modo `session` pierde permisos y peticiones | sí | `wb-voice-answer`: «V2, V3, V8 and V9, mode session» |
| V10. Un repositorio fija `permissionReading` | sí | `wb-voice-permission-read`: «V10» |
| V11. Permisos ordinarios sin lectura ni redacción | sí | `wb-voice-answer`: «V11» |
| V12. Comentarios de cabecera falsos | sí | solo texto, sin prueba |

Las pruebas se escribieron antes del arreglo y fallaban. Con el código anterior, 104 frases de la lista de «nunca un sí» daban `yes`, y el sí a A concedía B.

## 2. Qué cambia

- **El sí (V1).** Vale solo si la frase entera se compone de síes y cortesías. Cualquier resto vuelve a preguntar. «Puedes», «you can», «pode», «dai» o «fine» no bastan solos.
- **A qué responde (V2, V3, V6 a V9).** El daemon anota cuándo suena cada pregunta y entrega aparte las palabras que la siguen, con el identificador de esa pregunta y si se oyó lo esencial. Es distinto de lo propuesto (activar el pendiente cuando el daemon avise): así no hay dos relojes que cuadrar y sirve igual para V8.
- **De una en una.** Primero los permisos peligrosos. El siguiente espera a que el abierto se resuelva o pase su minuto. El que cede el turno sin respuesta se pregunta una vez más. Si un permiso ya se respondió en la pantalla, la llamada lo sabe y las peticiones normales llegan a la sesión.
- **La lectura (V4, V5).** Nombra el primer paso y cada paso o archivo peligroso, y dice cuántos más hay. El riesgo se busca en el texto completo. Son delicados también los comandos de varios pasos que no solo leen y los de más de 500 caracteres.
- **El mayordomo (V11).** apex redacta siempre la pregunta de un permiso. El mayordomo recibe la petición redactada, sin una llamada extra al modelo.

## 3. El mismo fallo en sitios parecidos

Todos corregidos y con prueba:

- **Órdenes retenidas:** un sí podía soltar una orden cuando la última pregunta era otra, y dos órdenes a la vez compartían el sí. Ahora siguen las mismas reglas.
- **«sí, нет» y «sí, не надо» daban `yes`:** en «sí, …» se borraba todo lo escrito en cirílico que viniera detrás.
- **Pasado un minuto, el modo `butler` rechazaba para siempre** el sí a ese permiso. Ahora vuelve a preguntar.
- **Un error al leer la lista de permisos** parecía una lista vacía, es decir, todo resuelto.
- **El asesor** veía solo 600 caracteres de la orden que revisaba. Ahora, hasta 4200, y se le dice si falta algo.
- **`risksOf`** solo miraba los primeros 4000 caracteres. Ahora, 200 000.

## 4. Resultados

| Comprobación | Resultado |
| --- | --- |
| `bun install --frozen-lockfile`, `build-kdbx`, build | bien |
| `typecheck`, `typecheck:client`, `check:install`, carga de `index.ts` | bien |
| Suites de `test:suites` y `scripts/test-workbench.sh` | **227 archivos, 227 bien, 0 fallos** |
| `npm run typecheck:host` | **falla** con 2.6.0, 2.6.3 y 2.6.7, solo por C1 (`test/fixtures/voice-vocab/data.json` no se copia) |
| Lo mismo con una copia temporal del script que sí copia ese JSON | bien con las tres versiones |

- Suites de 3 en 3, cada una con HOME, XDG_* y TMPDIR propios, con Bun 1.4.5 y Node 22 (la CI usa Node 24).
- Durante la batería se acortó una ayuda de `core/settings-schema.ts` y se regeneró `docs/CONFIG.md`. Después se repitieron las 9 suites de ajustes y documentación afectadas y los dos typecheck: bien.

**Pruebas existentes que cambian:** «hazlo para mañana» ya no es un sí; «mmm», «eh», «hmm» y «ça va» pasan de `unknown` a `unsure`; `risksOf` ya lee el final de un texto largo; y se quitaron las respuestas simuladas del mayordomo a permisos, porque ya no se le pide redactarlos.

## 5. Archivos compartidos con los otros trabajos

Se tocaron `core/config.ts` (una línea en `SENSITIVE_CONFIG_PATHS` y un comentario), `core/settings-schema.ts`, `gui/settings-text.ts`, `docs/CONFIG.md`, `docs/WORKBENCH.md` y `CHANGELOG.md`, solo en textos de llamadas. Si `docs/CONFIG.md` da conflicto, basta con `bun scripts/docs-config.ts --write`.

## 6. Decisiones pendientes

- **`voice.call.instructions`, `silenceSeconds` y `workMinutes` los puede fijar un repositorio.** El primero influye en lo que dice la voz y los otros en cuánto gasta una llamada olvidada. No se cambiaron porque ya existían en la 2.4.41 y una config de proyecto dejaría de funcionar. Recomiendo hacerlos solo globales y decirlo en el CHANGELOG.

## 7. Riesgos y lo no probado

- **Más repreguntas.** Un sí con algo que no está en las listas («sí, hazlo tú», «sí, bórralo») vuelve a preguntar. Se amplía en `core/voice/consent.ts`.
- **La lista de peligros es una red con agujeros.** Un comando disfrazado a propósito puede no nombrarse como peligroso.
- **Con la ventana de la llamada abierta**, un sí sobre las primeras palabras de un permiso cuenta, como antes: la petición está en la pantalla.
- **Órdenes retenidas:** el mayordomo aún redacta esa pregunta. apex comprueba que se oyó, no que describa bien la orden.
- **Lo oído se estima** por proporción entre texto y audio, con un tope de 20 caracteres por segundo.
- **Modo `session`:** si una petición y la respuesta a un permiso llegan en la misma entrega, se atiende la respuesta y la petición hay que repetirla.
- **No probado:** audio, micrófono y servidores de voz reales, GPT-Live real (solo simulado), modelos reales de mayordomo, OpenCode real, la ventana de Desktop, y `scripts/bridge-e2e.ts`.
