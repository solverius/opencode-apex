# Encargo: los textos para la persona, en el idioma de su OpenCode

Rama: `nube/idioma`, desde `origin/feat/2.4.42`.

**Regla de la persona dueña del proyecto:** todo lo que lee una persona sigue el idioma de la interfaz de OpenCode (inglés y español; cualquier otro, inglés).
Los NOMBRES de los comandos no se traducen nunca (`/apex-flags`), pero sus descripciones sí. Lo que lee un modelo (prompts, descripciones y resultados de herramientas,
habilidades) va siempre en inglés. Los registros técnicos, en inglés.

**Se pide:**
1. Averigua cómo saber el idioma de la interfaz en cada sitio: plugin de escritorio, terminal y servidor (el servidor hoy no lo sabe). Mira la API real de los tipos instalados y
   el código abierto de OpenCode. Si el servidor no puede saberlo, que la app o el terminal se lo digan al apex de ese servidor, y que se recuerde. Con varias ventanas en idiomas distintos,
   decide y explica. Una clave opcional para fijarlo a mano, sin escribir por defecto.
2. Una sola pieza común de textos EN y ES (reutiliza `gui/i18n.ts` y lo que ya haya), sin copiar tablas. Una prueba que falle si falta una traducción o si un texto para personas se
   escribe suelto.
3. Aplícalo a: descripciones de los comandos, respuestas de `/apex-*` y `/learn-*`, avisos, formularios (`/apex-tour` incluido) y ayudas. Si una respuesta la lee también el modelo,
   separa lo que ve la persona de lo que recibe el modelo; si no se puede, dilo y déjalo en inglés.
4. Español correcto y llano: tildes, frases cortas, sin jerga ni calcos. El mayordomo se llama «mayordomo» en español y «butler» en inglés.
5. Además, decisión ya tomada: `voice.call.instructions`, `voice.call.silenceSeconds` y `voice.call.workMinutes` pasan a contar solo desde la configuración global o personal
   (`SENSITIVE_CONFIG_PATHS`). Prueba, documentación y CHANGELOG 2.4.42.

Otro trabajo está haciendo a la vez las llamadas desde el escritorio (`gui/call*.ts`, `daemon/call.ts`, `core/voice/*`): ahí toca solo lo imprescindible.

Todas las comprobaciones y pruebas de COMUN.md, más `npm run typecheck:host` y `scripts/bridge-e2e.ts` entera. Esta rama une varios trabajos: si falla algo que no es tuyo, arréglalo si es
claro y dilo en el informe.
