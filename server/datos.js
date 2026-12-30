'use strict';
/* Guarda las partidas en un archivo JSON:
   "partida/actual" -> { json, t }       la partida en curso
   "juegos/<id>"    -> { json, ended }   cada partida terminada */
const fs = require('fs');
const path = require('path');

const RUTA = /^(partida\/actual|juegos\/[a-z0-9]{4,40})$/;
const ACTUAL = 'partida/actual';

function limpiar(ruta, d) {
  if (!RUTA.test(ruta) || !d || typeof d.json !== 'string' || d.json.length > 100000) return null;
  try { JSON.parse(d.json); } catch { return null; }
  return ruta === ACTUAL ? { json: d.json, t: Number(d.t) || 0 } : { json: d.json, ended: Number(d.ended) || 0 };
}

function abrirDatos({ carpeta, semilla, maxDocumentos }) {
  const archivo = path.join(carpeta, 'partidas.json');
  let docs = {};
  fs.mkdirSync(carpeta, { recursive: true });

  function leer(texto) {
    const out = {};
    for (const [ruta, d] of Object.entries(JSON.parse(texto))) {
      const ok = limpiar(ruta, d);
      if (ok) out[ruta] = ok;
    }
    return out;
  }
  function guardar() {                      // escribe aparte y renombra: un corte no daña el archivo
    fs.writeFileSync(archivo + '.tmp', JSON.stringify(docs));
    fs.renameSync(archivo + '.tmp', archivo);
  }

  if (fs.existsSync(archivo)) docs = leer(fs.readFileSync(archivo, 'utf8'));
  else if (semilla) {
    try { docs = leer(semilla); guardar(); } catch (e) { console.error('SEED_JSON no es válido:', e.message); }
  }

  return {
    todo: () => docs,
    uno: ruta => docs[ruta] || null,
    /* devuelve el código HTTP que corresponde */
    poner(ruta, valor) {
      const d = limpiar(ruta, valor);
      if (!d) return 400;
      if (ruta === ACTUAL && docs[ruta] && d.t < docs[ruta].t) return 409;    // llegó tarde: ya hay algo más nuevo
      if (!docs[ruta] && Object.keys(docs).length >= maxDocumentos) return 507;
      docs[ruta] = d;
      guardar();
      return 200;
    },
    borrar(ruta) {
      if (!RUTA.test(ruta) || ruta === ACTUAL) return 400;
      delete docs[ruta];
      guardar();
      return 200;
    }
  };
}

module.exports = { abrirDatos };
