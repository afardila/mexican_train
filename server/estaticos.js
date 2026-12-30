'use strict';
/* Carga public/ en memoria al arrancar: solo se puede pedir lo que está ahí. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const SEGURIDAD = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'x-robots-tag': 'noindex',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(self), microphone=(self), geolocation=()',
  'content-security-policy': [
    "default-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com',
    "img-src 'self' data: blob:", "media-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"
  ].join('; ')
};

function cargarEstaticos(carpeta) {
  const archivos = {};
  for (const f of fs.readdirSync(carpeta, { recursive: true })) {
    const tipo = TIPOS[path.extname(f)];
    if (!tipo) continue;
    const cuerpo = fs.readFileSync(path.join(carpeta, f));
    const url = '/' + f.split(path.sep).join('/');
    archivos[url === '/index.html' ? '/' : url] = { tipo, cuerpo, etag: '"' + crypto.createHash('sha1').update(cuerpo).digest('hex') + '"' };
  }
  return function servir(req, res, ruta) {
    const a = Object.hasOwn(archivos, ruta) && archivos[ruta];
    if (!a) return false;
    const h = { ...SEGURIDAD, 'content-type': a.tipo, etag: a.etag, 'cache-control': 'no-cache' };
    if (req.headers['if-none-match'] === a.etag) { res.writeHead(304, h); res.end(); }
    else { res.writeHead(200, h); res.end(req.method === 'HEAD' ? undefined : a.cuerpo); }
    return true;
  };
}

module.exports = { cargarEstaticos };
