# Informe: filtro previo del ajuste de Hex

Rama `nube/hex-filtro`, desde `feat/2.4.42`. Está hecho todo lo pedido, pero **el filtro no llega al listón de errores cazados**.

## Resultado de la medida reservada

207 frases inventadas, apartadas y subidas antes de escribir el filtro (commit `971b902`), medidas una sola vez con el filtro terminado (commit `d7b9240`).
Después no se tocó el filtro.

| | Filtro solo | Filtro y modelo pequeño (de serie) | Listón |
| --- | --- | --- | --- |
| Errores sin sentido cazados | **62,9 %** (44 de 70) | **60,0 %** (42 de 70) | 80 % o más: **no llega** |
| Frases correctas enviadas de más | **29,4 %** (30 de 102) | **2,0 %** (2 de 102) | 25 % o menos: solo llega con el modelo |
| Errores que sí tienen sentido cazados | 14,3 % (5 de 35) | 0 % (0 de 35) | sin listón |
| Audio ahorrado frente a enviar todo | 60,4 % | 79,9 % | sin listón |
| Audio ahorrado, contando el mínimo de 10 s | 61,7 % | 78,8 % | sin listón |

En las frases usadas para ajustar, el filtro solo caza el 85,7 % y el 79,6 %, con un 7,8 % y un 28,1 % de frases buenas enviadas.
La diferencia con la parte reservada dice que está sobreajustado a ellas. No se han abierto las frases reservadas para ver por qué falla.

El modelo pequeño acierta casi siempre al descartar frases buenas. Lo que falta es que el filtro dude de más errores.

## Qué se hizo

- **Filtro en el equipo** (`core/hex-filter.ts`): código, sin red, unos 3,5 ms por dictado. Da puntos y motivos.
- **Léxico** (`core/hex-lexicon.bin`, 458 KB, dentro del paquete): formas del español de lorenbrichter/Words (CC0) y recuentos de uso de Tatoeba
  (CC BY 2.0 FR, con atribución en `core/hex-lexicon.LICENSE.md`). No descarga nada al usarlo.
- **Modelo pequeño** (el agente oculto `apex-hex`): lee solo el texto dudoso, con los secretos ocultos, hasta 10 por llamada y 3 llamadas por pasada.
- **Recorte de audio** (`core/hex-cut.ts`): solo por pausas reales y si ahorra 3 s o más. Si lo que vuelve no encaja con las palabras de alrededor, va el dictado entero.
- **Muestra al azar** del 5 %, sorteada una vez por dictado.
- **Claves nuevas**: `hexTuning.filter` (`doubtful` o `all`), `hexTuning.filterModel` y `hexTuning.samplePercent`, con textos en inglés y español.
- `/apex-hex status`, `docs/HEX.md` (privacidad incluida), `docs/CONFIG.md`, `SECURITY.md`, la skill de configuración y `CHANGELOG.md`.

## Pruebas

- 216 archivos de `test:suites` y `test-workbench.sh`, de 3 en 3 y cada uno con sus carpetas: 216 pasan, 0 fallan.
- Build, `typecheck`, `typecheck:client` y `check:install`: pasan. Tras un último arreglo pequeño en `core/hex-sift.ts` se repitieron las pruebas de Hex y `typecheck`.
- Nuevas: `test/hex-filter.test.ts` y `test/hex-sift.test.ts`. Las de antes pasan sin cambiar sus comprobaciones, con `filter: "all"`.
- Se usó Node 22, no el 24 que pide `AGENTS.md`.

## Decisiones

- **El filtro queda de serie, como pedía el encargo**, aunque no llegue al listón. Con `"filter": "all"` se vuelve a enviar todo.
- Con el modelo encendido, el filtro pregunta desde una duda algo menor (0,55 en vez de 0,65). Se eligió con las frases de desarrollo.
- Si el modelo no contesta en tres pasadas, decide el filtro solo. Si no hay redacción de secretos, al modelo no le llega ninguna frase.
- Los dictados que no se envían siguen protegiendo: una palabra dicha de verdad en ellos no se sustituye.
- La tasa de error semanal y el deshacer automático cuentan también los no enviados. Sin eso, encender el filtro parecería un empeoramiento y desharía cambios buenos.
- Los dictados con un término aprendido sin supervisión en los últimos 14 días se envían siempre, para ver si hizo daño.

## Riesgos

- **Privacidad:** quien ya tenga el módulo encendido pasará a enviar frases dudosas a `hexTuning.model`. Antes solo iban pares de palabras. Se apaga con `"filterModel": false`.
- Un error que el filtro no ve lo pasará por alto casi siempre. Solo la muestra al azar puede cazarlo, así que Hex aprenderá más despacio que con `all`.
- Muchas dependencias hacen dudar más: con 184 nombres añadidos, las frases buenas dudosas subieron unos 7 puntos en desarrollo.
- El filtro solo conoce español e inglés.

## Lo no probado

- Hex, OpenCode y un transcriptor de verdad, y grabaciones reales. El recorte se probó con audio sintético.
- Errores reales de un modelo de voz: todas las frases son inventadas por un modelo.
- El modelo pequeño se midió una vez, fuera de OpenCode, leyendo todas las preguntas en una misma sesión. Otro modelo puede dar otro resultado.

## Siguiente paso posible

Hacer que el modelo lea más textos, incluso todos, porque casi no se equivoca con las frases buenas. Cazaría más, a cambio de enviarle más texto privado.
Haría falta un conjunto reservado nuevo: este ya está gastado.
