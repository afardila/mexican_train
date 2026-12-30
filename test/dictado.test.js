'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const leer = require('../public/js/dictado.js');

const FAMILIA = ['Sofi hija', 'Tia Esperanza', 'Pipe', 'Lina', 'Ale'];
const CASOS = [
  ['nombres y números', 'Sofi 6 Tía Esperanza 12 Pipe 8 Lina 9 Ale 20', { 0: 6, 1: 12, 2: 8, 3: 9, 4: 20 }],
  ['números en palabras', 'Pipe ciento veintitrés, Lina treinta y cinco', { 2: 123, 3: 35 }],
  ['una sola parte del nombre', 'Esperanza 12', { 1: 12 }],
  ['nombre mal oído', 'día Esperanza 12', { 1: 12 }],
  ['quien se pega queda en cero', 'Tía Esperanza se pegó', { 1: 0 }],
  ['los demás', 'Pipe 14 y los demás cero', { 0: 0, 1: 0, 2: 14, 3: 0, 4: 0 }],
  ['corrección', 'Lina 12 no perdón 15', { 3: 15 }],
  ['número antes del nombre', '12 Pipe, 0 Lina', { 2: 12, 3: 0 }]
];
for (const [nombre, texto, esperado] of CASOS) {
  test(nombre, () => assert.deepEqual(leer(texto, FAMILIA).vals, esperado));
}
test('un nombre desconocido no se adivina', () => {
  const r = leer('Rosalía 12', FAMILIA);
  assert.deepEqual(r.vals, {});
  assert.deepEqual(r.lost, [12]);
});
