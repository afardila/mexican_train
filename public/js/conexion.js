/* Conecta el marcador con el servidor: datos en vivo, permiso para anotar, dictado del navegador y foto. */
(function () {
  'use strict';
  var KEY = 'trenmx.clave', clave = '';
  try {
    var m = /[#&]clave=([^&]+)/.exec(location.hash);
    if (m) { localStorage.setItem(KEY, decodeURIComponent(m[1])); history.replaceState(null, '', location.pathname); }
    clave = localStorage.getItem(KEY) || '';
  } catch (e) { if (m) clave = decodeURIComponent(m[1]); }

  addEventListener('hashchange', function () { if (/[#&]clave=/.test(location.hash)) location.reload(); });
  var permiso = !clave ? fetchPermiso().then(function (r) { return { anotar: false, fotos: r.fotos }; }) : fetchPermiso();
  function fetchPermiso() {
    return fetch('/api/permiso', { headers: clave ? { 'x-clave': clave } : {}, cache: 'no-store' }).then(function (r) { return r.json(); })
      .catch(function () { return { anotar: !!clave, fotos: false }; });       // sin red: quien tiene clave sigue anotando y se sube al volver
  }
  permiso.then(function (r) { document.documentElement.classList.toggle('sinfoto', !r.fotos); });

  /* ---- datos en vivo ---- */
  var store = null, docSubs = {}, colSubs = {}, es = null, last = 0, warnT = null;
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
  function connect() {
    if (es) es.close();
    es = new EventSource('/api/live');
    last = Date.now();
    es.addEventListener('all', function (e) { last = Date.now(); online(true); store = JSON.parse(e.data); Object.keys(docSubs).forEach(emitDoc); Object.keys(colSubs).forEach(emitCol); });
    es.addEventListener('doc', function (e) {
      last = Date.now();
      var d = JSON.parse(e.data);
      if (!store) return;
      if (d.data) store[d.path] = d.data; else delete store[d.path];
      emitDoc(d.path); emitCol(d.path.split('/')[0]);
    });
    es.addEventListener('ping', function () { last = Date.now(); online(true); });
    es.onerror = function () { online(false); };
  }
  connect();
  setInterval(function () { if (!document.hidden && (es.readyState === 2 || Date.now() - last > 45000)) { online(false); connect(); } }, 5000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - last > 21000) connect(); });
  addEventListener('online', connect);

  function write(method, p, d) {
    return fetch('/api/doc/' + p, { method: method, headers: { 'x-clave': clave, 'content-type': 'application/json' }, body: d ? JSON.stringify(d) : undefined })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); });
  }
  function sub(map, k, f, snap) {
    (map[k] = map[k] || []).push(f);
    if (store) setTimeout(function () { f(snap(k)); }, 0);
    return function () { map[k] = map[k].filter(function (x) { return x !== f; }); };
  }
  var db = {
    doc: function (p) {
      return { set: function (d) { return write('PUT', p, d); }, delete: function () { return write('DELETE', p); }, onSnapshot: function (f) { return sub(docSubs, p, f, docSnap); } };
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

  /* ---- foto ---- */
  var sample = {
    limits: function () { return Promise.resolve({ images: { maxInputBytes: 4800000, mediaTypes: ['image/jpeg', 'image/png', 'image/webp'] } }); },
    json: function (_, o) {
      return fetch('/api/fichas?t=' + (o.modelTier || 'default'), { method: 'POST', signal: o.signal, headers: { 'x-clave': clave, 'content-type': o.images[0].type }, body: o.images[0] }).then(function (r) {
        if (!r.ok) throw { code: r.status === 429 ? 'rate_limited' : r.status === 422 ? 'invalid_json' : r.status === 413 || r.status === 415 ? 'image_rejected' : 'upstream_error' };
        return r.json();
      });
    }
  };

  window.claude = {
    use: function (n) {
      if (n === 'db') return Promise.resolve(db);
      if (n === 'user') return Promise.resolve({ can: function () { return permiso.then(function (r) { return !!r.anotar; }); } });
      if (n === 'dictation') return Promise.resolve(SR ? makeDictation() : null);
      if (n === 'sample') return permiso.then(function (r) { return r.fotos ? sample : null; });
      return Promise.resolve(null);
    }
  };
})();
