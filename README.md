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

## Sesiones

Cada mesa juega en su propia sesión, y puede haber muchas al mismo tiempo.

- **Nueva sesión:** pones un nombre y una clave. Quien la crea ya puede anotar.
- **Unirse a una sesión:** con el nombre se mira en vivo; con el nombre y la clave también se anota.
- **Eliminar:** con la caneca de la pantalla inicial o el botón al final de «Partidas anteriores». Pide la clave y borra la sesión para todos.
- **Compartir:** el enlace `…/#sesion=NOMBRE` abre la sesión directo, solo para mirar.

La clave se guarda cifrada y no se puede recuperar. Para cambiarla, ejecuta esto en el **SQL Editor** de Supabase:

```sql
update privado.sesiones set clave_hash = extensions.crypt('CLAVE_NUEVA', extensions.gen_salt('bf', 8)) where nombre = 'NOMBRE';
-- opcional: obliga a todos a volver a escribir la clave
delete from privado.permisos where sesion = (select id from privado.sesiones where nombre = 'NOMBRE');
```

## Estructura

```
docs/                       la página que publica Vercel
  index.html
  icono.svg
  css/estilos.css
  js/config.js              dirección y llave pública de Supabase
  js/sesion.js              pantalla inicial, crear sesión y unirse
  js/conexion.js            datos en vivo, permiso para anotar y dictado del navegador
  js/dictado.js             convierte lo dictado en puntos por jugador
  js/fichas.js              cuenta los puntos de las fichas en una foto
  js/ajuste.js              adapta el tamaño en celulares y tabletas
  js/app.js                 pantalla y reglas del marcador
  js/inicio.js              arranque
  js/externo/supabase.js    librería oficial de Supabase (2.121.0, licencia MIT)
supabase/esquema.sql        tablas, permisos y funciones de la base de datos
claude/                     arma la versión del artefacto de Claude con este mismo código
test/                       pruebas del dictado y del conteo de fichas
.github/workflows/          consulta periódica para que Supabase no se pause
```

## Cómo funciona

Las tablas están en un esquema privado; la página solo puede llamar a las funciones de `supabase/esquema.sql`. Al escribir la clave correcta, el dispositivo recibe un permiso que sirve únicamente para esa sesión. Tras 10 claves equivocadas, la sesión deja de aceptar claves durante 15 minutos.

Con cada cambio se avisa al momento a quienes tienen abierta esa sesión, y sus páginas piden los datos nuevos. Si el canal en vivo falla, la página consulta cada 5 segundos. Si se cae la conexión, lo anotado queda en el dispositivo y se sube al volver.

La llave `sb_publishable_…` de `config.js` es pública por diseño.

## Foto de fichas

El celular busca las manchas redondas de color rodeadas de blanco y marca cada una sobre la foto. Quien anota revisa, agrega o quita puntos con un toque y pasa el total al jugador. Funciona con fichas claras y puntos oscuros o de color. No sirve con fichas negras de puntos blancos ni con fichas de números.

## Usarlo en tu computador

```bash
npm run dev    # http://localhost:3000
npm test
```

## Montarlo en otra cuenta

1. Crea un proyecto en Supabase y ejecuta `supabase/esquema.sql` en el **SQL Editor**.
2. Cambia la dirección y la llave en `docs/js/config.js`.
3. Importa el repositorio en Vercel y elige `docs` como **Root Directory**.
