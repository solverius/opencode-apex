# Encargo: filtro previo del ajuste de Hex (`hexTuning`)

Rama: `nube/hex-filtro`. Lee `docs/HEX.md` y `core/hex-*.ts`, `hex-tuning.ts` y sus pruebas.

**Problema.** Hoy cada dictado corto se envía una vez al transcriptor externo, aunque Hex haya acertado. La persona quiere que primero se
busque texto que no tiene sentido y que solo esos fragmentos vayan a revisión externa.

**Decidido:**
1. **Filtro en el equipo, por código y sin red.** Señales: palabras que no existen en español ni inglés, parecido sonoro con un término conocido,
   repeticiones y bucles, frases rotas, mezcla rara de idiomas. Da una puntuación con sus motivos.
2. **Un modelo pequeño lee solo el TEXTO dudoso** (nunca audio) y dice si tiene sentido en su contexto. Es el agente oculto de `hexTuning.model`.
   Agrupa varios por llamada. Texto pasado antes por la redacción de secretos. Se puede apagar y quedarse solo con el filtro.
3. **Al transcriptor externo, solo lo que siga dudoso.** Si se puede recortar el fragmento del audio con seguridad, solo ese trozo con margen; si no, el dictado entero.
4. **Muestra al azar del 5 %** de lo que parece bien, para cazar errores que sí tienen sentido y medir el filtro. Ajustable; 0 la quita.
5. Todo sigue apagado de serie. `hexTuning.filter`: con el filtro (de serie) o enviar todo, como antes. Los topes de minutos siguen valiendo.

**Otras reglas:** nada de contenido de dictados en registros; el estado guarda motivos y cuentas. Un dictado se evalúa una vez, y de nuevo si cambia la lista de
términos o el modelo de Hex. `/apex-hex status` enseña cuántos se miraron, cuántos eran dudosos, cuántos se enviaron, minutos ahorrados y qué encontró la muestra al azar.
Actualiza la sección de privacidad de `docs/HEX.md`: ahora el modelo pequeño SÍ ve frases dudosas; dilo claro y di cómo apagarlo.

**Hay que demostrar que sirve.** Conjunto de evaluación en `test/fixtures/` con frases inventadas en español con términos ingleses: correctas, con errores sin sentido y
con errores que sí tienen sentido. Separa antes una parte reservada que solo se mide una vez al final. Mide: errores cazados, frases buenas enviadas de más, y audio
ahorrado frente a enviar todo. Listón: caza al menos el 80 % de los errores sin sentido enviando como mucho el 25 % de las frases correctas. Si no llega, dilo tal cual; no muevas el listón.
El léxico de palabras debe ser pequeño, de licencia compatible con MIT y sin descargas al usarlo; si no lo hay, explica la alternativa.
