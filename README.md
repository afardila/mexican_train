# Tren mexicano en vivo

Marcador para partidas de tren mexicano (doble 12). Una persona anota y los demás siguen la partida al momento desde un enlace, sin crear cuenta.

- Rondas del 12-12 al 0-0, de 2 a 10 jugadores
- Podio, posiciones, historial de rondas y gráfica
- Dictado de puntos por nombre
- Corrección de puntajes e historial de partidas

Funciona gratis con **GitHub Pages** (la página) y **Supabase** (la partida en vivo).

## Publicarlo

En este repositorio: **Settings → Pages → Build and deployment**. En *Source* elige **Deploy from a branch**, luego la rama **main** y la carpeta **/docs**, y toca **Save**. En un par de minutos queda en `https://afardila.github.io/mexican_train/`.

El repositorio debe ser público para usar GitHub Pages gratis.

## Los dos enlaces

| Enlace | Para quién | Qué permite |
|---|---|---|
| `https://afardila.github.io/mexican_train/` | Todos | Ver la partida en vivo |
| El mismo, terminado en `#clave=TU_CLAVE` | Quien anota | Anotar, corregir y terminar partidas |

El enlace con clave se abre una sola vez en cada dispositivo: la clave queda guardada ahí y desaparece de la dirección. No la escribas en ningún archivo del repositorio.

Para cambiar la clave, ejecuta esto en el **SQL Editor** de Supabase y abre el enlace con la clave nueva:

```sql
delete from privado.claves;
insert into privado.claves values (encode(sha256(convert_to('CLAVE_NUEVA', 'UTF8')), 'hex'));
```

## Estructura

```
docs/                       la página (GitHub Pages exige este nombre de carpeta)
  index.html
  icono.svg
  css/estilos.css
  js/config.js              dirección y llave pública de Supabase
  js/conexion.js            datos en vivo, permiso para anotar y dictado del navegador
  js/dictado.js             convierte lo dictado en puntos por jugador
  js/ajuste.js              adapta el tamaño en celulares y tabletas
  js/app.js                 pantalla y reglas del marcador
  js/externo/supabase.js    librería oficial de Supabase (2.121.0, licencia MIT)
supabase/esquema.sql        tablas, permisos y funciones de la base de datos
test/dictado.test.js        pruebas del dictado
.github/workflows/          consulta periódica para que Supabase no se pause
```

## Cómo funciona

Cualquiera puede leer la tabla `documentos`, pero nadie puede escribir en ella directamente. Para anotar, la página llama a la función `anotar`, que revisa la clave dentro de la base de datos. Cada cambio se envía al momento a las páginas abiertas. Si el canal en vivo falla, la página consulta cada 5 segundos. Si se cae la conexión, lo anotado queda en el dispositivo y se sube al volver.

La llave `sb_publishable_…` de `config.js` es pública por diseño y solo permite leer.

## Usarlo en tu computador

```bash
npm run dev    # http://localhost:3000
npm test
```

## Montarlo en otra cuenta

1. Crea un proyecto en Supabase y ejecuta `supabase/esquema.sql` en el **SQL Editor**.
2. Registra tu clave con la última línea de ese archivo.
3. Cambia la dirección y la llave en `docs/js/config.js`.
4. Activa GitHub Pages.
