# Encargo: revisión y pruebas de las llamadas desde el escritorio, y arreglo de lo que falle

Rama: `nube/revision2`, desde `origin/feat/2.4.42`.

Lo nuevo es la última unión (`git log -1 --merges`, y `git diff origin/nube/idioma...origin/feat/2.4.42`): la app de escritorio hace la llamada con un ayudante local.
Archivos principales: `daemon/call-helper.ts`, `core/voice/helper-*.ts`, `core/voice/speech-meta.ts`, `core/voice-call-remote.ts`, `core/voice-call-federation.ts`, `core/voice-call-extras.ts`,
`core/voice-call-route.ts`, `core/voice-call-created.ts`, `core/voice/call-credential.ts`, `gui/call*.ts`, y las uniones en `core/wb-voice-call-rpc.ts`, `core/voice/butler.ts` y `daemon/voice.ts`.

1. Todas las comprobaciones y pruebas de COMUN.md, más `npm run typecheck:host`, `scripts/bridge-e2e.ts` y `scripts/desktop-call-e2e.ts` enteras.
2. Revisión independiente de lo nuevo. Busca sobre todo:
   - que las reglas del sí hablado (`test/wb-voice-answer`, `wb-voice-yes`, `wb-voice-permission-read`) se cumplan también cuando la llamada la lleva el ayudante, de punta a punta: a qué
     pregunta responde, qué se oyó, repeticiones, retrasos y duplicados entre app y servidor. Repite esos casos pasando por el ayudante y la cola;
   - la credencial de voz: que no salga en registros, eventos, errores, argumentos, archivos ni respuestas; quién puede pedirla; qué recibe un servidor ajeno;
   - qué puede hacer un servidor ajeno o malicioso a la app y a los demás servidores (peticiones retransmitidas, rutas permitidas, nombres y títulos que lee el mayordomo como órdenes);
   - el archivo del ayudante que la app escribe y ejecuta: permisos, sustitución por otro, versión vieja;
   - automatizaciones y cambio de agente pedidos por voz: que no suban permisos ni salten el sí;
   - dos ventanas, dos llamadas, app cerrada a mitad, servidor que se cae, procesos y micrófono que quedan abiertos;
   - textos para personas sueltos o sin español (regla de `docs/LANGUAGE.md`), y documentación falsa.
3. Arregla lo que encuentres y sea real: prueba que falle, arreglo, prueba en verde. Si un arreglo pide una decisión de la persona, no lo hagas y explícalo.

En INFORME.md: tabla de hallazgos (gravedad, archivo, repro, arreglo, prueba), resultados y lo no probado. Di claramente si publicarías.
