# Encargo: corregir los hallazgos de la revisión, parte «puente, flags, CI y textos»

Rama: `nube/arreglos-puente`, desde `origin/feat/2.4.42`. El informe con cada fallo, su repro y un arreglo propuesto está en `git show origin/nube/revision:INFORME.md`.

Tu parte: **C1, P1 a P10, F1 a F5 y R1 a R5**. Otros dos trabajos corrigen el resto a la vez: no toques archivos de sus partes salvo que sea imprescindible, y dilo en el informe.

- Para cada uno: primero una prueba que falle con la repro, después el arreglo, después la prueba en verde. La propuesta del informe es orientativa: si hay algo mejor, hazlo y explica por qué.
- Comprueba que el hallazgo es real. Si no lo es, no cambies nada y demuéstralo en el informe.
- Busca el mismo fallo en sitios parecidos.
- Corrige también los textos y la documentación que prometían otra cosa. En CHANGELOG, solo dentro de la entrada 2.4.42.
- Al final, todas las comprobaciones y pruebas de COMUN.md, más `npm run typecheck:host`.

Reglas de este bloque:
- P1 es lo más importante: un callback no se pierde nunca; que llegue dos veces es aceptable si se documenta.
- Repite entera `scripts/bridge-e2e.ts` con un OpenCode real aislado y añade el orden de reconexión de P1.

En INFORME.md, una tabla: hallazgo, arreglado o no, prueba que lo cubre, y lo que quede pendiente.
