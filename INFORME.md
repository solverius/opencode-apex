# Informe: sacar de apex el ajuste automático de Hex

Rama `nube/sin-hex`, desde `feat/2.4.42`. El código retirado sigue en `archivo/hex-tuning`, sin tocar.

## Qué se hizo

**Hex, retirado entero.** Módulo, `/apex-hex`, agente oculto `apex-hex`, filtro y su léxico, tipo de propuesta `hex`, fila de la tabla de autonomía, ajustes, textos EN y ES, scripts, pruebas, fixtures, `docs/HEX.md` y las menciones en README, SECURITY, WORKBENCH, AUTONOMY, CONFIG y habilidades. La plantilla no lo nombraba.

- También salió lo que solo usaba Hex: el cuerpo y la ruta de transcripción de `core/voice/speech.ts`, el registro de adaptadores de propuestas y los modelos de transcripción en `voice.models`, que ahora lista solo los de lectura.
- **Claves retiradas:** `modules.hexTuning` y `hexTuning` se aceptan con cualquier contenido de objeto, no hacen nada y dan un solo aviso por proceso. El aviso dice que las palabras siguen en Hex, la ruta exacta del estado guardado y que se puede borrar. apex no lo lee ni lo toca.
- **Vocabulario de las llamadas:** se queda igual. Lo que compartía con Hex está en `core/voice/words.ts` y `core/voice/known-terms.ts`, con sus pruebas.
- **CHANGELOG 2.4.42:** entrada en «Removed» (la sección «Retirado») y fuera el anuncio del filtro.

**`voice.call.crossServer`, tres valores.** Manda el apex local:

| En el apex local | Mayordomo del servidor `local` | Mayordomo de otro servidor |
| --- | --- | --- |
| sin escribir (de serie) | ve y manda a las sesiones de los demás | solo a las suyas |
| `true` | sí | sí, salvo que su servidor diga `false` |
| `false` | no | no |

- Que otro servidor diga `true` no sirve, y si el apex local no contesta, a los otros mayordomos se les niega.
- La ventana lo decide según el mayordomo al que se llama (antes miraba el servidor en pantalla), rechaza las peticiones y se lo dice al servidor, que tampoco lo intenta.
- En la página de ajustes es una lista: sin fijar, sí, no. Un interruptor habría enseñado «sin escribir» como apagado.

## Líneas

98 archivos: **5838 líneas quitadas** y 338 añadidas, sin contar este informe. Del código (sin pruebas) son 3800 quitadas y 175 añadidas. Además sale del paquete el léxico binario, de 457 KB. Las cifras cuentan las dos partes; casi todo lo quitado es de Hex.

## Resultados

| Comprobación | Resultado |
| --- | --- |
| `bun install`, `build-kdbx`, build, typecheck, typecheck:client, check:install, carga de `index.ts` | bien |
| `npm run typecheck:host` (2.6.0, 2.6.3 y 2.6.7) | bien |
| Pruebas, de 3 en 3 y aisladas | 241 archivos, 241 bien, sobre el código final |
| `scripts/desktop-call-e2e.ts` entera, con dos OpenCode 2.6.7 reales | 28 bien, 0 fallos |
| `scripts/bridge-e2e.ts` entera, con OpenCode 2.6.7 real | 46 bien, 0 fallos |

- En la primera pasada de las pruebas fallaron dos por este cambio, ya corregidas: el ayudante de llamadas generado estaba sin regenerar y la lista de claves retiradas de `settings-layout` no conocía las nuevas.
- El e2e del escritorio falló una vez en una comprobación, con la máquina cargada: miraba la clave temporal antes de que el ayudante conectara. Al repetirlo, sin cambios, pasó entero. Ahora esa comprobación espera la conexión.

## Decisiones

- `hexTuning` es una sola fila en la página de ajustes, retirada, en vez de once.
- `hexTuning` ya no está entre las claves sensibles, porque no hace nada. Si un repositorio la trae, sale el aviso de retirada.
- Las propuestas `hex` guardadas por la 2.4.41 siguen en su archivo, pero no se listan. **Ya no se puede deshacer desde apex una palabra aprendida: se quita en Hex.**

## Riesgos y restos dudosos

- **Actualizar en mitad de un cambio en Hex.** La 2.4.41 guardaba la lista anterior en `restore.json` y la reponía después; ahora nadie la repone. El aviso y `docs/CONFIG.md` explican qué es ese archivo.
- El mayordomo de otro servidor sigue recibiendo los **nombres** de tus servidores (no direcciones ni sesiones), porque los necesita para pasar la llamada a otro.
- El CHANGELOG de la 2.4.38 conserva la entrada de Hex como historia, sin el enlace a la página borrada.
- `ownKey` en la tabla de autonomía solo lo usa ya `hostFlags`.
- «Hex» sigue apareciendo donde se dice que dictar es cosa suya, y en los avisos de retirada.

## Sin probar

- La ventana real de la app, con micrófono y altavoces, y la lista nueva de la página de ajustes dibujada en ella (hay prueba de su modelo).
- Una instalación 2.4.41 real con Hex y estado guardado; se probó con una configuración y un estado inventados.
- El caso de serie de `crossServer` con dos servidores reales: está en las pruebas de la ventana y del servidor, con servidores simulados. El e2e prueba el permiso concedido.
