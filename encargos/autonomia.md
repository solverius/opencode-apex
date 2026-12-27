# Encargo: un solo ajuste de autonomía, y limpieza

Rama: `nube/autonomia`.

**Problema.** Cuánto hace apex por su cuenta se decide hoy en sitios distintos, con palabras distintas: `workbench.autonomy` (manual, supervised, unattended),
`maintenance.stuck.mode` (off, shadow, supervised, unattended) y su `gate`, `advisor.learn.autoApply` (off, quoted, wiki), `hexTuning.mode` (supervised, unsupervised),
`hostFlags.mode` (off, suggest, manage). Busca si hay más.

**Se pide:**
1. Un ajuste general, `autonomy`, con tres niveles y los mismos nombres para todo: `manual` (solo enseña), `supervised` (prepara y espera tu sí), `unattended` (lo hace y se puede deshacer).
2. Cada función sigue teniendo su clave: la escrita por la persona manda sobre el general. Sin `autonomy` escrito, todo se comporta EXACTAMENTE como hoy. Una tabla única en un
   archivo de datos dice a qué valor de cada función equivale cada nivel, con su motivo.
3. `autonomy` no enciende módulos apagados ni sube permisos del agente: solo decide cuánto pregunta lo que ya está encendido. Lo que envía datos fuera (`hexTuning`) o escribe en la
   configuración de la persona (`hostFlags`) no pasa a unattended por el general: hace falta su propia clave; se explica en el ajuste.
4. Solo cuenta en la configuración global o personal, nunca la de un repositorio.
5. Se ve en la página de ajustes (arriba, con el valor efectivo de cada función y de dónde sale), en `apex_stats` (`core/module-state.ts`) y en `/apex-tour config`. Textos EN y ES.
6. Limpieza: lista las claves que ya no hacen nada o que repiten a otra. Las que no hagan nada, retíralas con el mecanismo de claves retiradas que ya existe, con aviso único. Las que
   repiten, márcalas como antiguas sin quitarlas. Quita código muerto que puedas demostrar que lo es. La lista completa, en el informe.
7. `docs/AUTONOMY.md`, breve, y enlaces.

**Pruebas:** la tabla entera; prioridad entre general, función y capa de configuración; una config vacía y otra de la 2.4.41 no cambian nada; un repositorio no puede subirla.
