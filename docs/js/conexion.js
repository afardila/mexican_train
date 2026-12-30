/* Conecta el marcador con Supabase: datos en vivo, permiso para anotar y dictado del navegador. */
(function () {
  'use strict';
  var KEY = 'trenmx.clave', clave = '';
  try {
    var m = /[#&]clave=([^&]+)/.exec(location.hash);
    if (m) { localStorage.setItem(KEY, decodeURIComponent(m[1])); history.replaceState(null, '', location.pathname); }
    clave = localStorage.getItem(KEY) || '';
  } catch (e) { if (m) clave = decodeURIComponent(m[1]); }

  addEventListener('hashchange', function () { if (/[#&]clave=/.test(location.hash)) location.reload(); });
  /* config.js trae la dirección y la llave pública de Supabase; esa llave solo permite leer */
  var sb = window.supabase.createClient(window.TREN.url, window.TREN.llave, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  document.documentElement.classList.add('sinfoto');       // leer fotos necesita una clave de pago

  var permiso = !clave ? Promise.resolve(false) : Promise.resolve(sb.rpc('puede_anotar', { p_clave: clave })).then(function (r) {
    return r.error ? true : r.data === true;                // sin red: quien tiene clave sigue anotando y se sube al volver
  }, function () { return true; });

  /* botón "Quiero anotar": revisa la clave y, si es correcta, la guarda y recarga */
  window.entrarConClave = function (c) {
    return Promise.resolve(sb.rpc('puede_anotar', { p_clave: c })).then(function (r) {
      if (r.error) return 'red';
      if (r.data !== true) return 'mala';
      try { localStorage.setItem(KEY, c); } catch (e) { return 'guardar'; }
      location.reload();
      return 'ok';
    }, function () { return 'red'; });
  };

  /* ---- datos en vivo ---- */
  var store = null, docSubs = {}, colSubs = {}, warnT = null, canal = null, vivo = false, fallo = false, pidiendo = false;
  function meta() { return { fromCache: false }; }
  function docSnap(p) { return { exists: !!store[p], data: function () { return store[p]; }, metadata: meta() }; }
  function colSnap(c) {
    return { metadata: meta(), docs: Object.keys(store).filter(function (k) { return k.indexOf(c + '/') === 0; }).map(function (k) { return { id: k.split('/')[1], data: function () { return store[k]; } }; }) };
  }
  function emitDoc(p) { (docSubs[p] || []).forEach(function (f) { f(docSnap(p)); }); }
  function emitCol(c) { (colSubs[c] || []).forEach(function (f) { f(colSnap(c)); }); }
  function online(on) {
    var n = document.getElementById('sinred');
    if (on) { clearTimeout(warnT); warnT = null; if (n) n.hidden = true; return; }
    if (warnT) return;
    warnT = setTimeout(function () {
      if (!n) { n = document.createElement('div'); n.id = 'sinred'; n.setAttribute('role', 'status'); n.textContent = 'Sin conexión. Reintentando…'; document.body.appendChild(n); }
      n.hidden = false;
    }, 3000);
  }
  function orden(o) { return JSON.stringify(Object.keys(o).sort().map(function (k) { return [k, o[k].json]; })); }
  /* trae todo; avisa a la página solo si algo cambió o si se venía de un fallo */
  function cargar() {
    if (pidiendo) return;
    pidiendo = true;
    Promise.resolve(sb.from('documentos').select('ruta,data').retry(false)).catch(function (e) { return { error: e }; }).then(function (r) {
      pidiendo = false;
      if (r.error) { fallo = true; online(false); return; }
      var nuevo = {};
      r.data.forEach(function (d) { nuevo[d.ruta] = d.data; });
      var igual = store && !fallo && orden(nuevo) === orden(store);
      store = nuevo; fallo = false;
      online(true);
      if (!igual) { Object.keys(docSubs).forEach(emitDoc); Object.keys(colSubs).forEach(emitCol); }
    });
  }
  function escuchar() {
    if (canal) sb.removeChannel(canal);
    vivo = false;
    var este = canal = sb.channel('partida-' + Date.now()).on('postgres_changes', { event: '*', schema: 'public', table: 'documentos' }, function (m) {
      if (!store) return;
      var fila = m.eventType === 'DELETE' ? m.old : m.new;
      if (!fila || !fila.ruta || (m.eventType !== 'DELETE' && !fila.data)) return cargar();
      if (m.eventType === 'DELETE') delete store[fila.ruta]; else store[fila.ruta] = fila.data;
      online(true);
      emitDoc(fila.ruta); emitCol(fila.ruta.split('/')[0]);
    }).subscribe(function (estado) {
      if (canal !== este) return;
      vivo = estado === 'SUBSCRIBED';
      cargar();                                             // al conectar, por si algo cambió; al caerse, para saber si hay red
    });
  }
  cargar();
  escuchar();
  var vuelta = 0;
  setInterval(function () {                                 // respaldo: si el canal en vivo falla, pregunta cada 5 segundos
    if (document.hidden) return;
    vuelta++;
    if (!vivo || fallo || vuelta % 12 === 0) cargar();
    if (!vivo && vuelta % 6 === 0) escuchar();
  }, 5000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { cargar(); if (!vivo) escuchar(); } });
  addEventListener('online', function () { cargar(); escuchar(); });

  function escribir(fn, args) {
    args.p_clave = clave;
    return Promise.resolve(sb.rpc(fn, args)).then(function (r) {
      if (r.error || r.data !== 'ok') throw new Error(r.error ? r.error.message : r.data);
    }).catch(function (e) { fallo = true; setTimeout(cargar, 3000); throw e; });
  }
  function sub(map, k, f, snap) {
    (map[k] = map[k] || []).push(f);
    if (store) setTimeout(function () { f(snap(k)); }, 0);
    return function () { map[k] = map[k].filter(function (x) { return x !== f; }); };
  }
  var db = {
    doc: function (p) {
      return {
        set: function (d) { return escribir('anotar', { p_ruta: p, p_data: d }); },
        delete: function () { return escribir('borrar', { p_ruta: p }); },
        onSnapshot: function (f) { return sub(docSubs, p, f, docSnap); }
      };
    },
    collection: function (c) { return { onSnapshot: function (f) { return sub(colSubs, c, f, colSnap); } }; }
  };

  /* ---- dictado con el reconocimiento de voz del navegador ---- */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function makeDictation() {
    var h = { partial: [], final: [], state: [] }, rec = null, on = false, pend = null, stopW = [], android = /android/i.test(navigator.userAgent), fails = 0;
    function fire(k, v) { h[k].forEach(function (f) { f(v); }); }
    function add(k) { return function (f) { h[k].push(f); return function () { h[k] = h[k].filter(function (x) { return x !== f; }); }; }; }
    function end(reason, code) {
      on = false; rec = null;
      if (pend) { pend.no({ code: code || 'stopped', message: reason }); pend = null; }
      fire('state', { state: 'idle', reason: reason });
      stopW.splice(0).forEach(function (f) { f(); });
    }
    function open(lang) {
      var r = rec = new SR(), err = '';
      r.lang = lang; r.continuous = true; r.interimResults = true;
      r.onstart = function () { if (pend) { pend.ok(); pend = null; } if (on) fire('state', { state: 'listening' }); };
      r.onresult = function (e) {
        fails = 0;
        var guess = '';
        for (var i = e.resultIndex; i < e.results.length; i++) {
          var a = e.results[i][0];
          if (!e.results[i].isFinal) guess += a.transcript;
          else if (a.transcript && !(android && a.confidence === 0)) fire('final', { text: ' ' + a.transcript.trim() });
        }
        fire('partial', { text: guess });
      };
      r.onerror = function (e) { err = e.error; };
      r.onend = function () {
        if (rec !== r) return;
        if (err === 'not-allowed' || err === 'service-not-allowed') return end('not_granted', 'not_granted');
        if (err === 'audio-capture' || err === 'language-not-supported') return end('unavailable', 'unavailable');
        if (!on) return end('stopped');
        if (err === 'network' || ++fails > 20) return end('upstream_error', 'upstream_error');
        setTimeout(function () { if (on && rec === r) open(lang); else if (rec === r) end('stopped'); }, 150);   // el navegador corta tras un silencio: sigue escuchando
      };
      try { r.start(); } catch (e) { end('upstream_error', 'upstream_error'); }
    }
    document.addEventListener('visibilitychange', function () { if (document.hidden && on) ns.stop(); });
    var ns = {
      start: function () {
        if (on) return Promise.resolve();
        on = true; fails = 0;
        return new Promise(function (ok, no) { pend = { ok: ok, no: no }; fire('state', { state: 'starting' }); open('es-CO'); });
      },
      stop: function () {
        if (!rec) return Promise.resolve();
        on = false;
        return new Promise(function (ok) { stopW.push(ok); try { rec.stop(); } catch (e) {} setTimeout(function () { if (rec && !on) end('stopped'); }, 1500); });
      },
      active: function () { return on; }, onPartial: add('partial'), onFinal: add('final'), onState: add('state')
    };
    return ns;
  }

  /* app.js pide sus servicios por aquí */
  window.claude = {
    use: function (n) {
      if (n === 'db') return Promise.resolve(db);
      if (n === 'user') return Promise.resolve({ can: function () { return permiso; } });
      if (n === 'dictation') return Promise.resolve(SR ? makeDictation() : null);
      return Promise.resolve(null);
    }
  };
})();
