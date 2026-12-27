# Encargo: corregir los hallazgos de la revisión, parte «memoria»

Rama: `nube/arreglos-memoria`, desde `origin/feat/2.4.42`. El informe con cada fallo, su repro y un arreglo propuesto está en `git show origin/nube/revision:INFORME.md`.

Tu parte: **M1 a M12**. Otros dos trabajos corrigen el resto a la vez: no toques archivos de sus partes salvo que sea imprescindible, y dilo en el informe.

- Para cada uno: primero una prueba que falle con la repro, después el arreglo, después la prueba en verde. La propuesta del informe es orientativa: si hay algo mejor, hazlo y explica por qué.
- Comprueba que el hallazgo es real. Si no lo es, no cambies nada y demuéstralo en el informe.
- Busca el mismo fallo en sitios parecidos.
- Corrige también los textos y la documentación que prometían otra cosa. En CHANGELOG, solo dentro de la entrada 2.4.42.
- Al final, todas las comprobaciones y pruebas de COMUN.md, más `npm run typecheck:host`.

Reglas de este bloque:
- Lo primero son M3 y M4: ninguna parte de una clave privada puede salir del equipo. Ante la duda, se retiene el archivo entero y se avisa. Usa claves inventadas en las pruebas, generadas al vuelo, nunca escritas en el repo.
- En la mudanza, perder o resucitar un dato es peor que parar: si no se puede decidir, no se cambia el puntero y se dice.

En INFORME.md, una tabla: hallazgo, arreglado o no, prueba que lo cubre, y lo que quede pendiente.
