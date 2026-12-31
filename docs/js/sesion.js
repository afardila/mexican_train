/* Pantalla inicial: crear una sesión, unirse a una o volver a una reciente.
   La sesión abierta va en la dirección (#sesion=nombre), así el enlace se puede compartir y recargar. */
(function () {
  'use strict';
  var K_REC = 'trenmx.recientes', K_PER = 'trenmx.permisos';
  var $ = function (id) { return document.getElementById(id); };
  /* la llave de config.js es pública: solo permite llamar a las funciones de supabase/esquema.sql */
  var sb = window.TREN.sb = window.supabase.createClient(window.TREN.url, window.TREN.llave, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });

  function leer(k, si) { try { var v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' ? v : si; } catch (e) { return si; } }
  function guardar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function norma(x) { return String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase(); }
  function recientes() { var r = leer(K_REC, []); return Array.isArray(r) ? r.filter(function (s) { return s && s.id && s.nombre; }) : []; }
  function enlace(nombre) { return location.pathname + '#sesion=' + encodeURIComponent(nombre); }
  function delEnlace() {
    var m = /[#&]sesion=([^&]+)/.exec(location.hash);
    try { return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : ''; } catch (e) { return ''; }
  }
  function llamar(fn, args) {
    return Promise.resolve(sb.rpc(fn, args)).then(function (r) { return r.error || !r.data ? { error: 'red' } : r.data; }, function () { return { error: 'red' }; });
  }

  var TEXTO = {
    red: 'No hay conexión. Revisa tu internet e intenta de nuevo.',
    nombre: 'Usa entre 3 y 30 letras o números en el nombre.',
    clave: 'La clave no es correcta.',
    existe: 'Ya hay una sesión con ese nombre. Elige otro, o únete a ella.',
    no_existe: 'No hay ninguna sesión con ese nombre. Revisa cómo está escrito.',
    espera: 'Demasiados intentos con esa clave. Espera 15 minutos.',
    borrar: 'Escribe la clave de la sesión.',
    lleno: 'Hay demasiadas sesiones en este momento. Intenta más tarde.'
  };

  /* ---- abrir una sesión ---- */
  var abierta = null;
  function abrir(s) {
    if (abierta) return;
    if (s.permiso) { var p = leer(K_PER, {}); p[s.id] = s.permiso; guardar(K_PER, p); }
    guardar(K_REC, [{ id: s.id, nombre: s.nombre, serie: s.serie }].concat(recientes().filter(function (x) { return x.id !== s.id; })).slice(0, 8));
    abierta = window.TREN.sesion = { id: s.id, nombre: s.nombre, serie: s.serie, permiso: s.permiso || leer(K_PER, {})[s.id] || '' };
    history.replaceState(null, '', enlace(s.nombre));
    $('inicio').hidden = true;
    ['nueva', 'unirse', 'borrar'].forEach(function (id) { $(id).hidden = true; });
    $('marcador').hidden = false;
    $('ses-n').textContent = s.nombre;
    scrollTo(0, 0);
    window.conectarSesion();
    window.iniciarMarcador();
  }
  /* conexion.js avisa si la sesión ya no existe en el servidor */
  window.TREN.perdida = function () {
    var s = abierta;
    if (!s) return;
    olvidar(s);
    dejarAviso('La sesión «' + s.nombre + '» fue eliminada.');
    salir();
  };
  /* borra de este dispositivo todo lo de una sesión */
  function olvidar(s) {
    var p = leer(K_PER, {}); delete p[s.id]; guardar(K_PER, p);
    guardar(K_REC, recientes().filter(function (x) { return x.id !== s.id; }));
    try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('trenmx.' + s.id + '.') === 0) localStorage.removeItem(k); }); } catch (e) {}
  }
  function dejarAviso(t) { try { sessionStorage.setItem('trenmx.aviso', t); } catch (e) {} }
  function tomarAviso() { try { var t = sessionStorage.getItem('trenmx.aviso') || ''; sessionStorage.removeItem('trenmx.aviso'); return t; } catch (e) { return ''; } }
  function salir() { history.replaceState(null, '', location.pathname); location.reload(); }

  /* botón "Quiero anotar" dentro de una sesión que se está mirando */
  window.entrarConClave = function (c) {
    return llamar('entrar_sesion', { p_nombre: abierta.nombre, p_clave: c }).then(function (r) {
      if (r.error) return TEXTO[r.error] || TEXTO.red;
      var p = leer(K_PER, {}); p[r.id] = r.permiso;
      guardar(K_REC, recientes().map(function (x) { return x.id === r.id ? { id: r.id, nombre: r.nombre, serie: r.serie } : x; }));
      if (!guardar(K_PER, p)) return 'Este navegador no deja guardar el permiso. Sal del modo privado.';
      location.reload();
      return '';
    });
  };
  window.olvidarPermiso = function () { var p = leer(K_PER, {}); delete p[abierta.id]; guardar(K_PER, p); };

  /* ---- pantalla inicial ---- */
  function hoja(id, boton) {
    var h = $(id), form = h.querySelector('form'), msg = h.querySelector('.msg'), ok = form.querySelector('[type="submit"]');
    function cerrar() { h.hidden = true; $(boton).focus(); }
    function mostrar(nombre) {
      msg.textContent = '';
      h.hidden = false;
      if (nombre) form.nombre.value = nombre;
      (nombre ? form.clave : form.nombre).focus();
    }
    $(boton).addEventListener('click', function () { mostrar(''); });
    h.querySelector('.cerrar').addEventListener('click', cerrar);
    h.addEventListener('click', function (e) { if (e.target === h) cerrar(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !h.hidden) cerrar(); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var nombre = form.nombre.value.trim().replace(/\s+/g, ' '), clave = form.clave.value.trim(), nueva = id === 'nueva';
      if (!/^[a-z0-9][a-z0-9 _-]{2,29}$/.test(norma(nombre))) { msg.textContent = TEXTO.nombre; form.nombre.focus(); return; }
      if (nueva && clave.length < 4) { msg.textContent = 'Pon una clave de al menos 4 letras o números.'; form.clave.focus(); return; }
      ok.disabled = true;
      msg.textContent = '';
      llamar(nueva ? 'crear_sesion' : 'entrar_sesion', { p_nombre: nombre, p_clave: clave }).then(function (r) {
        ok.disabled = false;
        if (r.error) { msg.textContent = nueva && r.error === 'clave' ? 'Pon una clave de 4 a 40 letras o números.' : TEXTO[r.error] || TEXTO.red; return; }
        form.reset();
        abrir(r);
      });
    });
    return mostrar;
  }
  var CANECA = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/></svg>';
  /* ---- eliminar: siempre pide la clave, aunque el dispositivo ya pueda anotar ---- */
  var porBorrar = null, volver = null;
  function pedirBorrar(s, boton) {
    porBorrar = s; volver = boton;
    $('borrar-n').textContent = s.nombre;
    $('borrar-c').value = '';
    $('borrar-m').textContent = '';
    $('borrar-q').hidden = !!abierta;
    $('borrar').hidden = false;
    $('borrar-c').focus();
  }
  function cerrarBorrar() { $('borrar').hidden = true; if (volver && volver.isConnected) volver.focus(); }
  function borrar(e) {
    e.preventDefault();
    var s = porBorrar, clave = $('borrar-c').value.trim(), ok = $('borrar-ok');
    if (!clave) { $('borrar-m').textContent = TEXTO.borrar; $('borrar-c').focus(); return; }
    ok.disabled = true;
    $('borrar-m').textContent = '';
    llamar('eliminar_sesion', { p_nombre: s.nombre, p_clave: clave }).then(function (r) {
      ok.disabled = false;
      if (r.error && r.error !== 'no_existe') { $('borrar-m').textContent = TEXTO[r.error] || TEXTO.red; return; }
      if (abierta && abierta.id !== s.id) return;
      var t = r.error ? 'La sesión «' + s.nombre + '» ya no existía.' : 'Sesión «' + s.nombre + '» eliminada.';
      olvidar(s);
      if (abierta) { dejarAviso(t); salir(); return; }
      cerrarBorrar();
      verInicio(t);
    });
  }

  function verInicio(aviso) {
    $('inicio').hidden = false;
    $('ini-msg').textContent = aviso || '';
    var lista = $('ini-rec'), permisos = leer(K_PER, {}), r = recientes();
    lista.textContent = '';
    $('ini-tus').hidden = !r.length;
    r.forEach(function (s) {
      var b = document.createElement('button'), n = document.createElement('b'), q = document.createElement('span');
      b.type = 'button'; b.className = 'rec';
      n.textContent = s.nombre;
      q.textContent = permisos[s.id] ? 'Puedes anotar' : 'Solo mirar';
      b.appendChild(n); b.appendChild(q);
      b.addEventListener('click', function () { abrir(s); });
      var fila = document.createElement('div'), x = document.createElement('button');
      fila.className = 'recr';
      x.type = 'button'; x.className = 'caneca';
      x.innerHTML = CANECA;
      x.setAttribute('aria-label', 'Eliminar la sesión ' + s.nombre);
      x.title = 'Eliminar sesión';
      x.addEventListener('click', function () { pedirBorrar(s, x); });
      fila.appendChild(b); fila.appendChild(x);
      lista.appendChild(fila);
    });
  }

  function arrancar() {
    hoja('nueva', 'ini-nueva');
    hoja('unirse', 'ini-unirse');
    $('ses-salir').addEventListener('click', salir);
    $('ses-del').addEventListener('click', function () { pedirBorrar(abierta, this); });
    $('borrar-f').addEventListener('submit', borrar);
    $('borrar-x').addEventListener('click', cerrarBorrar);
    $('borrar-q').addEventListener('click', function () { olvidar(porBorrar); cerrarBorrar(); verInicio('«' + porBorrar.nombre + '» ya no aparece en tu lista. La sesión sigue existiendo.'); });
    $('borrar').addEventListener('click', function (e) { if (e.target === this) cerrarBorrar(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('borrar').hidden) cerrarBorrar(); });
    $('ses-comp').addEventListener('click', function () {
      var url = location.origin + enlace(abierta.nombre), b = this;
      function dicho(t) { b.textContent = t; setTimeout(function () { b.textContent = 'Compartir'; }, 2500); }
      if (navigator.share) { navigator.share({ title: 'Tren mexicano: ' + abierta.nombre, text: 'Sigue la partida en vivo', url: url }).catch(function () {}); return; }
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { dicho('Enlace copiado'); }, function () { dicho('No se pudo copiar'); });
    });
    addEventListener('hashchange', function () { if (norma(delEnlace()) !== norma(abierta ? abierta.nombre : '')) location.reload(); });

    var nombre = delEnlace();
    if (!nombre) { verInicio(tomarAviso()); return; }
    var ya = recientes().filter(function (s) { return norma(s.nombre) === norma(nombre); })[0];
    if (ya) { abrir(ya); return; }
    verInicio('Abriendo «' + nombre.slice(0, 30) + '»…');
    llamar('entrar_sesion', { p_nombre: nombre, p_clave: '' }).then(function (r) {
      if (abierta) return;
      if (r.error) { $('ini-msg').textContent = r.error === 'no_existe' ? 'No hay ninguna sesión llamada «' + nombre.slice(0, 30) + '».' : TEXTO[r.error] || TEXTO.red; return; }
      abrir(r);
    });
  }
  window.TREN.arrancar = arrancar;
})();
