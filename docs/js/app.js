/* Marcador: rondas, puntajes, podio, gráfica, historial, cámara y dictado. */
(function () {
  'use strict';

  var ROUNDS = 13, MIN_P = 2, MAX_P = 10, NAME_MAX = 14, SERIES = 10;
  var KEY = 'trenmx.partida.v1', KEY_H = 'trenmx.juegos.v1', KEY_T = 'trenmx.borrados.v1', KEY_D = 'trenmx.borrador.v1', KEY_F = 'trenmx.foto.v1';
  var DEFAULT_NAMES = ['Jugador 1', 'Jugador 2', 'Jugador 3', 'Jugador 4', 'Jugador 5'];
  var CAM_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 8h3l1.6-2h6.8L17 8h3v11H4z"/><circle cx="12" cy="13.2" r="3.4"/></svg>';
  var NOTA_VIVO = 'Estás viendo la partida en vivo. Se actualiza sola; solo quien la lleva puede anotar.';
  var CAM_OFF = 'La cámara no está permitida. Revisa el permiso de cámara del navegador, o sube una foto.';
  var PHOTO_PROMPT = 'La imagen muestra las fichas de dominó que le quedaron a un jugador al final de una ronda de tren mexicano (juego doble 12: cada mitad de una ficha va de 0 a 12 puntos). ' +
    'Cuenta los puntos de cada ficha visible boca arriba: son los puntos de sus dos mitades, y una mitad en blanco vale 0. ' +
    'Ignora las fichas boca abajo, cortadas o que no se puedan leer, y menciónalo en "nota". Cuenta con cuidado, ficha por ficha. ' +
    'Responde solo con JSON: {"fichas":[[a,b],...],"nota":"texto breve o vacío"}. Ejemplo: {"fichas":[[6,4],[12,0]],"nota":""}. No sumes: el total lo calcula la página.';

  function pips(i) { return 12 - i; }
  function label(i) { return pips(i) + '-' + pips(i); }
  function clamp(i) { return Math.max(0, Math.min(ROUNDS - 1, i)); }
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function reduced() { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function cleanInt(x) { x = parseInt(x, 10); return x >= 0 ? Math.min(x, 999) : 0; }

  function fmtDate(ms) {
    try { return new Date(ms).toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); }
    catch (e) { return new Date(ms).toISOString().slice(0, 10); }
  }
  function fmtTime(ms) {
    try { return new Date(ms).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' }); }
    catch (e) { return ''; }
  }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  /* partida en curso: rounds guarda, por índice de ronda (0 = 12-12 ... 12 = 0-0), un puntaje por jugador */
  function freshState(cur, names) {
    return { v: 2, t: 0, cur: cur, started: 0, names: (names || DEFAULT_NAMES).slice(), rounds: {} };
  }
  function normalize(s) {
    if (!s || (s.v !== 1 && s.v !== 2)) return null;
    var out = freshState(0, null);
    out.t = Math.max(0, +s.t || 0);
    var cur = parseInt(s.cur, 10);
    out.cur = (cur >= 0 && cur < ROUNDS) ? cur : 0;
    out.started = Math.max(0, +s.started || 0);
    if (Array.isArray(s.names) && s.names.length >= MIN_P) {
      out.names = s.names.slice(0, MAX_P).map(function (x) { return String(x == null ? '' : x).slice(0, NAME_MAX); });
    }
    var n = out.names.length;
    if (s.rounds && typeof s.rounds === 'object') {
      for (var i = 0; i < ROUNDS; i++) {
        var r = s.rounds[String(i)];
        if (Array.isArray(r)) {
          var row = [];
          for (var p = 0; p < n; p++) row.push(cleanInt(r[p]));
          out.rounds[i] = row;
        }
      }
    }
    return out;
  }

  /* partidas terminadas: nombres y puntajes quedan tal como estaban al terminar */
  function normGame(g) {
    if (!g || typeof g !== 'object') return null;
    var id = String(g.id || '');
    if (!/^[a-z0-9]{4,40}$/.test(id)) return null;
    if (!Array.isArray(g.names) || g.names.length < MIN_P || g.names.length > MAX_P) return null;
    var n = g.names.length;
    var out = {
      id: id,
      started: Math.max(0, +g.started || 0),
      ended: Math.max(0, +g.ended || 0),
      names: g.names.map(function (x, i) { return String(x == null ? '' : x).trim().slice(0, NAME_MAX) || ('Jugador ' + (i + 1)); }),
      rounds: [],
      up: !!g.up
    };
    if (!out.ended) return null;
    if (!out.started) out.started = out.ended;
    for (var i = 0; i < ROUNDS; i++) {
      var r = Array.isArray(g.rounds) ? g.rounds[i] : null;
      if (Array.isArray(r)) {
        var row = [];
        for (var p = 0; p < n; p++) row.push(cleanInt(r[p]));
        out.rounds.push(row);
      } else out.rounds.push(null);
    }
    return out;
  }
  function gameJson(g) { return JSON.stringify({ id: g.id, started: g.started, ended: g.ended, names: g.names, rounds: g.rounds }); }
  function gameStats(g) {
    var n = g.names.length, t = [], played = 0, p, i;
    for (p = 0; p < n; p++) t.push(0);
    for (i = 0; i < ROUNDS; i++) {
      var r = g.rounds[i];
      if (r) { played++; for (p = 0; p < n; p++) t[p] += r[p]; }
    }
    var order = t.map(function (_, k) { return k; }).sort(function (a, b) { return t[a] - t[b] || a - b; });
    var min = t[order[0]];
    var winners = order.filter(function (k) { return t[k] === min; }).map(function (k) { return g.names[k]; });
    return { t: t, played: played, order: order, min: min, winners: winners };
  }
  function pts(n) { return n + (n === 1 ? ' punto' : ' puntos'); }
  function winnerText(st) {
    return (st.winners.length > 1 ? 'Empatan ' : 'Gana ') + st.winners.join(' y ') + ' con ' + pts(st.min);
  }

  var state = freshState(0);
  var hist = [];                           // partidas terminadas
  var tomb = {};                           // partidas eliminadas que aún pueden estar en la base de datos
  var ui = { sel: 0, dirty: false, navigated: false, shown: -1, dbOk: false, gamesOk: false, db: null, ref: null, timer: null,
             readOnly: false, noLive: false, tab: 0, cs: { sel: -1, hl: -1 },
             pendingRemove: -1, pendingDel: '', delTimer: null, open: {}, discardAsk: false,
             photoFor: -1, photo: { p: -1, ctl: null }, sampleP: null,
             camOff: false, stream: null, camReq: 0, dns: null, dict: null };
  var refs = { chips: [], inputs: [], labels: [], nameInputs: [], rmBtns: [], cams: [], pres: [] };

  function np() { return state.names.length; }
  function has(i) { return !!state.rounds[i]; }
  function finished() { for (var i = 0; i < ROUNDS; i++) if (!has(i)) return false; return true; }
  function playedCount() { var n = 0; for (var i = 0; i < ROUNDS; i++) if (has(i)) n++; return n; }
  function totals() {
    var t = [], p, i;
    for (p = 0; p < np(); p++) t.push(0);
    for (i = 0; i < ROUNDS; i++) {
      var r = state.rounds[i];
      if (r) for (p = 0; p < np(); p++) t[p] += r[p];
    }
    return t;
  }
  function pname(p) { return String(state.names[p] || '').trim() || ('Jugador ' + (p + 1)); }

  /* fichas: puntos dibujados como círculos, solo con números calculados aquí */
  var P3 = { 0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8], 7: [0, 2, 3, 4, 5, 6, 8], 8: [0, 1, 2, 3, 5, 6, 7, 8], 9: [0, 1, 2, 3, 4, 5, 6, 7, 8] };
  var P4 = { 10: [0, 2, 3, 4, 5, 6, 7, 8, 9, 11], 11: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11], 12: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
  function halfSVG(p) {
    var three = p <= 9, cells = three ? P3[p] : P4[p];
    var cols = [25, 50, 75], rows = three ? [25, 50, 75] : [17, 39, 61, 83], r = three ? 9 : 7.5;
    var s = '<svg class="half" viewBox="0 0 100 100" aria-hidden="true" focusable="false">';
    cells.forEach(function (c) {
      s += '<circle cx="' + cols[c % 3] + '" cy="' + rows[Math.floor(c / 3)] + '" r="' + r + '"/>';
    });
    return s + '</svg>';
  }

  /* guardado local */
  function persistLocal() { if (ui.readOnly) return; try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function persistHist() { try { localStorage.setItem(KEY_H, JSON.stringify(hist)); } catch (e) {} }
  function persistTomb() { try { localStorage.setItem(KEY_T, JSON.stringify(tomb)); } catch (e) {} }
  function loadLocal() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var s = normalize(JSON.parse(raw)); if (s) state = s; }
    } catch (e) {}
    try {
      var h = JSON.parse(localStorage.getItem(KEY_H) || '[]');
      if (Array.isArray(h)) hist = h.map(normGame).filter(Boolean);
    } catch (e) {}
    try {
      var t = JSON.parse(localStorage.getItem(KEY_T) || '{}');
      if (t && typeof t === 'object') Object.keys(t).forEach(function (id) { if (/^[a-z0-9]{4,40}$/.test(id)) tomb[id] = 1; });
    } catch (e) {}
  }
  function touch() {
    state.t = Math.max(Date.now(), state.t + 1);
    persistLocal();
    scheduleDb();
  }

  /* guardado compartido: la partida en curso es un documento; cada partida terminada es otro.
     Quien solo puede leer recibe los cambios al momento y no escribe nada. */
  function setSync(s) {
    if (ui.readOnly) s = 'live';
    var node = refs.sync;
    node.dataset.s = s;
    node.textContent = s === 'live' ? 'En vivo · solo lectura' : s === 'synced' ? 'Sincronizado' : s === 'saving' ? 'Guardando…' : 'Guardado aquí';
  }
  function setNote(text) {
    refs['live-note'].textContent = text || '';
    refs['live-note'].hidden = !text;
  }
  function applyMode() {
    var ro = ui.readOnly;
    document.body.classList.toggle('ro', ro);
    refs.entry.hidden = ro;
    refs['new-game'].hidden = ro;
    refs.end.hidden = ro;
    refs['key-open'].hidden = !ro;
    refs.fix.hidden = ro;
    refs.prev.style.visibility = ro ? 'hidden' : '';
    refs.next.style.visibility = ro ? 'hidden' : '';
    refs.chips.forEach(function (b) { b.disabled = ro; });
    refs['hist-help'].textContent = ro ? 'Las rondas aparecen aquí en cuanto se anotan.' : 'Toca una ronda para anotarla o corregirla.';
    if (ro) {
      ui.sel = state.cur;
      setSync('live');
      setNote(NOTA_VIVO);
    } else if (ui.noLive) {
      setNote('No hay conexión en vivo. Lo que ves se guarda solo en este dispositivo. Revisa tu conexión y vuelve a cargar la página.');
    } else setNote('');
    renderAll();
    renderGames();
  }
  function scheduleDb() {
    if (!ui.ref || !ui.dbOk || ui.readOnly) return;
    clearTimeout(ui.timer);
    ui.timer = setTimeout(writeDb, 500);
  }
  function writeDb() {
    if (!ui.ref || !ui.dbOk || ui.readOnly) return;
    setSync('saving');
    var payload = { json: JSON.stringify(state), t: state.t };
    Promise.resolve().then(function () { return ui.ref.set(payload); })
      .then(function () { setSync('synced'); }, function () { setSync('local'); });
  }
  function adopt(remote) {
    var rebuild = remote.names.length !== refs.inputs.length;
    var seguia = ui.sel === state.cur && !ui.dirty, faltaba = !has(ui.sel);   // si iba en la ronda en juego, avanza con ella
    state = remote;
    persistLocal();
    if (ui.readOnly || !ui.navigated || seguia) ui.sel = state.cur;
    if (rebuild) buildPlayers();
    if (!ui.dirty || rebuild) loadInputs();
    else if (faltaba && has(ui.sel)) setMsg('La ' + label(ui.sel) + ' ya se anotó en otro celular. Si guardas, reemplazas esos puntos.', true);
    renderAll();
  }
  function findGame(id) { for (var i = 0; i < hist.length; i++) if (hist[i].id === id) return hist[i]; return null; }
  function uploadGame(g) {
    if (!ui.db || ui.readOnly) return;
    Promise.resolve().then(function () { return ui.db.doc('juegos/' + g.id).set({ json: gameJson(g), ended: g.ended }); })
      .then(function () { g.up = true; persistHist(); }, function () {});
  }
  function removeRemote(id) {
    if (!ui.db || ui.readOnly) return;
    Promise.resolve().then(function () { return ui.db.doc('juegos/' + id).delete(); })
      .then(function () { delete tomb[id]; persistTomb(); }, function () {});
  }
  function onGames(snap) {
    var cache = !!(snap.metadata && snap.metadata.fromCache), remote = {}, changed = false;
    (snap.docs || []).forEach(function (d) {
      try { var g = normGame(JSON.parse(d.data().json)); if (g) remote[g.id] = g; } catch (e) {}
    });
    Object.keys(remote).forEach(function (id) {
      if (tomb[id]) return;
      var mine = findGame(id);
      if (!mine) { remote[id].up = true; hist.push(remote[id]); changed = true; }
      else if (!mine.up) { mine.up = true; changed = true; }
    });
    if (!cache) {
      ui.gamesOk = true;
      if (ui.readOnly) {                         // quien mira ve exactamente lo que hay: si se eliminó una partida, desaparece
        var antes = hist.length;
        hist = hist.filter(function (g) { return remote[g.id]; });
        if (hist.length !== antes) changed = true;
      }
      if (!ui.readOnly) {
        Object.keys(tomb).forEach(function (id) {
          if (remote[id]) removeRemote(id); else { delete tomb[id]; persistTomb(); }
        });
        hist.forEach(function (g) { if (!g.up) uploadGame(g); });
      }
    }
    if (changed) { persistHist(); renderGames(); }
  }
  async function resolvePerm() {
    var canWrite = null;
    try {
      var user = await Promise.race([
        Promise.resolve(window.claude.use('user')),
        new Promise(function (r) { setTimeout(function () { r(null); }, 6000); })
      ]);
      if (user && user.can) canWrite = await user.can('data.write');
    } catch (e) { canWrite = null; }
    ui.readOnly = (canWrite === false);
    applyMode();
  }
  function showNoLive() { ui.noLive = true; applyMode(); }
  async function initDb() {
    if (!(window.claude && window.claude.use)) { showNoLive(); return; }
    var db = null;
    try { db = await window.claude.use('db'); } catch (e) { db = null; }
    if (!db) { showNoLive(); return; }
    ui.db = db;
    await resolvePerm();
    try {
      ui.ref = db.doc('partida/actual');
      var wait = setTimeout(function () { if (!ui.dbOk) setSync('local'); }, 10000);
      ui.ref.onSnapshot(function (snap) {
        var cache = !!(snap.metadata && snap.metadata.fromCache);
        var remote = null;
        if (snap.exists) {
          try {
            var d = snap.data();
            remote = normalize(JSON.parse(d.json));
            if (remote) remote.t = Math.max(+d.t || 0, remote.t);
          } catch (e) { remote = null; }
        }
        if (remote && (ui.readOnly ? remote.t !== state.t : remote.t > state.t)) adopt(remote);
        if (!cache) {
          ui.dbOk = true;
          clearTimeout(wait);
          if (ui.readOnly) {
            setSync('live');
            setNote(remote ? NOTA_VIVO : 'Todavía no hay una partida en vivo para mostrar.');
          } else if ((!remote || remote.t < state.t) && state.t > 0) writeDb();
          else setSync('synced');
        }
      }, function () { setSync('local'); });
    } catch (e) { ui.ref = null; }
    try { db.collection('juegos').onSnapshot(onGames, function () {}); } catch (e) {}
  }

  /* pestañas: se usan en el historial de rondas y dentro de cada partida guardada */
  function setupTabs(tabs, panels, onShow) {
    function show(i, focus) {
      tabs.forEach(function (t, k) {
        var on = k === i;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        panels[k].hidden = !on;
      });
      if (focus) tabs[i].focus();
      if (onShow) onShow(i);
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { show(i, false); });
      t.addEventListener('keydown', function (e) {
        var k = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : -1;
        if (k >= 0) { e.preventDefault(); show(k, true); }
      });
    });
    return show;
  }

  /* gráfica de líneas: puntos acumulados después de cada ronda anotada */
  function niceStep(maxV) {
    var raw = Math.max(1, maxV) / 4, pow = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / pow;
    var m = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
    return Math.max(1, m * pow);
  }
  function buildChart(names, rounds, cs) {
    var n = names.length, cum = [], run = [], played = [], i, p;
    for (p = 0; p < n; p++) run.push(0);
    for (i = 0; i < ROUNDS; i++) {
      var r = rounds[i];
      if (r) { for (p = 0; p < n; p++) run[p] += r[p]; cum[i] = run.slice(); played.push(i); } else cum[i] = null;
    }
    var box = el('div', 'chart');
    if (!played.length) {
      box.appendChild(el('p', 'empty', 'Anota una ronda para ver cómo van los puntos.'));
      return box;
    }
    if (played.indexOf(cs.sel) < 0) cs.sel = played[played.length - 1];
    if (cs.hl >= n) cs.hl = -1;
    var maxV = 0;
    played.forEach(function (k) { cum[k].forEach(function (v) { if (v > maxV) maxV = v; }); });
    var step = niceStep(maxV), top = Math.max(step, Math.ceil(maxV / step) * step);
    var W = 360, H = 240, L = 36, R = 16, T = 14, B = 30, pw = W - L - R, ph = H - T - B;
    function X(k) { return L + pw * k / (ROUNDS - 1); }
    function Y(v) { return T + ph * (1 - v / top); }
    var svgHost = el('div', 'chart-svg'), readout = el('div', 'chart-read'), focusP = -1;
    svgHost.tabIndex = 0;
    svgHost.setAttribute('aria-label', 'Gráfica de puntos. Usa las flechas para cambiar de ronda.');

    function draw() {
      var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Puntos acumulados por ronda">', v, k;
      for (v = 0; v <= top; v += step) {
        var y = Y(v);
        s += '<line class="gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>' +
             '<text class="ax" x="' + (L - 6) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end">' + v + '</text>';
      }
      for (k = 0; k < ROUNDS; k++) {
        s += '<text class="ax" x="' + X(k).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle">' + pips(k) + '</text>';
      }
      s += '<line class="selx" x1="' + X(cs.sel).toFixed(1) + '" x2="' + X(cs.sel).toFixed(1) + '" y1="' + T + '" y2="' + (T + ph) + '"/>';
      var ids = [];
      for (p = 0; p < n; p++) if (p !== cs.hl) ids.push(p);
      if (cs.hl >= 0) ids.push(cs.hl);
      ids.forEach(function (q) {
        var dim = cs.hl >= 0 && cs.hl !== q, col = 'var(--s' + (q % SERIES) + ')';
        var pts = played.map(function (m) { return X(m).toFixed(1) + ',' + Y(cum[m][q]).toFixed(1); }).join(' ');
        s += '<polyline class="ln' + (dim ? ' dim' : '') + '" style="stroke:' + col + '" points="' + pts + '"/>';
        played.forEach(function (m) {
          var rr = m === cs.sel ? 5 : (m === played[played.length - 1] ? 4.5 : 3);
          s += '<circle class="pt' + (dim ? ' dim' : '') + '" style="fill:' + col + '" cx="' + X(m).toFixed(1) + '" cy="' + Y(cum[m][q]).toFixed(1) + '" r="' + rr + '"/>';
        });
      });
      s += '<rect class="hit" x="' + L + '" y="' + T + '" width="' + pw + '" height="' + ph + '"/></svg>';
      svgHost.innerHTML = s;

      readout.textContent = '';
      readout.appendChild(el('div', 'rd-h', 'Después de la ' + label(cs.sel) + ' · toca un nombre para resaltar su línea'));
      var grid = el('div', 'lgs'), now = cum[cs.sel];
      var order = [];
      for (p = 0; p < n; p++) order.push(p);
      order.sort(function (a, b) { return now[a] - now[b] || a - b; });
      order.forEach(function (q) {
        var b = el('button', 'lg' + (cs.hl === q ? ' on' : ''));
        b.type = 'button';
        b.dataset.p = String(q);
        b.setAttribute('aria-pressed', cs.hl === q ? 'true' : 'false');
        var dot = el('i', 'dot');
        dot.style.background = 'var(--s' + (q % SERIES) + ')';
        b.appendChild(dot);
        b.appendChild(el('span', 'lgn', names[q]));
        b.appendChild(el('span', 'lgv', String(now[q])));
        b.addEventListener('click', function () { cs.hl = cs.hl === q ? -1 : q; focusP = q; draw(); });
        grid.appendChild(b);
      });
      readout.appendChild(grid);
      if (focusP >= 0) {
        var f = readout.querySelector('[data-p="' + focusP + '"]');
        if (f) f.focus();
        focusP = -1;
      }
    }
    function pick(idx) {
      var best = played[0];
      played.forEach(function (k) { if (Math.abs(k - idx) < Math.abs(best - idx)) best = k; });
      cs.sel = best;
      draw();
    }
    svgHost.addEventListener('click', function (e) {
      var svg = svgHost.firstChild;
      if (!svg || !svg.getBoundingClientRect) return;
      var rc = svg.getBoundingClientRect();
      var x = (e.clientX - rc.left) / rc.width * W;
      pick(Math.max(0, Math.min(ROUNDS - 1, Math.round((x - L) / pw * (ROUNDS - 1)))));
    });
    svgHost.addEventListener('keydown', function (e) {
      var at = played.indexOf(cs.sel), to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : null;
      if (to === null) return;
      e.preventDefault();
      if (to >= 0 && to < played.length) { cs.sel = played[to]; draw(); svgHost.focus(); }
    });
    draw();
    box.appendChild(svgHost);
    box.appendChild(readout);
    box.appendChild(el('p', 'help', 'Puntos acumulados después de cada ronda; abajo, el número de la ficha doble. Menos puntos es mejor.'));
    return box;
  }
  function roundsArr() {
    var a = [];
    for (var i = 0; i < ROUNDS; i++) a.push(state.rounds[i] || null);
    return a;
  }
  function renderChartMain() {
    var names = [];
    for (var p = 0; p < np(); p++) names.push(pname(p));
    var host = refs['chart-main'];
    host.textContent = '';
    host.appendChild(buildChart(names, roundsArr(), ui.cs));
  }

  /* pantalla */
  function build() {
    ['sync', 'new-game', 'live-note', 'open-sheet', 'prev', 'next', 'deal-tile', 'cap-t', 'cap-s', 'rail', 'entry', 'entry-h', 'entry-rows', 'msg', 'save', 'clear',
     'standings', 'podium', 'banner', 'end', 'tab-tabla', 'tab-graf', 'pan-tabla', 'pan-graf', 'hist-help', 'hist-head', 'hist-body', 'hist-foot', 'hist', 'chart-main',
     'games', 'games-list', 'games-msg', 'sheet', 'sheet-names', 'add-player', 'close', 'new-sheet', 'new-text', 'new-save', 'new-discard', 'new-cancel',
     'end-sheet', 'end-text', 'end-list', 'end-ok', 'end-cancel', 'key-open', 'key-sheet', 'key-form', 'key-in', 'key-msg', 'key-ok', 'key-cancel', 'photo-input', 'photo-cam', 'photo-sheet', 'photo-h', 'photo-take', 'photo-pick', 'photo-cancel', 'photo-err',
     'camv', 'camv-t', 'camv-v', 'camv-x', 'camv-s', 'fix', 'fix-msg', 'fix-sheet', 'fix-rounds', 'fix-rows', 'fix-ok', 'fix-cancel', 'mic', 'dict', 'dict-s', 'dict-t', 'dict-l', 'dict-w', 'dict-v', 'dict-g', 'dict-x', 'dict-ok']
      .forEach(function (id) { refs[id] = $(id); });

    for (let i = 0; i < ROUNDS; i++) {
      let b = el('button', 'chip', String(pips(i)));
      b.type = 'button';
      b.addEventListener('click', function () { select(i); });
      refs.rail.appendChild(b);
      refs.chips.push(b);
    }

    setupTabs([refs['tab-tabla'], refs['tab-graf']], [refs['pan-tabla'], refs['pan-graf']], function (i) {
      ui.tab = i;
      if (i === 1) renderChartMain();
    });

    refs.prev.addEventListener('click', function () { select(ui.sel - 1); });
    refs.next.addEventListener('click', function () { select(ui.sel + 1); });
    refs.save.addEventListener('click', register);
    refs.clear.addEventListener('click', clearRound);
    refs['hist-body'].addEventListener('click', function (e) {
      if (ui.readOnly) return;
      var tr = e.target.closest('tr[data-i]');
      if (!tr) return;
      select(parseInt(tr.dataset.i, 10));
      refs.entry.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
    });
    refs['open-sheet'].addEventListener('click', openSheet);
    refs.close.addEventListener('click', closeSheet);
    refs.sheet.addEventListener('click', function (e) { if (e.target === refs.sheet) closeSheet(); });
    refs['add-player'].addEventListener('click', addPlayer);

    refs['new-game'].addEventListener('click', startNew);
    refs['key-open'].addEventListener('click', function () {
      refs['key-msg'].textContent = '';
      refs['key-sheet'].hidden = false;
      refs['key-in'].focus();
    });
    refs['key-cancel'].addEventListener('click', closeKey);
    refs['key-sheet'].addEventListener('click', function (e) { if (e.target === refs['key-sheet']) closeKey(); });
    refs['key-form'].addEventListener('submit', enterKey);
    refs['new-cancel'].addEventListener('click', closeNew);
    refs['new-sheet'].addEventListener('click', function (e) { if (e.target === refs['new-sheet']) closeNew(); });
    refs['new-save'].addEventListener('click', function () {
      var g = archiveCurrent();
      closeNew();
      renderGames();
      setMsg(g ? 'Partida guardada en el historial. Juego nuevo: empieza la 12-12.' : 'Juego nuevo. Empieza la 12-12.');
    });
    refs['new-discard'].addEventListener('click', function () {
      if (!ui.discardAsk) {
        ui.discardAsk = true;
        refs['new-discard'].textContent = 'Confirmar: borrar esta partida';
        return;
      }
      resetGame('Juego nuevo. Empieza la 12-12.');
      closeNew();
    });

    refs.fix.addEventListener('click', openFix);
    refs['fix-cancel'].addEventListener('click', closeFix);
    refs['fix-ok'].addEventListener('click', saveFix);
    refs['fix-sheet'].addEventListener('click', function (e) { if (e.target === refs['fix-sheet']) closeFix(); });
    refs.end.addEventListener('click', openEnd);
    refs['end-cancel'].addEventListener('click', closeEnd);
    refs['end-ok'].addEventListener('click', confirmEnd);
    refs['end-sheet'].addEventListener('click', function (e) { if (e.target === refs['end-sheet']) closeEnd(); });

    [refs['photo-input'], refs['photo-cam']].forEach(function (inp) {
      inp.addEventListener('change', function () {
        var f = inp.files && inp.files[0], p = ui.photoFor;
        inp.value = '';
        if (f && p >= 0 && p < np()) readPhoto(p, f, 'default');
      });
    });
    refs['photo-take'].addEventListener('click', function () {
      if (ui.camOff) { closePhoto(); refs['photo-cam'].click(); } else openCamera();
    });
    refs['camv-x'].addEventListener('click', function () { closeCamera(); if (refs.cams[ui.photoFor]) refs.cams[ui.photoFor].focus(); });
    refs['camv-s'].addEventListener('click', shoot);
    document.addEventListener('visibilitychange', function () { if (document.hidden) closeCamera(); });
    refs.mic.addEventListener('click', function () { if (ui.dict && ui.dict.live) stopDict(); else startDict(); });
    refs['dict-t'].addEventListener('input', function () { pulse(); applyDict(); });
    for (let k = 0; k < 28; k++) refs['dict-v'].appendChild(el('i'));
    refs['dict-v'].addEventListener('click', function () { if (ui.dict && !ui.dict.live) startDict(); });
    refs['dict-ok'].addEventListener('click', finishDict);
    refs['dict-x'].addEventListener('click', function () { refs['dict-t'].value = ''; if (ui.dict) ui.dict.given = []; applyDict(); });
    refs['photo-pick'].addEventListener('click', function () { closePhoto(); refs['photo-input'].click(); });
    refs['photo-cancel'].addEventListener('click', closePhoto);
    refs['photo-sheet'].addEventListener('click', function (e) { if (e.target === refs['photo-sheet']) closePhoto(); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!refs.camv.hidden) closeCamera();
      else if (!refs['fix-sheet'].hidden) closeFix();
      else if (!refs['key-sheet'].hidden) closeKey();
      else if (!refs.sheet.hidden) closeSheet();
      else if (!refs['photo-sheet'].hidden) closePhoto();
      else if (!refs['new-sheet'].hidden) closeNew();
      else if (!refs['end-sheet'].hidden) closeEnd();
    });
  }

  /* una fila de puntos por jugador y una fila de nombre en la hoja de jugadores; se rehacen al cambiar la cantidad */
  function buildPlayers() {
    cancelPhoto();
    closeDict();
    if (!refs['fix-sheet'].hidden) closeFix();
    var n = np();
    refs['entry-rows'].textContent = '';
    refs['sheet-names'].textContent = '';
    refs.inputs = []; refs.labels = []; refs.nameInputs = []; refs.rmBtns = []; refs.cams = []; refs.pres = [];
    for (let p = 0; p < n; p++) {
      let pl = el('div', 'pl');
      let row = el('div', 'row');
      let lab = el('label', 'nm');
      lab.htmlFor = 'pts-' + p;
      let cam = el('button', 'cam');
      cam.type = 'button';
      cam.innerHTML = CAM_SVG;
      cam.addEventListener('click', function () {
        openPhoto(p);
      });
      let inp = document.createElement('input');
      inp.id = 'pts-' + p;
      inp.type = 'text';
      inp.inputMode = 'numeric';
      inp.pattern = '[0-9]*';
      inp.maxLength = 3;
      inp.placeholder = '0';
      inp.autocomplete = 'off';
      inp.setAttribute('enterkeyhint', p < n - 1 ? 'next' : 'done');
      inp.addEventListener('input', function () {
        var clean = inp.value.replace(/\D/g, '').slice(0, 3);
        if (clean !== inp.value) inp.value = clean;
        inp.classList.remove('chk');
        ui.dirty = true;
        saveDraft();
        setMsg('');
      });
      inp.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (p < np() - 1) refs.inputs[p + 1].focus(); else register();
      });
      inp.addEventListener('focus', function () { inp.select(); });
      let pres = el('div', 'pres');
      pres.hidden = true;
      row.appendChild(lab);
      row.appendChild(cam);
      row.appendChild(inp);
      pl.appendChild(row);
      pl.appendChild(pres);
      refs['entry-rows'].appendChild(pl);
      refs.labels.push(lab);
      refs.cams.push(cam);
      refs.inputs.push(inp);
      refs.pres.push(pres);

      let pr = el('div', 'prow');
      let f = el('div', 'field');
      let fl = el('label', null, 'Jugador ' + (p + 1));
      fl.htmlFor = 'name-' + p;
      let fi = document.createElement('input');
      fi.id = 'name-' + p;
      fi.type = 'text';
      fi.maxLength = NAME_MAX;
      fi.autocomplete = 'off';
      fi.value = state.names[p];
      fi.addEventListener('input', function () {
        state.names[p] = fi.value;
        touch();
        renderNames();
        renderStandings();
        renderHistory();
        if (ui.tab === 1) renderChartMain();
      });
      let rm = el('button', 'btn rm', 'Quitar');
      rm.type = 'button';
      rm.addEventListener('click', function () {
        if (np() <= MIN_P) return;
        if (ui.pendingRemove !== p) { ui.pendingRemove = p; updateRemove(); return; }
        removePlayer(p);
      });
      f.appendChild(fl);
      f.appendChild(fi);
      pr.appendChild(f);
      pr.appendChild(rm);
      refs['sheet-names'].appendChild(pr);
      refs.nameInputs.push(fi);
      refs.rmBtns.push(rm);
    }
    refs['add-player'].hidden = n >= MAX_P;
    updateRemove();
  }
  function updateRemove() {
    for (var p = 0; p < refs.rmBtns.length; p++) {
      var b = refs.rmBtns[p], pending = ui.pendingRemove === p;
      b.hidden = np() <= MIN_P;
      b.textContent = pending ? 'Confirmar' : 'Quitar';
      b.className = 'btn rm' + (pending ? ' danger' : '');
      b.setAttribute('aria-label', (pending ? 'Confirmar: quitar a ' : 'Quitar a ') + pname(p));
    }
  }
  function getDraft() { return refs.inputs.map(function (i) { return i.value; }); }
  function rebuildPlayers(draft) {
    buildPlayers();
    loadInputs();
    if (draft && draft.some(Boolean)) {
      draft.slice(0, np()).forEach(function (v, p) { refs.inputs[p].value = v; });
      ui.dirty = true;
    }
    renderAll();
  }
  function addPlayer() {
    var n = np();
    if (n >= MAX_P) return;
    var draft = getDraft();
    draft.push('');
    state.names.push('Jugador ' + (n + 1));
    Object.keys(state.rounds).forEach(function (k) { state.rounds[k].push(0); });
    ui.pendingRemove = -1;
    touch();
    rebuildPlayers(draft);
    refs.nameInputs[n].focus();
    refs.nameInputs[n].select();
  }
  function removePlayer(p) {
    if (np() <= MIN_P) return;
    var draft = getDraft();
    draft.splice(p, 1);
    state.names.splice(p, 1);
    Object.keys(state.rounds).forEach(function (k) { state.rounds[k].splice(p, 1); });
    ui.pendingRemove = -1;
    touch();
    rebuildPlayers(draft);
  }

  function setMsg(text, bad) {
    refs.msg.textContent = text;
    refs['fix-msg'].textContent = '';
    refs.msg.className = 'msg' + (bad ? ' bad' : '');
  }
  function closeKey() {
    refs['key-sheet'].hidden = true;
    refs['key-in'].value = '';
    refs['key-open'].focus();
  }
  function enterKey(e) {
    e.preventDefault();
    var c = refs['key-in'].value.trim(), m = /clave=([^&\s]+)/.exec(c);      // también sirve pegar el enlace completo
    if (m) c = decodeURIComponent(m[1]);
    if (!c) { refs['key-msg'].textContent = 'Escribe la clave.'; return; }
    refs['key-ok'].disabled = true;
    refs['key-msg'].textContent = '';
    window.entrarConClave(c).then(function (r) {
      refs['key-ok'].disabled = false;
      refs['key-msg'].textContent = r === 'mala' ? 'Esa clave no es correcta.' : r === 'red' ? 'No se pudo revisar. Mira tu conexión e intenta de nuevo.' : r === 'guardar' ? 'Este navegador no deja guardar la clave. Sal del modo privado.' : '';
    });
  }
  function openSheet() {
    refs.sheet.hidden = false;
    ui.pendingRemove = -1;
    updateRemove();
    refs.nameInputs.forEach(function (inp, p) { inp.value = state.names[p]; });
    refs.nameInputs[0].focus();
  }
  function closeSheet() {
    refs.sheet.hidden = true;
    ui.pendingRemove = -1;
    updateRemove();
    refs['open-sheet'].focus();
  }

  function select(i) {
    i = clamp(i);
    if (i === ui.sel) return;
    cancelPhoto();
    closeDict();
    ui.sel = i;
    ui.navigated = true;
    loadInputs();
    setMsg('');
    renderAll();
  }
  function loadInputs() {
    var r = state.rounds[ui.sel];
    for (var p = 0; p < np(); p++) { refs.inputs[p].value = r ? String(r[p]) : ''; refs.inputs[p].classList.remove('chk'); }
    ui.dirty = false;
    saveDraft();
  }

  function register() {
    var vals = [], any = false;
    for (var p = 0; p < np(); p++) {
      var raw = refs.inputs[p].value.replace(/\D/g, '');
      if (raw === '') vals.push(0); else { vals.push(parseInt(raw, 10)); any = true; }
    }
    if (!any) {
      setMsg('Anota los puntos de al menos un jugador.', true);
      refs.inputs[0].focus();
      return;
    }
    cancelPhoto();
    closeDict();
    var i = ui.sel;
    state.rounds[i] = vals;
    if (!state.started) state.started = Date.now();      // la fecha de la partida es la de su primera ronda anotada
    if (i >= state.cur) {
      state.cur = Math.min(i + 1, ROUNDS - 1);
      ui.sel = state.cur;
    } else {
      var j = i + 1;
      while (j < state.cur && has(j)) j++;
      ui.sel = j;
    }
    ui.navigated = true;
    touch();
    loadInputs();
    renderAll();
    setMsg(finished() ? 'Ronda ' + label(i) + ' anotada. Ya están las 13 rondas; puedes terminar la partida.' : 'Ronda ' + label(i) + ' anotada. Sigue la ' + label(ui.sel) + '.');
  }
  function clearRound() {
    var i = ui.sel;
    if (!has(i)) return;
    delete state.rounds[i];
    touch();
    loadInputs();
    renderAll();
    setMsg('Ronda ' + label(i) + ' borrada.');
  }

  /* foto de las fichas: Claude lee cada ficha y la página suma los puntos */
  function openPhoto(p) {
    ui.photoFor = p;
    refs['photo-h'].textContent = 'Fichas de ' + pname(p);
    refs['photo-sheet'].hidden = false;
    drawPhotoSheet('');
    (ui.camOff ? refs['photo-pick'] : refs['photo-take']).focus();
  }
  function drawPhotoSheet(err) {
    var off = ui.camOff;
    refs['photo-take'].textContent = off ? 'Intentar con la cámara del teléfono' : 'Usar la cámara';
    refs['photo-take'].className = 'btn' + (off ? '' : ' primary');
    refs['photo-pick'].className = 'btn' + (off ? ' primary' : '');
    refs['photo-take'].style.order = off ? '1' : '';
    refs['photo-cancel'].style.order = off ? '2' : '';
    refs['photo-err'].textContent = err || (off ? CAM_OFF : '');
    refs['photo-err'].hidden = !refs['photo-err'].textContent;
  }
  function closePhoto() {
    refs['photo-sheet'].hidden = true;
    if (refs.cams[ui.photoFor]) refs.cams[ui.photoFor].focus();
  }
  /* cámara en vivo dentro de la página. Al dar permiso por primera vez la página se recarga:
     KEY_F recuerda de quién era la foto y el borrador conserva lo escrito. */
  function openCamera() {
    var md = navigator.mediaDevices, req = ++ui.camReq;
    if (!md || !md.getUserMedia) { ui.camOff = true; drawPhotoSheet(''); return; }
    try { localStorage.setItem(KEY_F, JSON.stringify({ p: ui.photoFor, t: Date.now() })); } catch (e) {}
    refs['photo-err'].hidden = false;
    refs['photo-err'].textContent = 'Abriendo la cámara… Si aparece un permiso, acéptalo.';
    md.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } }).then(function (st) {
      try { localStorage.removeItem(KEY_F); } catch (e) {}
      if (req !== ui.camReq || refs['photo-sheet'].hidden || document.hidden) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
      ui.stream = st;
      refs['photo-sheet'].hidden = true;
      refs['camv-t'].textContent = 'Cámara encendida · Fichas de ' + pname(ui.photoFor);
      refs['camv-v'].srcObject = st;
      refs.camv.hidden = false;
      var pl = refs['camv-v'].play();
      if (pl && pl.catch) pl.catch(function () {});
      refs['camv-s'].focus();
    }, function (e) {
      if (req !== ui.camReq) return;
      var n = e && e.name;
      if (n === 'NotReadableError' || n === 'AbortError') { drawPhotoSheet('Otra aplicación está usando la cámara. Ciérrala e intenta de nuevo.'); return; }
      ui.camOff = true;
      drawPhotoSheet(n === 'NotFoundError' ? 'No se encontró una cámara en este dispositivo.' : '');
    });
  }
  function closeCamera() {
    ui.camReq++;
    if (ui.stream) ui.stream.getTracks().forEach(function (t) { t.stop(); });
    ui.stream = null;
    refs['camv-v'].srcObject = null;
    refs.camv.hidden = true;
  }
  function shoot() {
    var v = refs['camv-v'], p = ui.photoFor, w = v.videoWidth, h = v.videoHeight;
    if (!w || !h) return;                         // la imagen aún no llega
    toJpeg(v, w, h, function (blob) {
      closeCamera();
      if (blob) readPhoto(p, blob, 'default'); else photoMsg(p, 'No se pudo tomar la foto. Intenta de nuevo.', true);
    });
  }
  function toJpeg(src, w, h, cb) {
    var k = Math.min(1, 2000 / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    c.toBlob(cb, 'image/jpeg', 0.9);
  }
  function lighter(file) {
    return createImageBitmap(file).then(function (bm) {
      return new Promise(function (res) { toJpeg(bm, bm.width, bm.height, function (b) { res(b || file); }); });
    }).catch(function () { return file; });
  }

  /* llena el espacio de puntos de un jugador y lo marca por revisar; la ronda solo se anota con el botón */
  function fillPts(p, v) {
    refs.inputs[p].value = v;
    refs.inputs[p].classList.toggle('chk', v !== '');
    ui.dirty = true;
    saveDraft();
  }
  function reviewMsg() { setMsg('Revisa los puntos marcados. Se guardan cuando toques «' + refs.save.textContent + '».'); }

  function allNames() { var a = []; for (var p = 0; p < np(); p++) a.push(pname(p)); return a; }
  function applyDict() {
    var d = ui.dict;
    if (!d) return;
    var r = window.leerDictado(refs['dict-t'].value, allNames()), miss = [];
    d.given = d.given.filter(function (g) {       // los que se asignaron tocando un nombre
      var x = r.lost.indexOf(g.v);
      if (x < 0) return false;
      r.lost.splice(x, 1);
      if (!(g.p in r.vals)) r.vals[g.p] = g.v;
      return true;
    });
    for (var p = 0; p < np(); p++) {
      var v = p in r.vals ? r.vals[p] : null;
      if (v !== d.last[p]) { if (v === null) { refs.inputs[p].value = d.base[p]; refs.inputs[p].classList.remove('chk'); saveDraft(); } else fillPts(p, String(v)); d.last[p] = v; }
      if (refs.inputs[p].value === '') miss.push(pname(p));
    }
    var warn = r.lost.length ? 'No entendí de quién ' + (r.lost[0] === 1 ? 'es ' : 'son ') + pts(r.lost[0]) + (r.heard[r.lost[0]] ? ' (oí «' + r.heard[r.lost[0]] + '»)' : '') + '. Toca el nombre:' : '';
    var gb = refs['dict-g'];
    gb.textContent = '';
    gb.hidden = !r.lost.length;
    if (r.lost.length) allNames().forEach(function (nm, p) {
      if (p in r.vals) return;
      var b = el('button', 'btn sm', nm);
      b.type = 'button';
      b.addEventListener('click', function () { d.given.push({ v: r.lost[0], p: p }); applyDict(); });
      gb.appendChild(b);
    });
    d.lost = r.lost;
    var got = allNames().map(function (nm, p) { return p in r.vals ? nm + ' ' + r.vals[p] : ''; }).filter(Boolean);
    refs['dict-l'].textContent = got.length ? 'Agregados: ' + got.join(' · ') : kbdHint();
    if (r.dup) warn = (warn ? warn + ' ' : '') + 'Hay jugadores con el mismo nombre; cámbialo en Jugadores para poder dictar.';
    refs['dict-w'].textContent = warn;
    d.miss = miss;
    setMsg('');
  }
  /* barras de voz: suben cuando llegan palabras y bajan en silencio (el dictado entrega palabras, no volumen) */
  function pulse() { if (ui.dict) ui.dict.e = 1; }
  function drawBars() {
    var d = ui.dict;
    if (!d) return;
    var calm = reduced(), bars = refs['dict-v'].children, n = bars.length;
    for (var k = 0; k < n; k++) {
      var mid = 1 - Math.abs(k - (n - 1) / 2) / (n / 2) * 0.6;
      bars[k].style.transform = 'scaleY(' + (0.09 + 0.91 * d.e * mid * (calm ? 0.7 : 0.35 + 0.65 * Math.random())).toFixed(2) + ')';
    }
    d.e = d.e < 0.04 ? 0 : d.e * 0.84;
  }
  function dictState(text, live) {
    if (!ui.dict) return;
    ui.dict.live = live;
    refs['dict-s'].textContent = text;
    refs.mic.classList.toggle('on', live);
    refs['dict-v'].classList.toggle('off', !live && document.activeElement !== refs['dict-t']);
    refs.mic.setAttribute('aria-label', live ? 'Dejar de escuchar' : 'Dictar los puntos');
  }
  function kbdHint() {
    return 'Di el nombre y los puntos. Por ejemplo: «' + pname(0) + ' 12, ' + pname(1) + ' cero».';
  }
  function startDict() {
    if (!ui.dict) {
      ui.dict = { base: getDraft(), last: [], live: false, miss: [], given: [], e: 0, tick: setInterval(drawBars, 100) };
      for (var p = 0; p < np(); p++) ui.dict.last.push(null);
      refs['dict-t'].value = '';
      refs['dict-w'].textContent = '';
      refs['dict-g'].hidden = true;
      refs.dict.hidden = false;
      refs.mic.setAttribute('aria-expanded', 'true');
    }
    applyDict();
    if (!ui.dns) { typeDict(''); return; }
    dictState('Abriendo el micrófono…', true);
    ui.dns.start({ language: 'es' }).catch(function (e) {      // directo desde el toque, sin esperar nada antes
      var c = e && e.code;
      if (!ui.dict || c === 'stopped') return;
      if (c === 'not_granted' || c === 'unavailable') ui.dns = null;
      typeDict(c === 'rate_limited' ? 'El dictado está ocupado; intenta en un momento. ' : c === 'dismissed' ? '' : 'No se pudo usar el micrófono desde aquí. ');
    });
  }
  function typeDict(pre) {
    refs['dict-t'].focus({ preventScroll: true });
    dictState(pre + 'Toca el micrófono de tu teclado y dicta.', false);
  }
  function stopDict() { if (ui.dns) { try { var q = ui.dns.stop(); if (q && q.catch) q.catch(function () {}); return q; } catch (e) {} } return null; }
  function finishDict() {
    Promise.resolve(stopDict()).catch(function () {}).then(function () {
      var d = ui.dict;
      if (!d) return;
      applyDict();
      var some = d.last.some(function (v) { return v !== null; }), miss = d.miss, lost = d.lost && d.lost.length ? 'No entendí de quién: ' + d.lost.join(', ') + '. Escríbelo a mano.' : '';
      closeDict();
      if (!some) { setMsg(lost || 'No se oyó ningún puntaje. Toca el micrófono e intenta de nuevo.'); return; }
      reviewMsg();
      if (miss.length) refs.msg.textContent += ' Sin puntos (quedarían en 0): ' + miss.join(', ') + '.';
      if (lost) refs.msg.textContent += ' ' + lost;
    });
  }
  function closeDict() {
    if (!ui.dict) return;
    stopDict();
    dictState('', false);
    clearInterval(ui.dict.tick);
    ui.dict = null;
    refs.dict.hidden = true;
    refs.mic.setAttribute('aria-expanded', 'false');
  }
  function initVoice() {
    if (!(window.claude && window.claude.use)) return;
    Promise.resolve(window.claude.use('dictation')).then(function (ns) {
      if (!ns) return;
      ui.dns = ns;
      ns.onPartial(function (e) { if (e.text) pulse(); });
      ns.onFinal(function (e) {
        if (!ui.dict) return;
        refs['dict-t'].value = (refs['dict-t'].value + e.text).replace(/^\s+/, '');
        pulse();
        applyDict();
      });
      ns.onState(function (e) {
        if (!ui.dict) return;
        if (e.state === 'listening') dictState('Escuchando… toca «Listo» al terminar.', true);
        else if (e.state === 'finishing') dictState('Terminando…', true);
        else if (e.state === 'idle') dictState('Micrófono apagado. Tócalo de nuevo para seguir dictando.', false);
      });
    }).catch(function () {});
    Promise.resolve().then(function () { return window.claude.use('permissions'); }).then(function (pm) {
      return pm && pm.state ? pm.state('camera') : null;
    }).then(function (st) { if (st === 'unavailable' || st === 'denied') ui.camOff = true; }).catch(function () {});
  }

  /* lo escrito sin anotar sobrevive a una recarga (por ejemplo, al dar permiso de cámara) */
  function saveDraft() {
    try {
      if (ui.dirty && !ui.readOnly) localStorage.setItem(KEY_D, JSON.stringify({ t: Date.now(), sel: ui.sel, d: getDraft() }));
      else localStorage.removeItem(KEY_D);
    } catch (e) {}
  }
  function readKey(k, maxAge) {
    try { var o = JSON.parse(localStorage.getItem(k) || 'null'); return o && Date.now() - o.t < maxAge ? o : null; } catch (e) { return null; }
  }
  function getSample() {
    if (!ui.sampleP) {
      ui.sampleP = (window.claude && window.claude.use)
        ? Promise.resolve(window.claude.use('sample')).catch(function () { return null; })
        : Promise.resolve(null);
    }
    return ui.sampleP;
  }
  function cancelPhoto() {
    var ph = ui.photo;
    if (ph.ctl) { try { ph.ctl.abort(); } catch (e) {} }
    if (ph.p >= 0 && refs.pres[ph.p]) { refs.pres[ph.p].textContent = ''; refs.pres[ph.p].hidden = true; }
    ui.photo = { p: -1, ctl: null };
  }
  function photoPanel(p) {
    var b = refs.pres[p];
    b.textContent = '';
    b.className = 'pres';
    b.hidden = false;
    return b;
  }
  function photoMsg(p, text, bad) {
    var b = photoPanel(p);
    if (bad) b.classList.add('bad');
    b.appendChild(el('div', 'pr-h', text));
    var a = el('div', 'pr-a'), x = el('button', 'btn', 'Cerrar');
    x.type = 'button';
    x.addEventListener('click', cancelPhoto);
    a.appendChild(x);
    b.appendChild(a);
  }
  function photoError(code) {
    if (code === 'not_granted' || code === 'sampling_disabled' || code === 'not_declared' || code === 'capability_disabled' || code === 'capability_removed' || code === 'images_unavailable') {
      return 'No se pudo usar Claude para leer la foto. Suma las fichas a mano.';
    }
    if (code === 'rate_limited') return 'Se llegó al límite de uso. Intenta más tarde o suma las fichas a mano.';
    if (code === 'image_rejected') return 'Esa foto no se pudo leer. Prueba con otra.';
    if (code === 'invalid_json' || code === 'empty_completion' || code === 'refused') return 'No se entendió la foto. Prueba con otra, más cerca y con buena luz.';
    return 'Falló la lectura de la foto. Intenta de nuevo.';
  }
  function parseTiles(out) {
    var tiles = [];
    if (out && Array.isArray(out.fichas)) {
      out.fichas.forEach(function (f) {
        if (Array.isArray(f) && f.length === 2) {
          var a = parseInt(f[0], 10), b = parseInt(f[1], 10);
          if (a >= 0 && a <= 12 && b >= 0 && b <= 12) tiles.push([a, b]);
        }
      });
    }
    return tiles;
  }
  async function readPhoto(p, file, tier, before) {
    cancelPhoto();
    var ctl = new AbortController();
    ui.photo = { p: p, ctl: ctl, before: before };
    var b = photoPanel(p);
    b.appendChild(el('div', 'pr-h', 'Leyendo las fichas…'));
    b.appendChild(el('div', 'pr-n', 'Puede tardar unos segundos. La foto solo se envía a Claude para contar y no se guarda.'));
    var cancel = el('button', 'btn', 'Cancelar');
    cancel.type = 'button';
    cancel.addEventListener('click', cancelPhoto);
    var a0 = el('div', 'pr-a');
    a0.appendChild(cancel);
    b.appendChild(a0);

    var sample = await getSample();
    if (ctl.signal.aborted) return;
    if (!sample) { photoMsg(p, 'No se pueden leer fotos desde aquí. Suma las fichas a mano.', true); return; }
    var lim = null;
    try { lim = await sample.limits(); } catch (e) { lim = null; }
    if (ctl.signal.aborted) return;
    if (!lim || !lim.images) { photoMsg(p, 'Este dispositivo no puede enviar fotos a Claude. Suma las fichas a mano.', true); return; }
    if (lim.images.maxInputBytes && file.size > lim.images.maxInputBytes) file = await lighter(file);
    if (ctl.signal.aborted) return;
    if (lim.images.maxInputBytes && file.size > lim.images.maxInputBytes) { photoMsg(p, 'La foto pesa demasiado. Toma otra más ligera.', true); return; }
    if (file.type && lim.images.mediaTypes && lim.images.mediaTypes.length && lim.images.mediaTypes.indexOf(file.type) < 0) {
      photoMsg(p, 'Ese tipo de foto no se puede leer. Usa JPG, PNG o WebP.', true);
      return;
    }
    try {
      var out = await sample.json(PHOTO_PROMPT, { images: [file], signal: ctl.signal, modelTier: tier });
      if (ctl.signal.aborted) return;
      var tiles = parseTiles(out);
      if (!tiles.length) { photoMsg(p, 'No se vieron fichas boca arriba. Prueba con otra foto.', true); return; }
      showPhotoResult(p, file, tiles, out && out.nota ? String(out.nota).slice(0, 200) : '');
    } catch (e) {
      if (ctl.signal.aborted) return;
      photoMsg(p, photoError(e && e.code), true);
    }
  }
  function showPhotoResult(p, file, tiles, nota) {
    var total = 0;
    tiles.forEach(function (t) { total += t[0] + t[1]; });
    var b = photoPanel(p);
    b.appendChild(el('div', 'pr-h', 'Se leyeron ' + tiles.length + (tiles.length === 1 ? ' ficha' : ' fichas')));
    b.appendChild(el('div', 'pr-t', tiles.map(function (t) { return t[0] + '-' + t[1]; }).join('  ·  ')));
    if (nota) b.appendChild(el('div', 'pr-n', nota));
    b.appendChild(el('div', 'pr-tot', pts(total)));
    b.appendChild(el('div', 'pr-n', 'Ya están en los puntos de ' + pname(p) + ', sin anotar. Compara con las fichas; si algo no cuadra, léela de nuevo o corrige el número a mano.'));
    var before = ui.photo.before === undefined ? refs.inputs[p].value : ui.photo.before;
    fillPts(p, String(Math.min(total, 999)));
    reviewMsg();
    var a = el('div', 'pr-a');
    var use = el('button', 'btn primary', 'Está bien');
    use.type = 'button';
    use.addEventListener('click', cancelPhoto);
    var again = el('button', 'btn', 'Leer de nuevo con más cuidado');
    again.type = 'button';
    again.addEventListener('click', function () { readPhoto(p, file, 'complex', before); });
    var drop = el('button', 'btn', 'Quitar estos puntos');
    drop.type = 'button';
    drop.addEventListener('click', function () { fillPts(p, before); refs.inputs[p].classList.remove('chk'); cancelPhoto(); setMsg(''); });
    a.appendChild(use);
    a.appendChild(again);
    a.appendChild(drop);
    b.appendChild(a);
  }

  /* juego nuevo, terminar partida: se guarda con su fecha en el historial y arranca otra con los mismos jugadores */
  function currentAsGame(ended) {
    var rounds = [];
    for (var i = 0; i < ROUNDS; i++) rounds.push(state.rounds[i] ? state.rounds[i].slice() : null);
    var names = [];
    for (var p = 0; p < np(); p++) names.push(pname(p));
    return { names: names, rounds: rounds, started: state.started || ended, ended: ended };
  }
  function resetGame(msg) {
    state = freshState(0, state.names);
    ui.sel = 0; ui.navigated = true; ui.dirty = false;
    touch();
    loadInputs();
    renderAll();
    setMsg(msg || '');
  }
  function archiveCurrent() {
    var ended = Date.now();
    var g = normGame(Object.assign(currentAsGame(ended), { id: newId(), up: false }));
    if (!g || gameStats(g).played === 0) return null;
    hist.push(g);
    persistHist();
    if (ui.db && ui.gamesOk) uploadGame(g);
    resetGame('');
    return g;
  }
  function startNew() {
    var n = playedCount();
    if (n === 0) { resetGame('Juego nuevo. Empieza la 12-12.'); return; }
    ui.discardAsk = false;
    refs['new-discard'].textContent = 'Descartar y empezar otro';
    refs['new-text'].textContent = 'La partida actual lleva ' + n + ' de ' + ROUNDS + ' rondas anotadas. ¿La guardas en el historial antes de empezar otra?';
    refs['new-sheet'].hidden = false;
    refs['new-save'].focus();
  }
  function closeNew() {
    refs['new-sheet'].hidden = true;
    ui.discardAsk = false;
    refs['new-discard'].textContent = 'Descartar y empezar otro';
    refs['new-game'].focus();
  }
  function openEnd() {
    var now = Date.now(), g = normGame(Object.assign(currentAsGame(now), { id: 'vista0000' }));
    var st = gameStats(g), list = refs['end-list'];
    list.textContent = '';
    var rank = 0;
    st.order.forEach(function (p, idx) {
      if (idx === 0 || st.t[p] !== st.t[st.order[idx - 1]]) rank = idx + 1;
      var li = el('li', st.played > 0 && st.t[p] === st.min ? 'lead' : '');
      li.appendChild(el('span', 'rk', String(rank)));
      li.appendChild(el('span', 'nm2', g.names[p]));
      li.appendChild(el('span', 'tt', String(st.t[p])));
      list.appendChild(li);
    });
    if (st.played === 0) {
      refs['end-text'].textContent = 'Todavía no hay rondas anotadas. Anota al menos una para guardar la partida.';
      refs['end-ok'].hidden = true;
      list.hidden = true;
    } else {
      var missing = ROUNDS - st.played;
      refs['end-text'].textContent = winnerText(st) + '. Se guardan ' + st.played + ' de ' + ROUNDS + ' rondas con la fecha ' + fmtDate(g.started) + '.' +
        (missing > 0 ? ' Faltan ' + missing + ' sin anotar; puedes terminarla igual.' : '');
      refs['end-ok'].hidden = false;
      list.hidden = false;
    }
    refs['end-sheet'].hidden = false;
    (refs['end-ok'].hidden ? refs['end-cancel'] : refs['end-ok']).focus();
  }
  function closeEnd() {
    refs['end-sheet'].hidden = true;
    refs.end.focus();
  }
  function confirmEnd() {
    var g = archiveCurrent();
    refs['end-sheet'].hidden = true;
    if (!g) { refs.end.focus(); return; }
    renderGames();
    setMsg('');
    refs['games-msg'].textContent = 'Partida guardada con la fecha ' + fmtDate(g.started) + '. Ya puedes empezar otra en la 12-12.';
    refs.games.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
  }
  function deleteGame(id) {
    hist = hist.filter(function (g) { return g.id !== id; });
    tomb[id] = 1;
    persistTomb();
    persistHist();
    ui.pendingDel = '';
    refs['games-msg'].textContent = 'Partida eliminada del historial.';
    renderGames();
    if (ui.db && ui.gamesOk) removeRemote(id);
  }

  function renderHero() {
    var i = ui.sel, p = pips(i);
    var node = refs['deal-tile'];
    var animate = ui.shown !== i && ui.shown !== -1 && !reduced();
    node.innerHTML = '<div class="tile' + (animate ? ' deal-in' : '') + '" role="img" aria-label="Doble ' + p + '">' + halfSVG(p) + halfSVG(p) + '</div>';
    ui.shown = i;
    var status = (i === state.cur && !finished()) ? 'en juego' : has(i) ? 'anotada' : 'sin anotar';
    refs['cap-t'].textContent = 'Ronda ' + label(i);
    refs['cap-s'].textContent = (i + 1) + ' de ' + ROUNDS + ' · ' + status;
    refs.prev.disabled = i === 0;
    refs.next.disabled = i === ROUNDS - 1;
  }
  function renderRail() {
    for (var i = 0; i < ROUNDS; i++) {
      var b = refs.chips[i];
      b.className = 'chip' + (has(i) ? ' played' : '') + (i === state.cur ? ' cur' : '') + (i === ui.sel ? ' sel' : '');
      b.setAttribute('aria-pressed', i === ui.sel ? 'true' : 'false');
      b.setAttribute('aria-label', 'Ronda ' + label(i) + (has(i) ? ', anotada' : ', sin anotar') + (i === state.cur ? ', en juego' : ''));
    }
  }
  function renderNames() {
    for (var p = 0; p < np(); p++) {
      refs.labels[p].textContent = pname(p);
      refs.cams[p].setAttribute('aria-label', 'Contar las fichas de ' + pname(p) + ' con una foto');
      refs.cams[p].title = 'Foto de las fichas';
      if (document.activeElement !== refs.nameInputs[p]) refs.nameInputs[p].value = state.names[p];
    }
    updateRemove();
  }
  function renderEntryHead() {
    var i = ui.sel;
    refs['entry-h'].textContent = 'Puntos de la ronda ' + label(i);
    refs.save.textContent = has(i) ? 'Guardar cambios de la ' + label(i) : 'Anotar ronda ' + label(i);
    refs.clear.hidden = !has(i);
  }
  function renderStandings() {
    var t = totals(), n = playedCount(), done = finished(), cnt = np(), k;
    var order = [];
    for (k = 0; k < cnt; k++) order.push(k);
    order.sort(function (a, b) { return t[a] - t[b] || a - b; });
    var min = t[order[0]], ranks = [], rank = 0;
    order.forEach(function (p, idx) {
      if (idx === 0 || t[p] !== t[order[idx - 1]]) rank = idx + 1;
      ranks.push(rank);
    });

    var pod = refs.podium;
    pod.textContent = '';
    (cnt >= 3 ? [1, 0, 2] : [1, 0]).forEach(function (pos) {
      var p = order[pos], r = ranks[pos];
      var d = el('div', 'pd r' + r);
      d.setAttribute('role', 'listitem');
      var diff = t[p] - min;
      d.setAttribute('aria-label', 'Puesto ' + r + ': ' + pname(p) + ', ' + pts(t[p]) + (diff > 0 ? ', ' + diff + ' más que el primero' : ''));
      d.appendChild(el('div', 'pn', pname(p)));
      var pp = el('div', 'pp', String(t[p]));
      if (diff > 0) pp.appendChild(el('span', 'pg', '+' + diff));
      d.appendChild(pp);
      d.appendChild(el('div', 'stp', String(r)));
      pod.appendChild(d);
    });

    var list = refs.standings;
    list.textContent = '';
    order.forEach(function (p, idx) {
      if (idx < 3) return;
      var lead = n > 0 && t[p] === min;
      var li = el('li', 'st' + (lead ? ' lead' : ''));
      li.appendChild(el('span', 'rk', String(ranks[idx])));
      var who = el('span', 'who');
      who.appendChild(el('b', null, pname(p)));
      if (lead) who.appendChild(el('span', 'tag', done ? 'Ganó la partida' : 'Va primero'));
      li.appendChild(who);
      li.appendChild(el('span', 'gap', (n > 0 && t[p] > min) ? '+' + (t[p] - min) : ''));
      li.appendChild(el('span', 'tot', String(t[p])));
      list.appendChild(li);
    });
    list.hidden = cnt <= 3;

    if (done) {
      var winners = order.filter(function (p) { return t[p] === min; }).map(pname);
      refs.banner.hidden = false;
      refs.banner.textContent = 'Ya están las 13 rondas. ' + (winners.length > 1 ? 'Empatan ' : 'Gana ') + winners.join(' y ') + ' con ' + pts(min) + '.';
    } else {
      refs.banner.hidden = true;
    }
  }
  /* corregir una ronda ya anotada: los cambios se juntan por ronda y se guardan todos a la vez */
  function openFix() {
    var last = -1;
    for (var i = 0; i < ROUNDS; i++) if (has(i)) last = i;
    if (last < 0) return;
    ui.fix = { i: last, ed: {} };
    refs['fix-msg'].textContent = '';
    drawFix();
    refs['fix-sheet'].hidden = false;
    refs['fix-rounds'].querySelector('[aria-pressed="true"]').focus();
  }
  function closeFix() {
    refs['fix-sheet'].hidden = true;
    ui.fix = null;
    refs.fix.focus();
  }
  function drawFix() {
    var fx = ui.fix, box = refs['fix-rounds'], rows = refs['fix-rows'];
    box.textContent = ''; rows.textContent = '';
    for (let i = 0; i < ROUNDS; i++) {
      if (!has(i)) continue;
      let b = el('button', 'fxc' + (fx.ed[i] ? ' ed' : ''), label(i));
      b.type = 'button';
      b.setAttribute('aria-pressed', i === fx.i ? 'true' : 'false');
      b.addEventListener('click', function () {
        fx.i = i;
        drawFix();
        box.querySelector('[aria-pressed="true"]').focus();
      });
      box.appendChild(b);
    }
    for (let p = 0; p < np(); p++) {
      let row = el('div', 'row'), lab = el('label', 'nm', pname(p)), inp = document.createElement('input');
      lab.htmlFor = inp.id = 'fix-' + p;
      inp.type = 'text'; inp.inputMode = 'numeric'; inp.maxLength = 3; inp.placeholder = '0'; inp.autocomplete = 'off';
      inp.setAttribute('enterkeyhint', p < np() - 1 ? 'next' : 'done');
      let was = String(state.rounds[fx.i][p]), ed = fx.ed[fx.i];
      inp.value = ed && ed[p] !== undefined ? ed[p] : was;
      inp.classList.toggle('chk', inp.value !== was);
      inp.addEventListener('focus', function () { inp.select(); });
      inp.addEventListener('input', function () {
        inp.value = inp.value.replace(/\D/g, '').slice(0, 3);
        var e = fx.ed[fx.i] || (fx.ed[fx.i] = {}), same = cleanInt(inp.value) === +was;
        if (same) delete e[p]; else e[p] = inp.value;
        if (!Object.keys(e).length) delete fx.ed[fx.i];
        inp.classList.toggle('chk', !same);
        box.querySelector('[aria-pressed="true"]').classList.toggle('ed', !!fx.ed[fx.i]);
      });
      inp.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var nx = $('fix-' + (p + 1));
        if (nx) nx.focus(); else refs['fix-ok'].focus();
      });
      row.appendChild(lab); row.appendChild(inp);
      rows.appendChild(row);
    }
  }
  function saveFix() {
    var ed = ui.fix.ed, done = [];
    Object.keys(ed).forEach(function (i) {
      if (!has(i)) return;
      Object.keys(ed[i]).forEach(function (p) { state.rounds[i][p] = cleanInt(ed[i][p]); });
      done.push(label(+i));
    });
    closeFix();
    if (!done.length) { refs['fix-msg'].textContent = 'No hubo cambios.'; return; }
    touch();
    if (has(ui.sel) && ed[ui.sel]) loadInputs();
    renderAll();
    refs['fix-msg'].textContent = (done.length > 1 ? 'Rondas ' + done.join(', ') + ' corregidas' : 'Ronda ' + done[0] + ' corregida') + '. Los totales ya cambiaron.';
  }
  function renderHistory() {
    refs.fix.disabled = playedCount() === 0;
    var head = refs['hist-head'], body = refs['hist-body'], foot = refs['hist-foot'], cnt = np();
    head.textContent = ''; body.textContent = ''; foot.textContent = '';
    refs.hist.style.minWidth = (76 + 56 * cnt) + 'px';
    head.appendChild(el('th', null, 'Ronda'));
    var t = totals();
    for (var p = 0; p < cnt; p++) head.appendChild(el('th', null, pname(p)));
    for (var i = 0; i < ROUNDS; i++) {
      var tr = el('tr', (i === ui.sel ? 'sel' : '') + (i === state.cur ? ' cur' : ''));
      tr.dataset.i = String(i);
      var first = el('td');
      var rb = el('button', 'rb', label(i));
      rb.type = 'button';
      rb.disabled = ui.readOnly;
      rb.setAttribute('aria-label', (ui.readOnly ? 'Ronda ' : 'Abrir ronda ') + label(i));
      first.appendChild(rb);
      tr.appendChild(first);
      var r = state.rounds[i];
      for (var q = 0; q < cnt; q++) tr.appendChild(el('td', r ? null : 'e', r ? String(r[q]) : '–'));
      body.appendChild(tr);
    }
    foot.appendChild(el('td', null, 'Total'));
    for (var k = 0; k < cnt; k++) foot.appendChild(el('td', null, String(t[k])));
  }

  function gameTable(g, st) {
    var wrap = el('div', 'hist-wrap'), tbl = el('table', 'tbl'), n = g.names.length;
    tbl.style.minWidth = (76 + 56 * n) + 'px';
    var thead = el('thead'), hr = el('tr');
    hr.appendChild(el('th', null, 'Ronda'));
    g.names.forEach(function (nm) { hr.appendChild(el('th', null, nm)); });
    thead.appendChild(hr);
    tbl.appendChild(thead);
    var tbody = el('tbody');
    for (var i = 0; i < ROUNDS; i++) {
      var r = g.rounds[i];
      if (!r) continue;
      var tr = el('tr');
      tr.appendChild(el('td', 'lab', label(i)));
      r.forEach(function (v) { tr.appendChild(el('td', null, String(v))); });
      tbody.appendChild(tr);
    }
    tbl.appendChild(tbody);
    var tfoot = el('tfoot'), fr = el('tr');
    fr.appendChild(el('td', null, 'Total'));
    st.t.forEach(function (v) { fr.appendChild(el('td', null, String(v))); });
    tfoot.appendChild(fr);
    tbl.appendChild(tfoot);
    wrap.appendChild(tbl);
    return wrap;
  }
  function gameTabs(g, st) {
    var wrap = el('div', 'tabbed'), bar = el('div', 'tabs');
    bar.setAttribute('role', 'tablist');
    var t0 = el('button', 'tab', 'Tabla'), t1 = el('button', 'tab', 'Gráfica');
    var p0 = el('div', 'panel'), p1 = el('div', 'panel');
    [t0, t1].forEach(function (b, k) { b.type = 'button'; b.setAttribute('role', 'tab'); b.id = 'tb' + k + '-' + g.id; });
    [p0, p1].forEach(function (p, k) { p.setAttribute('role', 'tabpanel'); p.id = 'pn' + k + '-' + g.id; });
    t0.setAttribute('aria-controls', p0.id); t1.setAttribute('aria-controls', p1.id);
    p0.setAttribute('aria-labelledby', t0.id); p1.setAttribute('aria-labelledby', t1.id);
    p0.appendChild(gameTable(g, st));
    var built = false;
    var show = setupTabs([t0, t1], [p0, p1], function (i) {
      if (i === 1 && !built) { built = true; p1.appendChild(buildChart(g.names, g.rounds, { sel: -1, hl: -1 })); }
    });
    bar.appendChild(t0);
    bar.appendChild(t1);
    wrap.appendChild(bar);
    wrap.appendChild(p0);
    wrap.appendChild(p1);
    show(0, false);
    return wrap;
  }
  function renderGames() {
    var list = refs['games-list'];
    list.textContent = '';
    if (!hist.length) {
      list.appendChild(el('p', 'empty', 'Todavía no hay partidas guardadas. Cuando termines una, aparece aquí con su fecha.'));
      return;
    }
    hist.slice().sort(function (a, b) { return b.ended - a.ended; }).forEach(function (g) {
      var st = gameStats(g);
      var d = el('details', 'game');
      d.dataset.id = g.id;
      d.open = !!ui.open[g.id];
      d.addEventListener('toggle', function () { ui.open[g.id] = d.open; });
      var sum = el('summary');
      var left = el('div', 'gl');
      left.appendChild(el('span', 'gd', fmtDate(g.started)));
      left.appendChild(el('span', 'gs', winnerText(st) + ' · ' + g.names.length + ' jugadores'));
      sum.appendChild(left);
      sum.appendChild(el('span', 'chev'));
      d.appendChild(sum);

      var body = el('div', 'gbody');
      var same = fmtDate(g.started) === fmtDate(g.ended);
      body.appendChild(el('p', 'help', st.played + ' de ' + ROUNDS + ' rondas anotadas. Inicio ' + fmtTime(g.started) + ' · Fin ' + fmtTime(g.ended) + (same ? '' : ' (' + fmtDate(g.ended) + ')') + '.'));
      var ol = el('ol', 'mini'), rank = 0;
      st.order.forEach(function (p, idx) {
        if (idx === 0 || st.t[p] !== st.t[st.order[idx - 1]]) rank = idx + 1;
        var li = el('li', st.t[p] === st.min ? 'lead' : '');
        li.appendChild(el('span', 'rk', String(rank)));
        li.appendChild(el('span', 'nm2', g.names[p]));
        li.appendChild(el('span', 'tt', String(st.t[p])));
        ol.appendChild(li);
      });
      body.appendChild(ol);
      body.appendChild(gameTabs(g, st));
      var del = el('button', 'btn danger gdel', 'Eliminar del historial');
      del.type = 'button';
      del.addEventListener('click', function () {
        if (ui.readOnly) return;
        if (ui.pendingDel !== g.id) {
          ui.pendingDel = g.id;
          del.textContent = 'Confirmar: eliminar esta partida';
          clearTimeout(ui.delTimer);
          ui.delTimer = setTimeout(function () { ui.pendingDel = ''; del.textContent = 'Eliminar del historial'; }, 5000);
          return;
        }
        clearTimeout(ui.delTimer);
        deleteGame(g.id);
      });
      body.appendChild(del);
      d.appendChild(body);
      list.appendChild(d);
    });
  }
  function renderAll() {
    renderHero();
    renderRail();
    renderNames();
    renderEntryHead();
    renderStandings();
    renderHistory();
    if (ui.tab === 1) renderChartMain();
  }

  /* arranque; si la página se recarga con una versión nueva, recupera la ronda abierta y lo escrito sin anotar */
  var hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(function () {
    return { sel: ui.sel, draft: getDraft() };
  });
  function start(d) {
    d = d || {};
    loadLocal();
    var dr = readKey(KEY_D, 30 * 60000), ph = readKey(KEY_F, 30000);
    try { localStorage.removeItem(KEY_F); } catch (e) {}
    build();
    buildPlayers();
    ui.sel = (typeof d.sel === 'number') ? clamp(d.sel) : state.cur;
    if (typeof d.sel === 'number') ui.navigated = true;
    if (!(Array.isArray(d.draft) && d.draft.some(Boolean)) && dr && Array.isArray(dr.d) && dr.d.length === np() && dr.sel >= 0 && dr.sel < ROUNDS && !has(dr.sel)) {
      d = { draft: dr.d };
      ui.sel = dr.sel;
      ui.navigated = true;
    }
    loadInputs();
    if (Array.isArray(d.draft) && d.draft.some(Boolean)) {
      d.draft.slice(0, np()).forEach(function (v, p) { refs.inputs[p].value = String(v).replace(/\D/g, '').slice(0, 3); });
      ui.dirty = true;
    }
    renderAll();
    renderGames();
    if (ui.dirty) saveDraft();
    initVoice();
    if (ph && ph.p >= 0 && ph.p < np()) openPhoto(ph.p);
    initDb();
  }
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
})();
