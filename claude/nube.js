/* Adaptador: la app es la misma de la página web, pero aquí los datos viven en la base del artefacto.
   Solo la cuenta dueña puede escribir; las claves quedan en una ruta que nadie más puede leer. */
(function () {
  'use strict';
  var T = window.TREN = { url: '', llave: '' }, WEB = 'https://mexicantrain-docs.vercel.app/', AQUI = 'https://claude.ai/artifact/1z8rc7yMbyjG9RX3BGUngA';
  var plataforma = window.claude && window.claude.use ? function (n) { return Promise.resolve(window.claude.use(n)).catch(function () { return null; }); } : function () { return Promise.resolve(null); };

  function apodo(x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, ''); }
  T.norma = function (x) { return apodo(x).replace(/-/g, ' '); };
  T.textos = {
    cuenta: 'Tu cuenta de Claude solo puede mirar aquí. Para crear, anotar o eliminar sesiones, usa la página web: ' + WEB.slice(8, -1),
    sin_cuenta: 'Entra con tu cuenta de Claude para ver las sesiones. Sin cuenta, usa la página web: ' + WEB.slice(8, -1)
  };

  /* ---- enlace y cambio de sesión sin recargar ---- */
  var ULT = 'trenmx.ultima';
  T.delEnlace = function () {
    var m = /^#mesa-([a-z0-9-]+)$/.exec(location.hash);
    if (m) return m[1];
    try { var u = JSON.parse(sessionStorage.getItem(ULT) || 'null'); if (u && Date.now() - u.t < 60000) return u.n; } catch (e) {}     // Claude recargó la página, por ejemplo al permitir la cámara
    return '';
  };
  function recordar(n) { try { if (n) sessionStorage.setItem(ULT, JSON.stringify({ n: n, t: Date.now() })); else sessionStorage.removeItem(ULT); } catch (e) {} }
  T.ponerEnlace = function (nombre) {
    location.hash = nombre ? 'mesa-' + apodo(nombre) : '';
    recordar(nombre ? apodo(nombre) : '');
  };
  T.compartir = function (nombre) { return AQUI + '#mesa-' + apodo(nombre); };

  var html = document.getElementById('todo').innerHTML, puestos = [], relojes = [];
  var poner = EventTarget.prototype.addEventListener, reloj = window.setInterval;
  [document, window].forEach(function (o) {
    o.addEventListener = function (t, f, c) { puestos.push([o, t, f, c]); return poner.call(o, t, f, c); };
  });
  window.setInterval = function (f, ms) { var id = reloj.call(window, f, ms); relojes.push(id); return id; };
  T.recargar = function () {                                 // deja la página como recién abierta
    puestos.splice(0).forEach(function (p) { p[0].removeEventListener(p[1], p[2], p[3]); });
    relojes.splice(0).forEach(function (id) { clearInterval(id); });
    soltar();
    document.body.classList.remove('ro');
    var red = document.getElementById('sinred'); if (red) red.remove();
    document.getElementById('todo').innerHTML = html;
    T.sesion = null;
    T.arrancar();
  };
  T.alAbrir = function (s) {
    var n = apodo(s.nombre);
    window.setInterval(function () { recordar(n); }, 10000);
  };

  /* ---- base de datos ---- */
  var listo = Promise.all([plataforma('db'), plataforma('user')]).then(function (r) {
    var u = r[1];
    return Promise.resolve(u && u.can ? u.can('data.write') : null).catch(function () { return null; }).then(function (w) { return { db: r[0], escribe: w }; });
  });
  T.listo = listo;
  function hex(b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function huella(clave, sal) {
    var e = new TextEncoder();
    return crypto.subtle.importKey('raw', e.encode(clave), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode(sal), iterations: 150000 }, k, 256);
    }).then(hex);
  }
  var viva = null, colas = {}, malas = {}, muertas = {};                   // viva: lo último recibido de la sesión abierta
  function soltar() { if (viva) viva.fin.forEach(function (f) { f(); }); viva = null; }
  function ruta(id, r) { return 'sesiones/' + id + '/' + (r === 'partida/actual' ? 'datos/actual' : r); }
  function armar(a, js) {
    var d = {};
    if (a.exists) d['partida/actual'] = a.data();
    js.docs.forEach(function (x) { d['juegos/' + x.id] = x.data(); });
    return d;
  }
  function enCola(p, f) { var q = (colas[p] || Promise.resolve()).catch(function () {}).then(f); colas[p] = q; return q; }

  async function vaciar(n, id) {
    var b = 'sesiones/' + id, j = await n.db.collection(b + '/juegos').get();
    for (var i = 0; i < j.docs.length; i++) await n.db.doc(b + '/juegos/' + j.docs[i].id).delete();
    if ((await n.db.doc(b + '/datos/actual').get()).exists) await n.db.doc(b + '/datos/actual').delete();
  }

  var fn = {
    crear_sesion: async function (n, a) {
      if (n.escribe === false) return { error: 'cuenta' };
      var id = apodo(a.p_nombre), nombre = String(a.p_nombre).trim().replace(/\s+/g, ' ');
      if (id.length < 3) return { error: 'nombre' };
      if (a.p_clave.length < 4) return { error: 'clave' };
      if ((await n.db.doc('sesiones/' + id).get()).exists) return { error: 'existe' };
      await vaciar(n, id);
      delete muertas[id]; delete malas[id];
      var creada = Date.now(), sal = hex(crypto.getRandomValues(new Uint8Array(12))), h = await huella(a.p_clave, sal);
      try { await n.db.doc('claves/' + id).set({ sal: sal, hash: h }); await n.db.doc('sesiones/' + id).set({ nombre: nombre, creada: creada }); }
      catch (e) { if (e && e.code === 'invalid_argument') return { error: 'cuenta' }; throw e; }
      return { id: id, nombre: nombre, serie: creada, permiso: h };
    },
    entrar_sesion: async function (n, a) {
      var id = apodo(a.p_nombre), s = id ? await n.db.doc('sesiones/' + id).get() : { exists: false };
      if (!s.exists) return { error: 'no_existe' };
      var r = { id: id, nombre: s.data().nombre, serie: s.data().creada };
      if (!a.p_clave) return r;
      if (n.escribe === false) return { error: 'cuenta' };
      var c = await n.db.doc('claves/' + id).get();
      if (!c.exists) return { error: 'cuenta' };
      if ((malas[id] || 0) >= 10) return { error: 'espera' };
      var h = await huella(a.p_clave, c.data().sal);
      if (h !== c.data().hash) { malas[id] = (malas[id] || 0) + 1; return { error: 'clave' }; }
      r.permiso = h;
      return r;
    },
    eliminar_sesion: async function (n, a) {
      var r = await fn.entrar_sesion(n, a);
      if (r.error) return r;
      if (!r.permiso) return { error: 'clave' };
      muertas[r.id] = true;
      try { await n.db.doc('sesiones/' + r.id).delete(); } catch (e) { delete muertas[r.id]; throw e; }      // primero la sesión: los demás salen de inmediato
      await Promise.all(Object.keys(colas).map(function (p) { return p.indexOf('sesiones/' + r.id + '/') === 0 ? colas[p].catch(function () {}) : null; }));
      await vaciar(n, r.id).catch(function () {});           // si algo queda, se limpia al volver a usar el nombre
      await n.db.doc('claves/' + r.id).delete().catch(function () {});
      return { ok: true };
    },
    leer_sesion: async function (n, a) {
      if (viva && viva.id === a.p_id && viva.s && viva.a && viva.j) {
        if (!viva.s.exists) { muertas[a.p_id] = true; return null; }
        return { nombre: viva.s.data().nombre, docs: armar(viva.a, viva.j) };
      }
      var b = 'sesiones/' + a.p_id, r = await Promise.all([n.db.doc(b).get(), n.db.doc(b + '/datos/actual').get(), n.db.collection(b + '/juegos').get()]);
      if (r.some(function (x) { return x.metadata && x.metadata.fromCache; }) && !r[0].exists) throw new Error('sin confirmar');
      return r[0].exists ? { nombre: r[0].data().nombre, docs: armar(r[1], r[2]) } : null;
    },
    puede_anotar_sesion: async function (n, a) {
      if (n.escribe === false) return false;
      var c = await n.db.doc('claves/' + a.p_id).get();
      return c.exists && c.data().hash === a.p_permiso;
    },
    anotar_sesion: function (n, a) {
      if (n.escribe === false || muertas[a.p_id]) return 'sin_permiso';
      var p = ruta(a.p_id, a.p_ruta);
      return enCola(p, async function () {
        var ya = a.p_ruta === 'partida/actual' && viva && viva.a && viva.a.exists ? viva.a.data() : null;
        if (ya && ya.t > a.p_data.t) return 'viejo';
        if (muertas[a.p_id]) return 'sin_permiso';
        await n.db.doc(p).set(a.p_data);
        return 'ok';
      });
    },
    borrar_de_sesion: function (n, a) {
      if (n.escribe === false) return 'sin_permiso';
      var p = ruta(a.p_id, a.p_ruta);
      return enCola(p, async function () { await n.db.doc(p).delete(); return 'ok'; });
    }
  };

  /* misma forma que el cliente de Supabase, para no cambiar el resto de la app */
  window.supabase = { createClient: function () {
    return {
      rpc: function (nombre, args) {
        return listo.then(function (n) {
          if (!n.db) return nombre === 'leer_sesion' ? Promise.reject(new Error('sin base')) : { error: 'sin_cuenta' };
          return fn[nombre](n, args);
        }).then(function (d) { return { data: d, error: null }; }, function (e) { return { data: null, error: e || new Error('fallo') }; });
      },
      channel: function (tema) {
        var id = tema.slice('sesion:'.length), alCambiar = null;
        return {
          on: function (_, __, f) { alCambiar = f; return this; },
          subscribe: function (estado) {
            listo.then(function (n) {
              if (!n.db) { estado('CHANNEL_ERROR'); return; }
              soltar();
              var v = viva = { id: id, s: null, a: null, j: null, fin: [] }, b = 'sesiones/' + id;
              function mal() { if (viva === v) { soltar(); estado('CHANNEL_ERROR'); } }
              function oir(ref, k) {
                v.fin.push(ref.onSnapshot(function (x) {
                  if (viva !== v || (x.metadata && x.metadata.fromCache)) return;
                  v[k] = x;
                  if (v.s && v.a && v.j) alCambiar();
                }, mal));
              }
              oir(n.db.doc(b), 's'); oir(n.db.doc(b + '/datos/actual'), 'a'); oir(n.db.collection(b + '/juegos'), 'j');
              estado('SUBSCRIBED');
            });
            return this;
          }
        };
      },
      removeChannel: function () { soltar(); return Promise.resolve(); }
    };
  } };

  /* dictado y permisos: los de Claude */
  T.servicio = function (base) {
    return { use: function (n) { return n === 'dictation' || n === 'permissions' ? plataforma(n) : base(n); } };
  };
})();
