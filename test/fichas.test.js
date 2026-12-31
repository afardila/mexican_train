'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const detectar = require('../docs/js/fichas.js');

/* dibuja fichas blancas con puntos de color sobre una mesa; luz(x) simula una sombra */
function foto(fichas, { mesa = [70, 45, 30], luz = () => 1 } = {}) {
  const W = 900, H = 600, px = new Uint8ClampedArray(W * H * 4);
  const POS = { 0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8], 7: [0, 2, 3, 4, 5, 6, 8], 8: [0, 1, 2, 3, 5, 6, 7, 8], 9: [0, 1, 2, 3, 4, 5, 6, 7, 8] };
  const COLOR = [[20, 20, 20], [30, 90, 200], [200, 30, 40], [240, 160, 20], [20, 160, 150]];
  const pon = (x, y, c) => { const i = (y * W + x) * 4, k = luz(x / W); px[i] = c[0] * k; px[i + 1] = c[1] * k; px[i + 2] = c[2] * k; px[i + 3] = 255; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) pon(x, y, mesa);
  fichas.forEach(([a, b], n) => {
    const x0 = 40 + (n % 4) * 210, y0 = 40 + Math.floor(n / 4) * 130;
    for (let y = 0; y < 90; y++) for (let x = 0; x < 180; x++) pon(x0 + x, y0 + y, Math.abs(x - 90) < 3 && y > 10 && y < 80 ? [15, 15, 15] : [238, 236, 228]);
    [a, b].forEach((v, lado) => POS[v].forEach(p => {
      const cx = x0 + lado * 90 + 20 + (p % 3) * 25, cy = y0 + 20 + Math.floor(p / 3) * 25;
      for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) if (x * x + y * y <= 64) pon(cx + x, cy + y, COLOR[v % 5]);
    }));
  });
  return [px, W, H];
}
const suma = f => f.reduce((t, [a, b]) => t + a + b, 0);
const MANO = [[6, 4], [9, 9], [0, 0], [5, 1], [8, 3], [7, 2], [0, 9]];

test('cuenta todos los puntos y no la línea del centro', () => assert.equal(detectar(...foto(MANO)).length, suma(MANO)));
test('aguanta una sombra', () => assert.equal(detectar(...foto(MANO, { luz: x => (x > 0.5 ? 0.5 : 1) })).length, suma(MANO)));
test('funciona sobre un mantel claro', () => assert.equal(detectar(...foto(MANO, { mesa: [205, 205, 200] })).length, suma(MANO)));
test('una ficha blanca doble da cero', () => assert.equal(detectar(...foto([[0, 0]])).length, 0));
test('sin fichas da cero', () => assert.equal(detectar(...foto([])).length, 0));
