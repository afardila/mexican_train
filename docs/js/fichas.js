/* Cuenta los puntos de las fichas en una foto, dentro del propio dispositivo: la foto no se envía a ningún lado.
   Idea: una ficha es una zona clara y sus puntos son manchas redondas de color o negras rodeadas de esa zona clara.
   detectarPuntos(rgba, ancho, alto) -> [{ x, y, r }] */
(function (root) {
  'use strict';

  var LADO = 1500;          // lado mayor con el que se analiza la foto

  function detectarPuntos(px, W, H) {
    var N = W * H, m = new Uint8Array(N), i, x, y;
    for (i = 0; i < N; i++) {                         // canal mínimo: el blanco queda alto; el negro y cualquier color, bajos
      var a = px[i * 4], b = px[i * 4 + 1], c = px[i * 4 + 2];
      m[i] = a < b ? (a < c ? a : c) : (b < c ? b : c);
    }
    m = suavizar(m, W, H);

    /* claridad de referencia por zonas, para aguantar sombras */
    var G = Math.max(8, Math.round(Math.max(W, H) / 90)), gw = Math.ceil(W / G), gh = Math.ceil(H / G);
    var alto = new Float32Array(gw * gh);
    for (var gy = 0; gy < gh; gy++) for (var gx = 0; gx < gw; gx++) {
      var h = new Uint16Array(256), n = 0;
      for (y = gy * G; y < Math.min(H, (gy + 1) * G); y++) for (x = gx * G; x < Math.min(W, (gx + 1) * G); x++) { h[m[y * W + x]]++; n++; }
      var q = n * 0.15, v = 255;
      while (v > 0 && (q -= h[v]) > 0) v--;
      alto[gy * gw + gx] = v;
    }
    var ref = maximo(alto, gw, gh, 2);
    var orden = Array.prototype.slice.call(alto).sort(function (p, q) { return p - q; });
    var tope = orden[Math.floor(orden.length * 0.98)];
    if (tope < 40) return [];

    /* oscuro = bastante menos claro que su alrededor; zona sin nada claro cerca = fondo.
       Se prueba con varios niveles: el más estricto rescata los puntos que caen en el borde de una sombra. */
    var ref2 = new Uint8Array(N), osc = new Uint8Array(N), cand = [];
    for (y = 0; y < H; y++) {
      var fy = Math.min(gh - 1, Math.max(0, y / G - 0.5)), y0 = Math.floor(fy), y1 = Math.min(gh - 1, y0 + 1), ty = fy - y0;
      for (x = 0; x < W; x++) {
        var fx = Math.min(gw - 1, Math.max(0, x / G - 0.5)), x0 = Math.floor(fx), x1 = Math.min(gw - 1, x0 + 1), tx = fx - x0;
        var r = (ref[y0 * gw + x0] * (1 - tx) + ref[y0 * gw + x1] * tx) * (1 - ty) + (ref[y1 * gw + x0] * (1 - tx) + ref[y1 * gw + x1] * tx) * ty;
        ref2[y * W + x] = r < tope * 0.42 ? 0 : r;
      }
    }
    [0.76, 0.6, 0.47].forEach(function (nivel) {
      for (var j = 0; j < N; j++) osc[j] = !ref2[j] || m[j] < ref2[j] * nivel ? 1 : 0;
      manchas(osc);
    });
    if (!cand.length) return [];

    /* manchas oscuras: forma, tamaño y borde claro */
    function manchas(osc) {
    var visto = new Uint8Array(N), pila = new Int32Array(N), maxA = N * 0.004, minA = 14, x, y;
    for (var i = 0; i < N; i++) {
      if (!osc[i] || visto[i]) continue;
      var t = 0, top = 0, A = 0, luz = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, bx0 = W, bx1 = 0, by0 = H, by1 = 0;
      pila[top++] = i; visto[i] = 1;
      while (top) {
        t = pila[--top]; x = t % W; y = (t - x) / W;
        A++; luz += m[t]; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
        if (x > 0 && osc[t - 1] && !visto[t - 1]) { visto[t - 1] = 1; pila[top++] = t - 1; }
        if (x < W - 1 && osc[t + 1] && !visto[t + 1]) { visto[t + 1] = 1; pila[top++] = t + 1; }
        if (y > 0 && osc[t - W] && !visto[t - W]) { visto[t - W] = 1; pila[top++] = t - W; }
        if (y < H - 1 && osc[t + W] && !visto[t + W]) { visto[t + W] = 1; pila[top++] = t + W; }
      }
      if (A < minA || A > maxA || bx0 === 0 || by0 === 0 || bx1 === W - 1 || by1 === H - 1) continue;
      var cx = sx / A, cy = sy / A, uxx = sxx / A - cx * cx + 1 / 12, uyy = syy / A - cy * cy + 1 / 12, uxy = sxy / A - cx * cy;
      var d = Math.sqrt((uxx - uyy) * (uxx - uyy) + 4 * uxy * uxy), l1 = (uxx + uyy + d) / 2, l2 = (uxx + uyy - d) / 2;
      var largo = 2 * Math.sqrt(l1), corto = 2 * Math.sqrt(Math.max(l2, 1e-6));     // semiejes de la elipse equivalente
      var lleno = A / (Math.PI * largo * corto);                                   // 1 = elipse perfecta; una dona da menos
      if (largo / corto > 2.1 || lleno < 0.72 || lleno > 1.12) continue;
      var claro = 0, K = 24, luzB = 0;
      for (var k = 0; k < K; k++) {
        var ang = k * 2 * Math.PI / K, R = Math.sqrt(A / Math.PI) + Math.max(2, largo * 0.35);
        var qx = Math.round(cx + Math.cos(ang) * R), qy = Math.round(cy + Math.sin(ang) * R);
        if (qx >= 0 && qy >= 0 && qx < W && qy < H && !osc[qy * W + qx]) { claro++; luzB += m[qy * W + qx]; }
      }
      if (claro / K < 0.7) continue;
      var contraste = 1 - (luz / A) / (luzB / claro);
      if (contraste < 0.3) continue;                                               // la textura de una tela contrasta poco
      var rr = Math.sqrt(A / Math.PI);
      if (cand.some(function (o) { return Math.hypot(o.x - cx, o.y - cy) < Math.max(o.r, rr); })) continue;   // ya estaba
      var brillo = luzB / claro / tope;
      cand.push({ x: cx, y: cy, r: rr, A: A, c: contraste * brillo * brillo });
    }
    }

    /* los puntos de una misma foto miden parecido: se busca el tamaño más repetido y se descarta lo demás */
    var mejor = null, total = -1;
    cand.forEach(function (c) {
      var s = 0;
      cand.forEach(function (o) { var e = Math.log(o.A / c.A); s += o.c * Math.exp(-e * e / 0.18); });
      s *= Math.pow(c.A, 0.8);                       // a igual cantidad, prefiere manchas grandes: el ruido suele ser pequeño
      if (s > total) { total = s; mejor = c; }
    });
    var si = cand.filter(function (c) { c.si = c.A > mejor.A * 0.4 && c.A < mejor.A * 2.6; return c.si; });
    /* foto inclinada: los puntos lejanos se ven más pequeños, pero cada uno se parece a sus vecinos */
    for (var u = 0; u < si.length; u++) cand.forEach(function (c) {
      var o = si[u], q = c.A / o.A;
      if (!c.si && q > 0.6 && q < 1.65 && c.A > mejor.A * 0.15 && c.A < mejor.A * 6 && Math.hypot(c.x - o.x, c.y - o.y) < o.r * 6) { c.si = true; si.push(c); }
    });
    return si.map(function (c) { return { x: c.x, y: c.y, r: c.r }; });
  }

  function suavizar(s, W, H) {                         // promedio 3x3
    var o = new Uint8Array(s);
    for (var y = 1; y < H - 1; y++) for (var x = 1; x < W - 1; x++) {
      var i = y * W + x;
      o[i] = (s[i - W - 1] + s[i - W] + s[i - W + 1] + s[i - 1] + s[i] + s[i + 1] + s[i + W - 1] + s[i + W] + s[i + W + 1]) / 9;
    }
    return o;
  }
  function maximo(s, w, h, k) {
    var o = new Float32Array(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var v = 0;
      for (var j = Math.max(0, y - k); j <= Math.min(h - 1, y + k); j++) for (var i = Math.max(0, x - k); i <= Math.min(w - 1, x + k); i++) if (s[j * w + i] > v) v = s[j * w + i];
      o[y * w + x] = v;
    }
    return o;
  }

  /* Pantalla de revisión: la foto con una marca en cada punto. Un toque quita o agrega.
     abrirConteo(foto, titulo).then(total) -> número de puntos, o null si se cancela */
  function abrirConteo(foto, titulo) {
    var $ = function (id) { return document.getElementById(id); };
    var caja = $('ct'), marco = $('ct-marco'), hoja = $('ct-hoja'), tela = $('ct-tela'), cont = $('ct-n'), est = $('ct-est'), usar = $('ct-usar');
    var puntos = [], zoom = 1, img = null, radio = 12;
    $('ct-h').textContent = titulo;
    est.textContent = 'Contando los puntos…';
    cont.textContent = '';
    usar.disabled = true;
    tela.width = tela.height = 0;
    caja.hidden = false;
    $('ct-x').focus();

    function ajustar() {                               // la foto cabe entera con zoom 1
      if (!img) return;
      var k = Math.min(marco.clientWidth / img.width, marco.clientHeight / img.height) * zoom;
      tela.style.width = hoja.style.width = Math.round(img.width * k) + 'px';
      tela.style.height = hoja.style.height = Math.round(img.height * k) + 'px';
      dibujar();
    }
    function dibujar() {
      var c = tela.getContext('2d'), porPx = img.width / (tela.clientWidth || img.width);
      c.drawImage(img, 0, 0);
      puntos.forEach(function (p) {
        var r = Math.max(p.r * 1.25, 4 * porPx);
        c.beginPath(); c.arc(p.x, p.y, r, 0, 7);
        c.lineWidth = Math.max(2, 4.5 * porPx * Math.min(1, zoom)); c.strokeStyle = '#14201C'; c.stroke();
        c.lineWidth = Math.max(1, 2.5 * porPx * Math.min(1, zoom)); c.strokeStyle = p.mano ? '#FFD54A' : '#4CF08A'; c.stroke();
      });
      cont.textContent = puntos.length + (puntos.length === 1 ? ' punto' : ' puntos');
      usar.textContent = 'Poner ' + cont.textContent;
    }
    function acercar(z) {
      var fx = (marco.scrollLeft + marco.clientWidth / 2) / marco.scrollWidth, fy = (marco.scrollTop + marco.clientHeight / 2) / marco.scrollHeight;
      zoom = Math.max(1, Math.min(6, z));
      ajustar();
      marco.scrollLeft = fx * marco.scrollWidth - marco.clientWidth / 2;
      marco.scrollTop = fy * marco.scrollHeight - marco.clientHeight / 2;
      $('ct-menos').disabled = zoom <= 1; $('ct-mas').disabled = zoom >= 6;
    }
    function tocar(e) {
      if (!img) return;
      var rc = tela.getBoundingClientRect(), porPx = img.width / rc.width;
      var x = (e.clientX - rc.left) * porPx, y = (e.clientY - rc.top) * porPx, cerca = -1, dist = 1e9;
      puntos.forEach(function (p, i) { var d = Math.hypot(p.x - x, p.y - y); if (d < dist) { dist = d; cerca = i; } });
      if (cerca >= 0 && dist < Math.max(puntos[cerca].r * 1.3, 9 * porPx)) puntos.splice(cerca, 1);
      else puntos.push({ x: x, y: y, r: radio, mano: true });
      usar.disabled = false;
      dibujar();
    }

    return new Promise(function (listo) {
      function cerrar(v) {
        caja.hidden = true;
        tela.removeEventListener('click', tocar);
        window.removeEventListener('resize', ajustar);
        document.removeEventListener('keydown', tecla);
        ['ct-x', 'ct-mas', 'ct-menos', 'ct-usar'].forEach(function (id) { $(id).onclick = null; });
        tela.width = tela.height = 0; img = null;          // la foto no se guarda
        listo(v);
      }
      function tecla(e) { if (e.key === 'Escape') cerrar(null); }
      $('ct-x').onclick = function () { cerrar(null); };
      $('ct-usar').onclick = function () { cerrar(puntos.length); };
      $('ct-mas').onclick = function () { acercar(zoom * 1.6); };
      $('ct-menos').onclick = function () { acercar(zoom / 1.6); };
      tela.addEventListener('click', tocar);
      window.addEventListener('resize', ajustar);
      document.addEventListener('keydown', tecla);

      createImageBitmap(foto).then(function (bm) {
        if (caja.hidden) return;
        var k = Math.min(1, LADO / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
        c.width = tela.width = Math.round(bm.width * k); c.height = tela.height = Math.round(bm.height * k);
        var g = c.getContext('2d', { willReadFrequently: true });
        g.imageSmoothingQuality = 'high';
        g.drawImage(bm, 0, 0, c.width, c.height);
        img = c;
        radio = Math.max(c.width, c.height) / 110;
        ajustar();
        setTimeout(function () {                          // deja que la foto se vea antes de ponerse a contar
          if (!img) return;
          puntos = detectarPuntos(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
          if (puntos.length) radio = puntos.map(function (p) { return p.r; }).sort(function (p, q) { return p - q; })[puntos.length >> 1];
          est.textContent = puntos.length ? 'Cada punto contado tiene un círculo. Toca uno para quitarlo, o un punto sin círculo para agregarlo.' : 'No se vieron puntos. Tócalos uno por uno, o toma otra foto con más luz y las fichas más cerca.';
          usar.disabled = !puntos.length;
          acercar(1);
        }, 60);
      }).catch(function () {
        if (caja.hidden) return;
        est.textContent = 'Esa foto no se pudo abrir. Prueba con otra en JPG o PNG.';
      });
    });
  }

  root.detectarPuntos = detectarPuntos;
  root.abrirConteo = abrirConteo;
  if (typeof module !== 'undefined' && module.exports) module.exports = detectarPuntos;
})(typeof window !== 'undefined' ? window : globalThis);
