# Tren mexicano en vivo

Marcador para partidas de tren mexicano (doble 12). Una persona anota y los demás siguen la partida al momento desde un enlace, sin crear cuenta.

- Rondas del 12-12 al 0-0, de 2 a 10 jugadores
- Podio, posiciones, historial de rondas y gráfica
- Dictado de puntos por nombre
- Corrección de puntajes e historial de partidas
- Conteo de fichas desde una foto (opcional, de pago)

## Publicarlo en Railway

1. **Sube este repositorio a GitHub.** Puede ser privado.
2. En [railway.com](https://railway.com) crea un proyecto y elige **Deploy from GitHub repo**. Si no aparece el repositorio, dale acceso a Railway desde esa misma pantalla.
3. En el servicio, abre **Variables** y agrega `CLAVE_ANOTAR` con una clave de 12 caracteres o más. Usa solo letras, números, `-` y `_`.
4. Agrega un **volumen** al servicio, montado en `/data`. Sin volumen, las partidas se borran en cada despliegue.
5. En **Settings → Networking**, toca **Generate Domain**.

Railway reconoce el proyecto solo; no hay que configurar el arranque.

## Los dos enlaces

| Enlace | Para quién | Qué permite |
|---|---|---|
| `https://TU-DOMINIO/` | Todos | Ver la partida en vivo |
| `https://TU-DOMINIO/#clave=TU_CLAVE` | Quien anota | Anotar, corregir y terminar partidas |

El enlace con clave se abre una sola vez en cada dispositivo: la clave queda guardada ahí y desaparece de la dirección. No lo compartas en el grupo. Si se filtra, cambia `CLAVE_ANOTAR` y vuelve a abrir el enlace con la clave nueva.

## Usarlo en tu computador

Necesitas Node 22 o más nuevo. No hay nada que instalar.

```bash
cp .env.example .env   # escribe tu CLAVE_ANOTAR
npm run dev            # http://localhost:3000
npm test
```

## Variables

| Variable | Obligatoria | Uso |
|---|---|---|
| `CLAVE_ANOTAR` | Sí | Clave para anotar. Genera una con `npm run clave`. |
| `DATA_DIR` | No | Carpeta de datos. En Railway se usa la del volumen. |
| `SEED_JSON` | No | Partidas iniciales. Solo se usa si no hay nada guardado. |
| `ANTHROPIC_API_KEY` | No | Activa la foto de fichas. Se cobra por uso. |
| `PORT` | No | Puerto. Railway lo asigna solo. |

## Estructura

```
server/
  index.js        rutas y permisos
  config.js       variables de entorno
  datos.js        guarda las partidas en un archivo
  envivo.js       transmite los cambios a quienes miran
  estaticos.js    entrega public/ con cabeceras de seguridad
  fichas.js       lee las fichas de una foto
public/
  index.html
  icono.svg
  css/estilos.css
  js/ajuste.js    adapta el tamaño en celulares y tabletas
  js/conexion.js  datos en vivo, permiso, dictado del navegador y foto
  js/dictado.js   convierte lo dictado en puntos por jugador
  js/app.js       pantalla y reglas del marcador
test/
  dictado.test.js
  servidor.test.js
railway.json      arranque y verificación de salud
```

## Cómo funciona

`app.js` guarda la partida con `PUT /api/doc/partida/actual`. El servidor revisa la clave, escribe el archivo y envía el cambio por `/api/live` a todas las páginas abiertas. Si se cae la conexión, lo anotado queda en el dispositivo y se sube al volver.

Está pensado para **una sola instancia**: no aumentes las réplicas, porque los datos viven en un archivo.
