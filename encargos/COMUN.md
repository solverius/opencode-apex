# Reglas para cualquier encargo en la nube

- Repo: fork público `solverius/opencode-apex`. Rama base: `feat/2.4.42`. Lee `AGENTS.md` primero.
- Trabaja en una rama nueva `nube/<encargo>` desde `origin/feat/2.4.42`. Sube SOLO esa rama. Nunca a main, ni etiquetas, versiones o PR.
- Subir, sin mostrar nunca el token ni guardarlo (nada de `set -x`, de imprimir el entorno ni de ponerlo en una URL o un archivo):
  `git -c http.https://github.com/.extraheader="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$GH_TOKEN" | base64 -w0)" push https://github.com/solverius/opencode-apex.git HEAD:refs/heads/nube/<encargo>`
  Si GitHub lo rechaza, copia el error y para. No busques otras vías.
- Sube cada parte terminada, no solo el final: la máquina se puede perder.
- Todo es público: nada de nombres de personas, máquinas, dominios o rutas reales. En pruebas, datos inventados.
- Pruebas: cada archivo de `test/` es un programa suelto, `bun test/<archivo>`; nunca `bun test`. Pásalos todos (los de `test:suites` y los de
  `scripts/test-workbench.sh`) de 3 en 3, cada uno con HOME, XDG_* y TMPDIR propios, en segundo plano, y consulta el resultado. Antes: `bun install
  --frozen-lockfile`, `node scripts/build-kdbx.mjs`, build, typecheck, typecheck:client y check:install.
- Commits por partes, en inglés e imperativo, terminados con `Co-Authored-By: Claude Code <noreply@anthropic.com>`.
- Una config de la 2.4.41 sigue funcionando igual. Textos para la persona, en el catálogo EN y ES; para los modelos, en inglés y cortos. Los nombres de comandos no se traducen.
- Docs, `CHANGELOG.md` (sección 2.4.42) y `docs/CONFIG.md` con `bun scripts/docs-config.ts --write`.
- Al terminar deja `INFORME.md` en tu rama (qué se hizo, resultados exactos, decisiones, riesgos, lo no probado) y repítelo breve en la respuesta final.
- La persona prefiere dar flexibilidad y que decida quien lo usa, con valores de serie prudentes.
