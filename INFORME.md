# Informe: arreglos de la revisión, parte «memoria» (M1 a M12)

Rama `nube/arreglos-memoria`, desde `origin/feat/2.4.42` (`5eafe50`). Los 12 hallazgos eran reales y están corregidos. Cada uno tiene una prueba que falla con el código anterior (se ejecutaron las tres suites nuevas sobre él) y pasa con el nuevo.

**Aviso sobre M4:** ya estaba en main. Quien tenga `memorySync` encendido y haya guardado alguna clave privada en su memoria debería mirar el repositorio y cambiar esa clave. El CHANGELOG lo dice.

## Hallazgos

`truth` = `test/memory-move-truth.test.ts`, `live` = `test/memory-move-live.test.ts`, `keys` = `test/memory-sync-keys.test.ts` (nuevas las tres).

| Hallazgo | Arreglado | Qué se hizo | Prueba |
| --- | --- | --- | --- |
| M1 | sí | La bitácora se compara por entradas enteras (fecha, título y texto) y las entidades por línea dentro de su sección. | `truth` M1 |
| M2 | sí | Al mudar se guarda qué tenía la carpeta retirada. En la vuelta, lo que no cambió allí es viejo: lo sustituye lo vivo, y lo borrado o revocado sigue borrado. Si alguien tocó la copia, se fusiona a tres bandas. Sin ese registro no se cambia el puntero y se dice. | `truth` M2 (también con sync y dos máquinas) |
| M3 | sí | Una página con una clave, o con algo que parezca parte de una, se retiene entera y se avisa. En la bitácora también, salvo que la clave empiece y acabe dentro de una sola entrada: entonces solo se queda esa entrada. | `keys` M3 |
| M4 | sí | El escáner lee el texto completo, sin trozos. | `keys` M4 |
| M5 | sí | Lo que ya estaba en el repositorio se queda; se avisa una vez y el resumen cuenta solo lo que se subió. | `keys` M5 |
| M6 | sí | Cada escritura se anota antes de hacerla, con lo que había. Repetir una mudanza cortada parte del original y de la memoria de ahora. | `truth` M6, `memory-move-crash` |
| M7 | sí | El bloqueo se refresca y se comprueba justo antes de cambiar el puntero. Si se perdió, se revisa todo otra vez (3 intentos) y después se para. | `truth` M7 (bloqueo caducado a mano, sin pausa real) |
| M8 | sí | Con un enlace simbólico la mudanza no empieza y dice cuál es, también en `--dry-run`. | `truth` M8 |
| M9 | sí | Los valores fijados al arrancar se resuelven en cada uso. | `live` |
| M10 | sí | Al salir de la carpeta de OpenCode se retiran de allí las skills que llegaron iguales. `/learn-promote` copia desde la carpeta activa. | `truth` M10, `live` |
| M11 | sí | Una mudanza está en marcha solo si su proceso tiene además la reserva del sync, y reciente. | `truth` M11 |
| M12 | sí | Se limpian los temporales de las carpetas `learned-*`, nunca los de las skills propias de la persona. | `truth` M12 |

## El mismo fallo en sitios parecidos

- **Sin ningún corte también pasaba M2/M6:** una orden revocada entre la primera copia y el cambio volvía. Corregido.
- **Copias de `migrate` (2.4.41):** si nadie las editó, cuentan como copias viejas, no como otra memoria. `migrate` avisa ahora de los enlaces que omite.
- **Claves partidas:** los patrones exigen `BEGIN` y `END`, así que una clave cortada pasaba. Ahora bastan una de las dos marcas o dos líneas seguidas de cuerpo codificado. También se detecta un secreto que ocupa parte de otra línea.
- **Avisos del sync:** si un ciclo daba varios, solo se veía el último. Ahora se ven todos.
- **Procesos abiertos (M9):** tampoco seguían la mudanza el bibliotecario (leía la carpeta vieja), `/learn-pin`, la revisión nocturna de skills ni los `docs/` del sync.

## Comprobaciones

| Comprobación | Resultado |
| --- | --- |
| `bun install --frozen-lockfile`, `build-kdbx`, build | bien |
| `typecheck`, `typecheck:client`, `check:install` | bien |
| Suites (`test:suites` y las de `test-workbench.sh`), de 3 en 3 y aisladas | **227 archivos, 227 bien, 0 fallos** (Bun 1.4.5, sobre el código final) |
| `typecheck:host` | **falla** en 2.6.0, 2.6.3 y 2.6.7, solo por C1 (`TS2307` en `scripts/voice-vocab-eval.ts`), que es de otra parte y no se tocó |
| `typecheck:host` en una copia desechable con el arreglo de C1 | bien con las tres versiones |

Con 5000 entidades, la mudanza tardó 0,7 s, de ellos 0,2 s con el bloqueo puesto.

## Decisiones

- **Enlaces (M8): parar, no copiar.** El sync nunca los sigue; copiar su contenido lo haría sincronizable sin que la persona lo sepa.
- **Copia retirada editada a mano:** lo añadido allí se suma; lo que falta allí no borra nada en la memoria viva. Lo que no se puede unir va a `.conflicts/` y se informa.
- **Skills que la persona ya tenía en la carpeta de OpenCode** (por `/learn-promote`): se quedan al volver, y el informe de la mudanza las nombra. En ese caso sigue habiendo dos copias, como antes de mudar.
- **Falsos positivos:** una página que solo cita una línea `BEGIN … PRIVATE KEY`, o que lleva base64 en varias líneas, se retiene. Es a propósito: ante la duda no sale nada. Los certificados y claves públicas en su bloque pasan.
- Dos pruebas anteriores cambiaron porque cambió lo que debían esperar: `memory-move-sync` (el diario solo ya no significa mudanza en marcha, M11) y `memory-move-scale` (las skills se vuelven a copiar, M10).

## Riesgos y pendiente

- **Mudanzas hechas con una versión de prueba de la 2.4.42** no tienen registro de la carpeta vieja. Si algo difiere, la vuelta se detiene y pide apartar esa carpeta.
- El registro (`<estado>/apex/memory-move-base-<n>.json`) guarda en este equipo otra copia del texto de la memoria retirada.
- No se limpia lo que versiones anteriores ya subieron, ni el historial de git.
- La detección de claves no cubre todos los formatos (por ejemplo, una clave JWK en JSON depende de los patrones de redact).
- **Archivos compartidos con otras partes:** `index.ts` (dos líneas del registro del sync), `package.json` (tres pruebas en la cadena) y `CHANGELOG.md`. Pueden dar conflictos sencillos al fusionar.

## No probado

- OpenCode real, Windows, macOS, discos de red y una suspensión real del equipo.
- El retroceso de las importaciones automáticas (`memory-import.ts`) tras una mudanza: usa la misma función que sí está probada, pero ese temporizador no se ejecutó.
