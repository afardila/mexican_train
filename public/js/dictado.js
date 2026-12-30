/* Convierte lo dictado en puntos por jugador. No depende de la página, así se puede probar aparte.
   leerDictado("Kathe 12, Sofi cero", ["Kathe", "Sofi"]) -> { vals: {0: 12, 1: 0}, lost: [], ... } */
(function (root) {
  'use strict';

  /* dictado: "Kathe 12, Sofi cero, Fabián veinticinco" */
  var NUM = { cero: 0, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
    dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
    treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
    cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900 };
  var ZERO = { pego: 1, gano: 1, cerro: 1, domino: 1, nada: 1 };
  var REST = { demas: 1, resto: 1, otros: 1 };
  var FIX = { no: 1, perdon: 1, digo: 1, mejor: 1, corrijo: 1, corrige: 1 };
  var FILL = {};
  'a al el la los las le les y e o de del con se que quedo quedaron queda tiene tuvo tienen lleva puntos punto para por son es fueron fue hizo saco un una en su sus total ronda jugador jugadora anota ponle pon dale todos ahora luego despues sigue ella ello eso'.split(' ').forEach(function (w) { FILL[w] = 1; });
  function plain(x) { return String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function words(x) { return plain(x).replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').split(/[^a-z0-9]+/).filter(Boolean); }
  function phon(w) {
    return w.replace(/ph/g, 'f').replace(/th/g, 't').replace(/ch/g, '1').replace(/sh/g, '1').replace(/h/g, '').replace(/ll/g, 'y').replace(/qu(?=[ei])/g, 'k')
      .replace(/c(?=[eiy])/g, 's').replace(/[cq]/g, 'k').replace(/z/g, 's').replace(/g(?=[ei])/g, 'j').replace(/v/g, 'b').replace(/x/g, 'ks').replace(/y/g, 'i').replace(/w/g, 'u').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/(.)\1+/g, '$1');
  }
  function lev(a, b) {
    var d = [], i, j;
    for (j = 0; j <= b.length; j++) d[j] = j;
    for (i = 1; i <= a.length; i++) {
      var prev = d[0]; d[0] = i;
      for (j = 1; j <= b.length; j++) { var t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
    }
    return d[b.length];
  }
  function numAt(w, i) {
    if (/^\d+$/.test(w[i])) return w[i].length <= 3 ? { v: +w[i], n: 1 } : null;
    if ((w[i] === 'un' || w[i] === 'una') && w[i + 1] === 'punto') return { v: 1, n: 2 };
    var a = NUM[w[i]], n = 1;
    if (a === undefined) return null;
    if (a >= 100 && NUM[w[i + n]] > 0 && NUM[w[i + n]] < 100) { a += NUM[w[i + n]]; n++; }
    var last = NUM[w[i + n - 1]];
    if (last >= 20 && last < 100 && last % 10 === 0) {
      var k = w[i + n] === 'y' ? 1 : 0, u = NUM[w[i + n + k]];
      if (u > 0 && u < 10) { a += u; n += k + 1; }
    }
    return { v: a, n: n };
  }
  function sim(said, name) {
    if (said === name) return 1;
    if (/^\d+$/.test(name) || NUM[name] !== undefined) return (NUM[said] === +name || NUM[name] === +said) && said !== '' ? 1 : 0;
    if (/^\d+$/.test(said)) return 0;
    var a = phon(said), b = phon(name);
    if (a === b) return 0.97;
    if (FILL[said] || NUM[said] !== undefined || ZERO[said] || REST[said] || FIX[said]) return 0;
    var mn = Math.min(a.length, b.length);
    if (mn >= 3 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) return 0.85;
    if (mn < 4) return 0;
    var q = 1 - lev(a, b) / Math.max(a.length, b.length);
    return q >= 0.7 ? q * 0.9 : 0;
  }
  function known(x) { return FILL[x] || ZERO[x] || REST[x] || FIX[x] || NUM[x] !== undefined || /^\d+$/.test(x); }
  /* nombre que empieza en la palabra i: completo, cualquiera de sus palabras ("Esperanza" por "Tia Esperanza")
     o pegado/partido por el dictado. Una parte que también es de otro jugador queda como dudosa. */
  function nameAt(w, i, names) {
    var best = null;
    function offer(c) {
      if (!best || c.cov > best.cov || (c.cov === best.cov && c.s > best.s)) best = c;
      else if (c.cov === best.cov && c.s === best.s && c.p !== best.p) best.tie = true;
    }
    names.forEach(function (t, p) {
      if (!t.length) return;
      for (var j = 0; j < t.length; j++) {
        var sc = 0, k = 0, useful = false;
        while (j + k < t.length && i + k < w.length) {
          var q = sim(w[i + k], t[j + k]);
          if (!q) break;
          if (t[j + k] !== 'jugador' && !known(t[j + k]) && t[j + k].length > 2) useful = true;
          sc += q; k++;
        }
        if (k && (k === t.length || useful)) offer({ p: p, n: k, cov: k, s: sc / k - (k === t.length ? 0 : 0.05), full: k === t.length, tie: false });
      }
      [1, 2].forEach(function (m) {
        if (i + m > w.length) return;
        var said = w.slice(i, i + m);
        if (known(said[m - 1]) || (m === 2 && known(said[0]) && said[0].length > 2)) return;
        t.concat(t.length > 1 ? [t.join('')] : []).forEach(function (one, x) {
          if ((m === 1 && x < t.length) || one.length < 5 || /\d/.test(one)) return;
          var a = phon(said.join('')), b = phon(one), r = 1 - lev(a, b) / Math.max(a.length, b.length);
          if (r >= 0.8) offer({ p: p, n: m, cov: x === t.length ? t.length : 1, s: r * 0.9, full: true, tie: false });
        });
      });
    });
    return best;
  }
  function parseDict(text, playerNames) {
    var w = words(text), names = playerNames.map(words), ev = [], i = 0, from = 0, heard = {}, vals = {}, lost = [], dup = false;
    while (i < w.length) {
      var nm = nameAt(w, i, names), nu = numAt(w, i);
      if (nm && (!nu || nm.s >= 0.97) && !nm.tie) { ev.push({ k: 'name', p: nm.p, and: w[i - 1] === 'y' }); i += nm.n; }
      else if (nm && nm.tie && !nu) { ev.push({ k: 'tie' }); if (nm.full) dup = true; i += nm.n; }
      else if (nu) { ev.push({ k: 'num', v: nu.v }); heard[nu.v] = w.slice(from, i + nu.n).slice(-6).join(' '); i += nu.n; from = i; }
      else { if (ZERO[w[i]]) ev.push({ k: 'num', v: 0, z: true }); else if (REST[w[i]]) ev.push({ k: 'rest' }); else if (FIX[w[i]]) ev.push({ k: 'fix' }); i++; }
    }
    var core = ev.filter(function (e) { return e.k === 'name' || e.k === 'num'; }), cur = [], open = false, fix = false;
    if (core.length > 1 && core[0].k === 'num' && core[core.length - 1].k === 'name') {      // "12 Kathe, 0 Sofi"
      var pend = null;
      core.forEach(function (e) { if (e.k === 'num') { if (pend !== null) lost.push(pend); pend = e.v; } else if (pend !== null) { vals[e.p] = pend; pend = null; } });
      if (pend !== null) lost.push(pend);
      return { vals: vals, lost: lost, dup: dup, heard: heard };
    }
    var rest = null;
    ev.forEach(function (e, x) {
      if (e.k === 'name') { if (open && e.and && ev[x - 1].k === 'name') cur.push(e.p); else cur = [e.p]; open = true; fix = false; }
      else if (e.k === 'tie') { cur = []; open = false; }
      else if (e.k === 'rest') { cur = 'rest'; open = true; }
      else if (e.k === 'fix') fix = true;
      else if (cur === 'rest' && open) { rest = e.v; open = false; }
      else if (cur !== 'rest' && cur.length && (open || fix)) { cur.forEach(function (p) { vals[p] = e.v; }); open = !!e.z; fix = false; }
      else if (cur !== 'rest' && cur.length && vals[cur[0]] === e.v) { /* repitió el mismo número */ }
      else if (!e.z) lost.push(e.v);
    });
    if (rest !== null) playerNames.forEach(function (_, p) { if (!(p in vals)) vals[p] = rest; });
    return { vals: vals, lost: lost, dup: dup, heard: heard };
  }

  root.leerDictado = parseDict;
  if (typeof module !== 'undefined' && module.exports) module.exports = parseDict;
})(typeof window !== 'undefined' ? window : globalThis);
