# Tren mexicano en vivo

Marcador para partidas de tren mexicano (doble 12). Una persona anota y los demás siguen la partida al momento desde un enlace, sin crear cuenta.

- Rondas del 12-12 al 0-0, de 2 a 10 jugadores
- Podio, posiciones, historial de rondas y gráfica
- Dictado de puntos por nombre
- Conteo de fichas desde una foto, gratis y sin enviarla a ningún servidor
- Corrección de puntajes e historial de partidas

Funciona gratis con **Vercel** (la página) y **Supabase** (la partida en vivo).

## Publicación

Está en **https://mexicantrain-docs.vercel.app/**. Vercel lee la carpeta `docs` de este repositorio y publica solo cada cambio que llega a `main`.

## Mirar y anotar

- **Para mirar:** abre el enlace. No hace falta cuenta ni clave.
- **Para anotar:** toca **Quiero anotar** y escribe la clave, o abre el enlace terminado en `#clave=TU_CLAVE`.

La clave queda guardada en ese dispositivo. No la escribas en ningún archivo del repositorio.

Para cambiar la clave, ejecuta esto en el **SQL Editor** de Supabase y abre el enlace con la clave nueva:

```sql
delete from privado.claves;
insert into privado.claves values (encode(sha256(convert_to('CLAVE_NUEVA', 'UTF8')), 'hex'));
```

## Estructura

```
docs/                       la página que publica Vercel
  index.html
  icono.svg
  css/estilos.css
  js/config.js              dirección y llave pública de Supabase
  js/conexion.js            datos en vivo, permiso para anotar y dictado del navegador
  js/dictado.js             convierte lo dictado en puntos por jugador
  js/fichas.js              cuenta los puntos de las fichas en una foto
  js/ajuste.js              adapta el tamaño en celulares y tabletas
  js/app.js                 pantalla y reglas del marcador
  js/externo/supabase.js    librería oficial de Supabase (2.121.0, licencia MIT)
supabase/esquema.sql        tablas, permisos y funciones de la base de datos
test/                       pruebas del dictado y del conteo de fichas
.github/workflows/          consulta periódica para que Supabase no se pause
```

## Cómo funciona

Cualquiera puede leer la tabla `documentos`, pero nadie puede escribir en ella directamente. Para anotar, la página llama a la función `anotar`, que revisa la clave dentro de la base de datos. Cada cambio se envía al momento a las páginas abiertas. Si el canal en vivo falla, la página consulta cada 5 segundos. Si se cae la conexión, lo anotado queda en el dispositivo y se sube al volver.

La llave `sb_publishable_…` de `config.js` es pública por diseño y solo permite leer.

## Foto de fichas

El celular busca las manchas redondas de color rodeadas de blanco y marca cada una sobre la foto. Quien anota revisa, agrega o quita puntos con un toque y pasa el total al jugador. Funciona con fichas claras y puntos oscuros o de color. No sirve con fichas negras de puntos blancos ni con fichas de números.

## Usarlo en tu computador

```bash
npm run dev    # http://localhost:3000
npm test
```

## Montarlo en otra cuenta

1. Crea un proyecto en Supabase y ejecuta `supabase/esquema.sql` en el **SQL Editor**.
2. Registra tu clave con la última línea de ese archivo.
3. Cambia la dirección y la llave en `docs/js/config.js`.
4. Importa el repositorio en Vercel y elige `docs` como **Root Directory**.
