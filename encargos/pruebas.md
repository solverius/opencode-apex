# Encargo: pruebas y revisión independiente de `feat/2.4.42`

Rama para el informe: `nube/revision`. No cambies código en esta rama: solo `INFORME.md`.

1. Todas las comprobaciones y pruebas de COMUN.md sobre `origin/feat/2.4.42`. Los fallos, repítelos solos y también en `origin/main` para saber si son nuevos.
2. La de punta a punta del puente con un OpenCode real aislado (`scripts/bridge-e2e.ts`; lee su cabecera), entera y seguida.
3. Revisión del diff `origin/main...origin/feat/2.4.42`, como si no conocieras a quien lo escribió, por áreas: gestor de flags (`core/host-flags*.ts`), puente en el
   daemon (`daemon/bridge*.ts`, `core/bridge-link.ts`), mudanza de memoria (`core/memory-*.ts`), llamadas (`core/voice/*`, `core/voice-call-*`, `daemon/call.ts`) y lo retirado
   (suscripciones y dictado). Reparte en subagentes si te conviene. Busca: pérdida de datos, carreras, permisos concedidos sin un sí de la persona, secretos en
   registros o en lo que ve un modelo, configuraciones de la 2.4.41 que cambien de comportamiento, código muerto y textos falsos en la documentación.
   Cada hallazgo: gravedad, archivo:línea, cómo se reproduce y arreglo propuesto. Comprueba cada uno antes de escribirlo; descarta los que no puedas sostener.
