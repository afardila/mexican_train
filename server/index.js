'use strict';
const http = require('http');
const { timingSafeEqual } = require('crypto');
const config = require('./config');
const { abrirDatos } = require('./datos');
const { crearEnVivo } = require('./envivo');
const { cargarEstaticos } = require('./estaticos');
const { leerFichas } = require('./fichas');

const datos = abrirDatos(config);
const envivo = crearEnVivo(config.maxVisitantes);
const servir = cargarEstaticos(config.publico);
const FOTO = /^image\/(jpeg|png|webp)$/;

function puedeAnotar(req) {
  const dada = Buffer.from(String(req.headers['x-clave'] || '')), buena = Buffer.from(config.clave);
  return buena.length >= 12 && dada.length === buena.length && timingSafeEqual(dada, buena);
}
function responder(res, codigo, obj = {}) {
  res.writeHead(codigo, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
}
async function cuerpo(req, max) {
  const partes = [];
  let n = 0;
  for await (const p of req) {
    n += p.length;
    if (n > max) throw Object.assign(new Error('Demasiado grande'), { codigo: 413 });
    partes.push(p);
  }
  return Buffer.concat(partes);
}

async function atender(req, res) {
  const url = new URL(req.url, 'http://local'), ruta = url.pathname, m = req.method;

  if (m === 'GET' || m === 'HEAD') {
    if (servir(req, res, ruta)) return;
    if (ruta === '/salud') return responder(res, 200, { ok: true, viendo: envivo.cuantos() });
    if (ruta === '/api/permiso') return responder(res, 200, { anotar: puedeAnotar(req), fotos: !!config.claveApi });
    if (ruta === '/api/live' && m === 'GET') return envivo.entrar(res, datos.todo()) || responder(res, 503);
    return responder(res, 404);
  }

  /* desde aquí todo cambia algo: hace falta la clave */
  if (!ruta.startsWith('/api/')) return responder(res, 404);
  if (!puedeAnotar(req)) return responder(res, 403, { error: 'Falta la clave para anotar' });

  if (ruta.startsWith('/api/doc/') && (m === 'PUT' || m === 'DELETE')) {
    const doc = ruta.slice('/api/doc/'.length);
    const codigo = m === 'PUT' ? datos.poner(doc, JSON.parse(await cuerpo(req, 150000))) : datos.borrar(doc);
    responder(res, codigo, { ok: codigo === 200 });
    if (codigo === 200) envivo.avisar(doc, datos.uno(doc));
    return;
  }
  if (ruta === '/api/fichas' && m === 'POST') {
    const tipo = String(req.headers['content-type'] || '');
    if (!config.claveApi) return responder(res, 404);
    if (!FOTO.test(tipo)) return responder(res, 415);
    const foto = await cuerpo(req, 5e6);
    return responder(res, 200, await leerFichas({ claveApi: config.claveApi, foto, tipo, nivel: url.searchParams.get('t') }));
  }
  responder(res, 404);
}

const servidor = http.createServer((req, res) => {
  atender(req, res).catch(e => {
    const codigo = e.codigo || (e instanceof SyntaxError ? 400 : 500);
    if (codigo >= 500) console.error(e.message);
    if (res.headersSent) res.end(); else responder(res, codigo);
  });
});
servidor.listen(config.puerto, () => {
  console.log(`Marcador en el puerto ${servidor.address().port}. Datos en ${config.carpeta}`);
  if (config.clave.length < 12) console.warn('Falta CLAVE_ANOTAR (12 caracteres o más): nadie podrá anotar.');
});
function salir() { envivo.cerrar(); servidor.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); }
process.on('SIGTERM', salir);
process.on('SIGINT', salir);
