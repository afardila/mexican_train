'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const CLAVE = 'clave-de-prueba-123';
const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'tren-'));
let proceso, base;

function arrancar() {
  return new Promise((ok, no) => {
    proceso = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT: '', DATA_DIR: carpeta, CLAVE_ANOTAR: CLAVE, ANTHROPIC_API_KEY: '', SEED_JSON: '' } });
    proceso.stdout.once('data', d => { base = 'http://localhost:' + /puerto (\d+)/.exec(d)[1]; ok(); });
    proceso.once('error', no);
  });
}
const poner = (ruta, datos, clave = CLAVE) => fetch(base + '/api/doc/' + ruta, { method: 'PUT', headers: { 'x-clave': clave }, body: typeof datos === 'string' ? datos : JSON.stringify(datos) }).then(r => r.status);
const partida = t => ({ json: JSON.stringify({ v: 2, t }), t });

test('servidor', async t => {
  await arrancar();
  t.after(() => { proceso.kill(); fs.rmSync(carpeta, { recursive: true, force: true }); });

  await t.test('entrega la página y sus archivos, y nada más', async () => {
    for (const r of ['/', '/css/estilos.css', '/js/app.js', '/js/conexion.js', '/js/dictado.js', '/js/ajuste.js', '/icono.svg', '/salud']) assert.equal((await fetch(base + r)).status, 200, r);
    for (const r of ['/package.json', '/server/index.js', '/..%2fpackage.json', '/__proto__']) assert.equal((await fetch(base + r)).status, 404, r);
  });
  await t.test('sin la clave no se puede anotar', async () => {
    assert.equal(await poner('partida/actual', partida(1), 'otra'), 403);
    assert.deepEqual(await (await fetch(base + '/api/permiso')).json(), { anotar: false, fotos: false });
  });
  await t.test('rechaza datos malos y versiones viejas', async () => {
    assert.equal(await poner('partida/actual', 'no es json'), 400);
    assert.equal(await poner('otra/cosa', partida(1)), 400);
    assert.equal(await poner('partida/actual', partida(10)), 200);
    assert.equal(await poner('partida/actual', partida(9)), 409);
  });
  await t.test('quien mira recibe el cambio al momento', async () => {
    const corte = new AbortController();
    const lector = (await fetch(base + '/api/live', { signal: corte.signal })).body.getReader();
    const texto = new TextDecoder();
    let todo = '';
    const hasta = async re => { while (!re.test(todo)) todo += texto.decode((await lector.read()).value, { stream: true }); };
    await hasta(/event: all/);
    await poner('partida/actual', partida(20));
    await hasta(/event: doc[\s\S]*"t":20/);
    corte.abort();
  });
  await t.test('la partida sigue ahí después de reiniciar', async () => {
    await new Promise(ok => { proceso.once('exit', ok); proceso.kill(); });
    await arrancar();
    assert.equal(await poner('partida/actual', partida(15)), 409);
  });
});
