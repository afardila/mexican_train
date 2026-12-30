/* En celular o tableta la columna llena siempre el ancho. Si el navegador finge una pantalla ancha
   ("sitio para computadora") o la tableta es grande, se amplía toda la página en proporción. */
(function () {
  var last = 0;
  function fit() {
    var w = window.innerWidth, sc = window.screen || {}, z = 1;
    if (!w || w === last) return;
    last = w;
    if (window.matchMedia && matchMedia('(pointer: coarse)').matches && sc.width) {
      var o = sc.orientation && sc.orientation.type, land = o ? o.indexOf('landscape') === 0 : Math.abs(window.orientation || 0) === 90;
      var real = land ? Math.max(sc.width, sc.height) : Math.min(sc.width, sc.height);
      if (w > real * 1.1) z = w / real;
      else if (!land && w > 520) z = Math.min(w / 500, window.devicePixelRatio > 2.2 ? 3 : 1.6);
    }
    document.documentElement.style.zoom = z > 1.05 ? z.toFixed(3) : '';
  }
  fit();
  window.addEventListener('resize', fit);
})();
