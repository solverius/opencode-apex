# Encargo: el mayordomo atiende los dos modos, con herramientas distintas en cada uno

Rama: `nube/alcances`, desde `origin/feat/2.4.42`.

**Decisión de la persona dueña:** siempre contesta el mayordomo. El modo sesión no desaparece: cambia qué puede hacer.

| | Modo sesión | Modo global |
|---|---|---|
| De qué se ocupa | Solo la sesión en pantalla al llamar | Todo el servidor (y otros, según `crossServer`) |
| Herramientas | mandar trabajo a ESA sesión, mirar cómo va, pararla, cambiar su modelo o su agente, leer y contestar sus permisos y preguntas, recordar (memoria de su proyecto), colgar, pasar a global | todas las de ahora: listar y buscar sesiones y proyectos, crear sesiones, mandar a cualquiera, automatizaciones, modelos, vigilar varias, pasar a otro mayordomo, y volver a una sesión |

1. Dos listas de acciones, en un archivo de datos, cada una con su motivo. Se aplican EN EL CÓDIGO, no solo en el texto del mayordomo: una acción fuera de su lista, o que nombre otra sesión en modo sesión, se
   rechaza y el mayordomo recibe por qué. Su nota técnica solo enseña las acciones del modo en que está. Las subsesiones de la sesión en pantalla cuentan como suyas (permisos incluidos).
2. Cambiar de alcance durante la llamada, solo si la persona lo dice («pasa a global», «quédate en esta sesión») o con el selector de la ventana. El mayordomo lo confirma en una frase. En modo sesión, si le piden
   algo de fuera, lo dice y ofrece pasar a global; no lo hace por su cuenta. La charla sigue: no se cuelga ni se pierde contexto.
3. La sesión del modo sesión es la que estaba en pantalla al llamar. Si la persona cambia de pantalla, no salta sola: ofrece «¿seguimos con <título>?» como mucho una vez por cambio y solo cuando le hablen.
4. Configuración: `voice.call.mode` vale `session` o `butler`, ahora los dos con mayordomo (nada de esto se ha publicado, puedes cambiar su significado); el camino directo sin mayordomo queda como opción avanzada,
   `"direct"`, fuera de los botones. `voice.call.brain.enabled: false` (2.4.41) pasa a valer `direct`: quien ya lo usaba no nota cambio. Opcional y vacío de serie: `voice.call.butler.actions.session` y
   `.global`, para quitar o añadir acciones a cada lista; solo configuración global o personal.
5. Ventana: selector «Sesión | Global» y menú «Esta sesión», «Mayordomo de <equipo>». Saludo: «Aló, mayordomo de <equipo>, en la sesión <título corto>, dime» / «Aló, mayordomo de <equipo>, dime»; en inglés igual.
   Título largo o feo: solo «en esta sesión». Nombre siempre «mayordomo» / «butler».
6. Servidor sin apex, en modo sesión: atiende el mayordomo local con esa sesión a través de la app (permisos en pantalla, como ya está). `helper-session.ts` queda solo para `direct`.
7. Rapidez: en modo sesión, un encargo claro para la sesión no debería dar más vueltas que ahora. Mide con modelo simulado cuántas llamadas al modelo hace cada caso típico, antes y después, y ponlo en el informe.
8. Mantén TODAS las reglas del sí hablado, de la lectura de permisos y de `crossServer`; repite sus pruebas en los dos modos.
9. Textos EN y ES, documentación (`docs/WORKBENCH.md`, CONFIG regenerado), CHANGELOG 2.4.42.

Pruebas nuevas: cada acción en cada modo (permitida o rechazada), intentos de salirse (id de otra sesión, título que lo pide, texto de la sesión que lo pide), cambio de alcance a media llamada, subsesiones, sin apex,
`direct`, configuración antigua. Además todo lo de COMUN.md, `npm run typecheck:host`, `scripts/bridge-e2e.ts` y `scripts/desktop-call-e2e.ts` enteras (añade ahí un caso de cada modo).
