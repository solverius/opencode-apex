# Encargo: ¿se puede instalar un plugin de Claude Code desde el script de preparación?

Prueba corta (5 minutos). No hace falta rama ni pruebas del repo. No muestres secretos ni el entorno.

1. `which claude; claude --version; whoami; echo $HOME; ls -la ~/.claude` (solo nombres).
2. En una terminal normal, como lo haría un script de Bash sin nadie delante (`< /dev/null`):
   `claude plugin marketplace add anthropics/claude-plugins-official` y `claude plugin install frontend-design@claude-plugins-official`; después `claude plugin list`.
   Si algún nombre no existe, mira `claude plugin --help` y elige otro plugin oficial sencillo. Copia los errores exactos. Si GitHub da 403, dilo y no busques otra vía.
3. ¿Dónde quedó escrito (archivos de `~/.claude`)? ¿Quedaría para un `claude` que arranque DESPUÉS? Compruébalo sin gastar modelo si se puede (`claude plugin list` en otro proceso; `claude plugin details`).
4. Mira si esta misma sesión lo ve ya, o si haría falta que estuviera instalado antes de arrancar.
5. ¿Sobrevive la carpeta a que el script corra como root y Claude con otro usuario? Di qué usuario es cada uno si lo puedes saber.
6. Escribe el script de preparación más corto que lo haría bien: que no falle si no hay red, que se pueda repetir y que tarde menos de 5 minutos.

Respuesta final breve en español: funciona o no, con qué pruebas, y el script. Di lo que no se puede saber desde dentro de la sesión.
