# Encargo: sacar de apex el ajuste automático de Hex

Rama: `nube/sin-hex`, desde `origin/feat/2.4.42`. El código queda archivado en la rama `archivo/hex-tuning`: no la toques.

La persona dueña ha decidido que apex no ajuste Hex: se hará dentro de Hex. Retira el módulo entero de la 2.4.42:
1. Todo `hexTuning`: código (`core/hex-*`, herramientas, `/apex-hex`, agente oculto `apex-hex`, conexiones en `index.ts`, estado, propuestas del banco de trabajo, página de ajustes,
   textos EN y ES, fila en la tabla de autonomía), scripts, léxico, pruebas, fixtures, documentación, habilidades y plantilla. Nada de código muerto ni texto que lo prometa.
2. Las claves `hexTuning.*` y el módulo pasan a retiradas con el mecanismo que ya existe: se aceptan, no hacen nada y avisan una sola vez. Quien actualiza desde la 2.4.41 no debe perder
   nada: las palabras que Hex ya aprendió siguen en Hex; el estado guardado por apex se deja donde está y el aviso dice dónde y que se puede borrar.
3. NO toques lo que solo usa la palabra «hex» para otra cosa (códigos hexadecimales, colores, transcripción de llamadas con el vocabulario). El vocabulario de las llamadas (`core/voice/vocab*`) se queda;
   si comparte algo con lo retirado, muévelo a su sitio.
4. En el CHANGELOG 2.4.42, sección «Retirado», y quita de esa entrada lo que anunciaba el filtro de Hex, que ya no sale.
5. Además, decisión de seguridad: `voice.call.crossServer` debe valer de serie solo para el mayordomo del propio equipo (el del servidor `local`): si la llamada la atiende el mayordomo de otro servidor, no ve
   ni manda a las sesiones de los demás salvo que la persona lo encienda a propósito en su apex local. Valores: sin escribir = solo el propio; `true` = todos; `false` = ninguno. Pruebas, documentación y textos.

Todas las comprobaciones y pruebas de COMUN.md, más `npm run typecheck:host`, `scripts/bridge-e2e.ts` y `scripts/desktop-call-e2e.ts` enteras. En el informe: líneas quitadas y cualquier resto dudoso.
