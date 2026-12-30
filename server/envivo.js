'use strict';
/* Transmite los cambios a todos los que tienen la página abierta (Server-Sent Events). */
function crearEnVivo(max) {
  const visitantes = new Set();
  const enviar = (res, evento, datos) => res.write(`event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`);
  const latido = setInterval(() => { for (const v of visitantes) enviar(v, 'ping', 0); }, 15000);
  latido.unref();

  return {
    cuantos: () => visitantes.size,
    entrar(res, docs) {
      if (visitantes.size >= max) return false;
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store, no-transform',
        'x-accel-buffering': 'no'
      });
      res.write('retry: 2000\n\n');
      enviar(res, 'all', docs);
      visitantes.add(res);
      res.on('close', () => visitantes.delete(res));
      return true;
    },
    avisar(ruta, data) { for (const v of visitantes) enviar(v, 'doc', { path: ruta, data }); },
    cerrar() { clearInterval(latido); for (const v of visitantes) v.end(); }
  };
}

module.exports = { crearEnVivo };
