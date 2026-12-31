"""Arma la versión del artefacto de Claude (un solo archivo) a partir de docs/ y claude/nube.js.
Uso: python3 claude/construir.py salida.html"""
import os, re, sys
AQUI=os.path.dirname(os.path.abspath(__file__))+'/'
D=AQUI+'../docs/'
L=lambda p:open(p,encoding='utf8').read()
def rep(s,a,b,n=1):
    assert s.count(a)==n,(a[:90],s.count(a)); return s.replace(a,b)
h=L(D+'index.html')
# --- cabecera
h=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>\n|<meta name="referrer"[^>]*>\n|<meta name="description"[^>]*>\n|<meta name="robots"[^>]*>\n|<meta property="og:[^>]*>\n|<link rel="icon"[^>]*>\n','',h)
h=rep(h,'<title>Marcador de tren mexicano</title>\n','''<title>Marcador de tren mexicano</title>
<meta name="claude:search" content="Marcador de puntos en vivo para el dominó tren mexicano, también llamado trencito mexicano. Abre en una pantalla verde con una ficha doble 12 para crear una sesión con nombre y clave o unirse a una. Cada sesión lleva sus rondas del doble 12 al doble 0, con dictado por nombre, conteo de fichas desde una foto, podio, gráfica, corrección de puntajes e historial de partidas.">
''')
h=rep(h,'<link rel="stylesheet" href="css/estilos.css">','<style>\n'+L(D+'css/estilos.css')+'''.ini-w { margin: 0; font-size: 14px; color: var(--ink-2); }
.ini-w a { color: var(--felt); font-weight: 600; }
</style>''')
h=rep(h,'<script src="js/ajuste.js"></script>','<script>\n'+L(D+'js/ajuste.js')+'</script>')
# --- cuerpo
i=h.index('<body>')+6; j=h.index('<script src="js/externo')
cuerpo=h[i:j]
cuerpo=rep(cuerpo,'  <p id="ini-msg" class="msg" role="status"></p>\n','''  <p id="ini-msg" class="msg" role="status"></p>
  <p class="ini-w">Aquí solo anota la cuenta dueña del marcador; las demás cuentas de Claude pueden mirar. Para que cualquiera anote con la clave, usa la <a href="https://mexicantrain-docs.vercel.app/" target="_blank" rel="noopener">página web</a>.</p>
''')
s=L(D+'js/sesion.js')
s=rep(s,"  function norma(x) {","  var norma = window.TREN.norma;\n  function normaWeb(x) {")
a=s.index("  function normaWeb"); b=s.index("\n",a); s=s[:a]+s[b+1:]
a=s.index("  function enlace(nombre)"); b=s.index("  function llamar("); s=s[:a]+"  var delEnlace = window.TREN.delEnlace;\n"+s[b:]
s=rep(s,"  /* ---- abrir una sesión ---- */","  Object.assign(TEXTO, window.TREN.textos);\n\n  /* ---- abrir una sesión ---- */")
s=rep(s,"    history.replaceState(null, '', enlace(s.nombre));","    window.TREN.ponerEnlace(s.nombre);\n    window.TREN.alAbrir(s);")
s=rep(s,"  function salir() { history.replaceState(null, '', location.pathname); location.reload(); }","  function recargar() { abierta = null; window.TREN.recargar(); }\n  function salir() { window.TREN.ponerEnlace(''); recargar(); }")
s=rep(s,"location.reload()","recargar()",2)
a=s.index("      var url = location.origin"); b=s.index("    });\n",s.index("No se pudo copiar"))
s=s[:a]+'''      var url = window.TREN.compartir(abierta.nombre), b = this;
      function dicho(t) { b.textContent = t; setTimeout(function () { b.textContent = 'Compartir'; }, 2500); }
      Promise.resolve().then(function () { return navigator.clipboard.writeText(url); }).then(function () { dicho('Enlace copiado'); }, function () { dicho('No se pudo copiar'); });
'''+s[b:]
s=rep(s,"/^[a-z0-9][a-z0-9 _-]{2,29}$/.test(norma(nombre))","/^[a-z0-9][a-z0-9 ]{2,29}$/.test(norma(nombre))")
c=rep(L(D+'js/conexion.js'),"  window.claude = {","  window.TRENAPI = {")
c=c.rstrip(); assert c.endswith("};"); c=c[:-2]+"  window.TRENAPI = window.TREN.servicio(window.TRENAPI.use);\n};\n"
ap=L(D+'js/app.js').replace('window.claude','window.TRENAPI')
js=[L(AQUI+'nube.js'),s,c,L(D+'js/dictado.js'),L(D+'js/fichas.js'),ap,L(D+'js/inicio.js')]
for x in js: assert '</script' not in x
h=h[:i]+'\n<div id="todo">'+cuerpo.rstrip()+'\n</div>\n'+'\n'.join('<script>\n'+x.rstrip()+'\n</script>' for x in js)+'\n</body>\n</html>\n'
assert 'src="js/' not in h
open(sys.argv[1],'w',encoding='utf8').write(h); print(len(h.encode()))
