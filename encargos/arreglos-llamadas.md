# Encargo: corregir los hallazgos de la revisión, parte «llamadas»

Rama: `nube/arreglos-llamadas`, desde `origin/feat/2.4.42`. El informe con cada fallo, su repro y un arreglo propuesto está en `git show origin/nube/revision:INFORME.md`.

Tu parte: **V1 a V12**. Otros dos trabajos corrigen el resto a la vez: no toques archivos de sus partes salvo que sea imprescindible, y dilo en el informe.

- Para cada uno: primero una prueba que falle con la repro, después el arreglo, después la prueba en verde. La propuesta del informe es orientativa: si hay algo mejor, hazlo y explica por qué.
- Comprueba que el hallazgo es real. Si no lo es, no cambies nada y demuéstralo en el informe.
- Busca el mismo fallo en sitios parecidos.
- Corrige también los textos y la documentación que prometían otra cosa. En CHANGELOG, solo dentro de la entrada 2.4.42.
- Al final, todas las comprobaciones y pruebas de COMUN.md, más `npm run typecheck:host`.

Reglas de este bloque:
- Un sí solo vale si la frase entera es un sí (más cortesías), dicha después de oír ESA petición, y solo para esa. Ante la duda, volver a preguntar; nunca conceder.
- Debe seguir siendo cómodo: «sí», «vale», «sí, procede», «dale», «sí, adelante, hazlo» y equivalentes en los siete idiomas tienen que valer. Haz una lista larga de síes y noes reales por idioma como prueba, incluidas todas las frases del informe.
- La persona quiere que todos los permisos se puedan contestar de voz o en pantalla: no lo conviertas en solo pantalla.
- La lectura sigue siendo breve, pero nunca calla un paso peligroso ni que hay más pasos.

En INFORME.md, una tabla: hallazgo, arreglado o no, prueba que lo cubre, y lo que quede pendiente.
