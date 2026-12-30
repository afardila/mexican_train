'use strict';
/* Lee las fichas de una foto con la API de Claude. Solo funciona con ANTHROPIC_API_KEY. La foto no se guarda. */
const MODELOS = { default: 'claude-sonnet-5-6', complex: 'claude-opus-5-6' };
const INSTRUCCION =
  'La imagen muestra las fichas de dominó que le quedaron a un jugador al final de una ronda de tren mexicano ' +
  '(doble 12: cada mitad va de 0 a 12 puntos). Cuenta los puntos de las dos mitades de cada ficha visible boca arriba; ' +
  'una mitad en blanco vale 0. Ignora las fichas boca abajo, cortadas o ilegibles y menciónalo en "nota". ' +
  'Cuenta con cuidado, ficha por ficha. Responde solo con JSON: {"fichas":[[a,b],...],"nota":"texto breve o vacío"}. No sumes.';

const fallo = (codigo, texto) => Object.assign(new Error(texto), { codigo });

async function leerFichas({ claveApi, foto, tipo, nivel }) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal: AbortSignal.timeout(60000),
    headers: { 'content-type': 'application/json', 'x-api-key': claveApi, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: MODELOS[nivel] || MODELOS.default,
      max_tokens: 4000,
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: tipo, data: foto.toString('base64') } },
        { type: 'text', text: INSTRUCCION }
      ] }]
    })
  });
  if (!r.ok) throw fallo(r.status === 429 ? 429 : 502, 'La API respondió ' + r.status);
  const texto = ((await r.json()).content || []).map(c => c.text || '').join('');
  try { return JSON.parse(texto.match(/\{[\s\S]*\}/)[0]); } catch { throw fallo(422, 'Respuesta sin JSON'); }
}

module.exports = { leerFichas };
