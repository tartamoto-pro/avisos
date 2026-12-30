/**
 * Descargas de GNL y GLP — lee los correos del Centro de Control de Redexis y apunta cada descarga
 * en la página de avisos de la oficina, en la columna «GNL», con su día y su hora.
 * GNL: del texto del correo (plantas de Hellín, Tobarra y Casas-Ibáñez). GLP: del archivo .csv adjunto (depósitos).
 *
 * Cómo ponerlo en marcha (en la cuenta de Gmail donde LLEGAN esos correos):
 *  1. Entra en script.google.com con esa cuenta → «Nuevo proyecto».
 *  2. Borra lo que haya, pega este archivo entero y pon abajo la CLAVE de los avisos.
 *  3. Guarda (disquete).
 *  4. Arriba, en el desplegable de funciones, elige «probar» y pulsa ▶ Ejecutar.
 *     La primera vez pide permisos (Gmail y conectarse a la hoja de avisos): acéptalos.
 *     En «Registro de ejecución» verás qué descargas ha entendido, SIN apuntar nada.
 *  5. Si está bien, elige «instalar» y pulsa ▶ Ejecutar. Desde ese momento revisa el correo cada 10 minutos.
 *
 * Qué hace:
 *  - Junta todos los correos de una misma descarga (el original, «MODIFICACION:», «RE:», el del nº de pedido…)
 *    por el asunto, y se queda con lo último que diga Redexis.
 *  - Solo apunta nuestras plantas (Hellín, Tobarra y Casas-Ibáñez). Si va compartida con otra (Denia…), lo pone en el texto.
 *  - Lo tachado en el correo no cuenta. Si cambian el día, cambia el aviso; si quitan una planta o anulan, se borra
 *    (si ya estaba asignado a un técnico no se borra: se marca «❌ ANULADA» y se deja un comentario).
 */

var URL_AVISOS = 'https://script.google.com/macros/s/AKfycbzAIHMj1ZlMJWXcYKGs1K8TueL8IcV_91yHPABzSwBlFWr9S1EhdyYmPpL-RbLR-k8ZNg/exec';
var CLAVE = 'pon-aqui-la-clave-de-los-avisos';
var REMITENTE = 'cce.redexisgas@redexis.es';
var DIAS = 30;                 // cuántos días atrás mira el correo
var COLUMNA = 'GNL - GLP';     // «técnico» donde caen las descargas nuevas (GNL y GLP)
var COLUMNA_GLP = COLUMNA;
var VIEJAS = ['GNL', 'GLP'];   // nombres de columna de antes: cuentan como «sin asignar»

// Nuestras plantas: cómo pueden venir escritas → cómo se apuntan
var PLANTAS = [
  { re: /hell[ií]n/i, nombre: 'Hellín' },
  { re: /tobarra/i, nombre: 'Tobarra' },
  { re: /casas[\s\-]*(de\s+)?ib[aá][ñn]ez/i, nombre: 'Casas-Ibáñez' }
];

var DIAS_SEM = { lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6, domingo: 0 };
var MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };

function sinTilde_(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

/* Asunto sin «RE:», «RV:», «MODIFICACION:»… para juntar los correos de la misma descarga */
function asuntoBase_(s) {
  var t = String(s || '').trim(), antes;
  do {
    antes = t;
    t = t.replace(/^\s*(re|rv|fw|fwd|reenviado|respuesta|modificaci[oó]n|modificado|cambio|anulaci[oó]n|anulada|anulado|urgente|importante|aviso)\s*[:\-]\s*/i, '');
    // también sin dos puntos: «ANULADA Descargas de GNL…», «MODIFICACION Multidescarga de…»
    t = t.replace(/^\s*(modificaci[oó]n|modificada|modificado|anulaci[oó]n|anulada|anulado|cancelaci[oó]n|cancelada|cancelado)\s+(?=(multi)?descargas?\b|cisterna|pedido)/i, '');
  } while (t !== antes);
  t = t.replace(/[\s\-–]+(limitad[ao]s?|limitaci[oó]n)\s*$/i, '');   // «… 29 y 31-12-2026 LIMITADA» va con su descarga
  return sinTilde_(t).replace(/\s+/g, ' ').trim();
}
/* cómo se juntaban antes (para limpiar los avisos repetidos que salieron de un «MODIFICACION …» sin dos puntos) */
function asuntoBaseViejo_(s) {
  var t = String(s || '').trim(), antes;
  do { antes = t; t = t.replace(/^\s*(re|rv|fw|fwd|reenviado|respuesta|modificaci[oó]n|modificado|cambio|anulaci[oó]n|anulada|anulado|urgente|importante|aviso)\s*[:\-]\s*/i, ''); } while (t !== antes);
  return sinTilde_(t).replace(/\s+/g, ' ').trim();
}

/* HTML del correo → texto, quitando lo tachado y lo citado (el correo anterior que va debajo) */
function textoCompleto_(html, plano) {
  var h = String(html || '');
  if (!h) return String(plano || '');
  h = h.replace(/<(s|strike|del)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  return h.replace(/<(br|\/p|\/div|\/tr|\/li)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z]+;/gi, ' ');
}
function textoCorreo_(html, plano) {
  var h = String(html || '');
  if (h) {
    h = h.replace(/<(s|strike|del)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
    // trozos con estilo tachado (Outlook)
    for (var i = 0; i < 5; i++) h = h.replace(/<(span|font|p|div|td)\b[^>]*line-through[^>]*>(?:(?!<\1\b)[\s\S])*?<\/\1>/gi, ' ');
    h = h.replace(/<div[^>]*(gmail_quote|divRplyFwdMsg|OutlookMessageHeader|x_divRplyFwdMsg)[\s\S]*$/i, '');
    h = h.replace(/<blockquote[\s\S]*$/i, '');
    h = h.replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(n); })
      .replace(/&[a-z]+;/gi, ' ');
  } else h = String(plano || '');
  // corta en la cabecera del correo citado
  var lineas = h.split(/\n/), fuera = [], hayTexto = 0;
  for (var k = 0; k < lineas.length; k++) {
    var l = lineas[k].replace(/\s+/g, ' ').trim();
    var cab = /^(de|from)\s*:\s.*(@|centro control)/i.test(l) || /^(enviado|enviado el|sent|para|to|cc|asunto|subject)\s*:/i.test(l) || /^-{2,}\s*(mensaje (original|reenviado)|original message|forwarded message)/i.test(l) || /^el .{5,80} escribi[oó]:?$/i.test(l);
    // correo reenviado: la cabecera va ARRIBA del todo (se salta); si va debajo del texto, es el correo citado (se corta)
    if (cab) { if (hayTexto >= 2) break; continue; }
    if (/^>/.test(l)) continue;
    if (/[a-z]{3}/i.test(l) && !/^(buenos d[ií]as|buenas tardes|hola)\b/i.test(l)) hayTexto++;
    if (/^>/.test(l)) continue;
    fuera.push(l);
  }
  return fuera.join('\n');
}

/* Lo que dice UN correo: plantas (con %), días y horas, nº de pedido, si anula */
function leerCorreo_(texto, fechaCorreo) {
  var t = texto, r = { plantas: [], otras: [], dias: [], pedido: '', anula: false, carga: '' };
  // plantas con porcentaje: «1º Planta de HELLÍN (80%)»
  var reP = /(?:(\d)\s*[ºª°o]\.?\s*)?planta\s+(?:de\s+)?(?:gnl\s+)?(?:de\s+)?([A-Za-zÁÉÍÓÚÑáéíóúñ\-\. ]+?)\s*\(\s*(\d{1,3})\s*%\s*\)/gi, m;
  while ((m = reP.exec(t))) {
    var nom = m[2].trim(), pct = Number(m[3]), orden = Number(m[1] || 0);
    var nuestra = PLANTAS.filter(function (p) { return p.re.test(nom); })[0];
    if (nuestra) { if (pct > 0 && !r.plantas.some(function (x) { return x.nombre === nuestra.nombre; })) r.plantas.push({ nombre: nuestra.nombre, pct: pct, orden: orden }); }
    else if (pct > 0) r.otras.push({ nombre: nom.replace(/\s+/g, ' ').toUpperCase(), pct: pct, orden: orden });
  }
  // sin porcentajes: «Planta GNL de CASAS IBAÑEZ» → entera
  if (!r.plantas.length && !r.otras.length) {
    PLANTAS.forEach(function (p) { if (new RegExp('planta[^\\n]{0,25}' + p.re.source, 'i').test(t)) r.plantas.push({ nombre: p.nombre, pct: 100, orden: 0 }); });
  }
  // «ANULANDO la del martes»
  var anuladoDia = {};
  var reA = /anula\w*\s+(?:la|el|las|los)?\s*(?:del?\s+|de\s+la\s+del?\s+)?(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)/gi;
  while ((m = reA.exec(t))) anuladoDia[DIAS_SEM[sinTilde_(m[1])]] = true;
  // días: «Lunes 21 de diciembre 10:00 horas 1 cisterna»
  var reD = /(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s+(\d{1,2})\s+de\s+([a-z]+)\s+(?:a\s+las\s+)?(\d{1,2})(?:[:\.h](\d{2}))?\s*(?:h\b\.?|horas?)?\s*[-–]?\s*(\d+)?\s*cisternas?/gi;
  while ((m = reD.exec(t))) {
    var ds = DIAS_SEM[sinTilde_(m[1])], mes = MESES[sinTilde_(m[3])];
    if (!mes || anuladoDia[ds]) continue;
    var anyo = fechaCorreo.getFullYear();
    if (mes < fechaCorreo.getMonth() + 1 - 6) anyo++;            // diciembre → enero
    var f = anyo + '-' + ('0' + mes).slice(-2) + '-' + ('0' + m[2]).slice(-2);
    var hora = ('0' + m[4]).slice(-2) + ':' + (m[5] || '00');
    // lo que va detrás del día (aunque el correo lo parta en varias líneas), hasta el siguiente día
    var resto = t.slice(m.index + m[0].length, m.index + m[0].length + 400);
    var sig = resto.search(/(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s+\d{1,2}\s+de\s/i); if (sig >= 0) resto = resto.slice(0, sig);
    resto = resto.replace(/\s+/g, ' ');
    var nped = (resto.match(/n[ºo°]\.?\s*(\d{5,})/i) || [])[1] || '';
    var carga = (resto.match(/carga el d[ií]a (\d{1,2}).*?terminal de ([^(.]+?)\s*(\(|\.|n[ºo°]|$)/i) || []);
    r.dias.push({ fecha: f, hora: hora, cisternas: Number(m[6] || 1), pedido: nped, carga: carga[1] ? 'carga el día ' + carga[1] + ' en la Terminal de ' + carga[2].trim() : '' });
  }
  var pe = t.match(/n[ºo°]\.?\s*(?:de\s+)?pedido\s*:?\s*(\d{5,})/i); if (pe) r.pedido = pe[1];
  if (!r.dias.length && /\banula(d[oa]s?|mos|r)\b|\bse anula\b|\bqueda anulad/i.test(t)) r.anula = true;
  return r;
}

/* Junta los correos de una descarga y da cómo queda al final */
function planDescarga_(correos) {
  var plan = null, pedido = '';
  correos.sort(function (a, b) { return a.fecha - b.fecha; }).forEach(function (c) {
    var r = leerCorreo_(c.texto, c.fecha);
    if (!r.dias.length && !r.anula && c.plano) { var rp = leerCorreo_(c.plano, c.fecha); if (rp.dias.length) r = rp; }   // a veces el HTML viene partido raro: el texto plano sí trae el día
    if (r.dias.length) {
      // «MODIFICACION», «retrasamos», «adelantamos», «anulando», «quedando»…: la lista nueva sustituye a la anterior.
      // Si no (p. ej. «Pedimos cisterna para este sábado» o «Adjuntamos nº de pedido»), se añade o se actualiza ese día.
      var cambia = /modific|anula|adelant|retras|cambi|quedando|sustitu|en lugar de|en vez de/i.test(c.asunto + '\n' + c.texto);
      var dias = r.dias;
      if (plan && !cambia && !plan.anulada) {
        dias = plan.dias.filter(function (d) { return !r.dias.some(function (x) { return x.fecha === d.fecha; }); }).concat(r.dias)
          .sort(function (x, y) { return x.fecha < y.fecha ? -1 : 1; });
      }
      plan = { plantas: r.plantas.length ? r.plantas : (plan ? plan.plantas : []), otras: r.plantas.length ? r.otras : (plan ? plan.otras : []), dias: dias, asunto: c.asunto };
    } else if (r.plantas.length && plan) { plan.plantas = r.plantas; plan.otras = r.otras; }
    else if (r.anula) plan = { plantas: [], otras: [], dias: [], asunto: c.asunto, anulada: true };
    else if (plan && /limit/i.test(c.asunto + ' ' + c.texto)) {
      // «Se ha limitado la carga … de hoy 30.12.26 a 16.000 kilos. El nº de pedido … es 26819628» → nota en esa descarga
      var tl = (c.plano || c.texto || '').replace(/\s+/g, ' ');
      var kg = (tl.match(/limit\w*.{0,100}?(\d{1,3}(?:[.\s]\d{3})+|\d{4,6})\s*(?:kg|kilos)/i) || [])[1];
      var pl = (tl.match(/pedido[^\d]{0,40}(\d{6,})/i) || [])[1];
      var fl = tl.match(/\b(\d{1,2})[.\/\-](\d{1,2})[.\/\-](\d{2,4})\b/);
      var fd = fl ? (fl[3].length === 2 ? '20' + fl[3] : fl[3]) + '-' + ('0' + fl[2]).slice(-2) + '-' + ('0' + fl[1]).slice(-2) : '*';
      if (kg) { plan.notasDia = plan.notasDia || {}; plan.notasDia[fd] = '⚖ Carga LIMITADA a ' + kg.replace(/\s/g, '.') + ' kg' + (pl ? ' (pedido ' + pl + ')' : ''); }
    }
    if (r.pedido) pedido = r.pedido;
  });
  // sin día en el texto: el del asunto, si trae una sola fecha («… Planta de Hellín 07-01-27»); la hora, la del texto si sale («10:00 horas»)
  if (!plan && correos.length) {
    var ult = correos[correos.length - 1], fa = String(ult.asunto).match(/(?:^|\s)(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})\s*$/);
    var txA = (ult.plano || '') + '\n' + (ult.texto || '');
    if (fa && !/\d{1,2}\s*(y|,)\s*\d{1,2}[-\/.]\d{1,2}/.test(ult.asunto) && /cisterna/i.test(txA)) {
      var an = fa[3].length === 2 ? '20' + fa[3] : fa[3], ha = txA.match(/\b(\d{1,2})[:.](\d{2})\s*h(?:oras?)?\b/i);
      var rA = leerCorreo_(txA, ult.fecha);
      plan = { plantas: rA.plantas, otras: rA.otras, asunto: ult.asunto, desdeAsunto: true,
        dias: [{ fecha: an + '-' + ('0' + fa[2]).slice(-2) + '-' + ('0' + fa[1]).slice(-2), hora: ha ? ('0' + ha[1]).slice(-2) + ':' + ha[2] : '', cisternas: 1, pedido: '', carga: '' }] };
    }
  }
  if (plan) {
    plan.pedido = pedido;
    // sin plantas en el texto: las del correo original citado debajo (el más reciente que las diga)
    if (!plan.plantas.length && !plan.anulada) {
      correos.slice().reverse().some(function (c) {
        var r2 = leerCorreo_(c.todo || '', c.fecha);
        if (r2.plantas.length && (r2.otras.length || r2.plantas.some(function (x) { return x.pct < 100; }) || true)) { plan.plantas = r2.plantas; plan.otras = r2.otras; return true; }
        return false;
      });
    }
    // y si no, las del asunto («Descargas de GNL para la Planta de Hellín …»)
    if (!plan.plantas.length && !plan.anulada) {
      var asu = correos.map(function (c) { return c.asunto; }).join(' ');
      PLANTAS.forEach(function (p) { if (p.re.test(asu)) plan.plantas.push({ nombre: p.nombre, pct: 100, orden: 0 }); });
    }
  }
  return plan;
}

/* Número de aviso: uno por descarga, planta y día. Si Redexis mueve una descarga de día, se queda con el mismo número. */
function ponerIds_(base, lista, antes) {
  var porPlanta = {};
  lista.forEach(function (a) { (porPlanta[a.planta] = porPlanta[a.planta] || []).push(a); });
  Object.keys(porPlanta).forEach(function (pl) {
    var viejos = Object.keys(antes).filter(function (id) { return antes[id].planta === pl; });
    var libres = viejos.slice(), sinId = [];
    porPlanta[pl].forEach(function (a) {
      var mismo = libres.filter(function (id) { return antes[id].fecha === a.fecha; })[0];
      if (mismo) { a.id = Number(mismo); libres.splice(libres.indexOf(mismo), 1); } else sinId.push(a);
    });
    // una descarga cambiada de día (o varias, en el mismo orden)
    var libresFut = libres.filter(function (id) { return antes[id].fecha >= hoy_(); }).sort(function (x, y) { return antes[x].fecha < antes[y].fecha ? -1 : 1; });
    sinId.sort(function (x, y) { return x.fecha < y.fecha ? -1 : 1; });
    if (libresFut.length && libresFut.length === sinId.length) sinId.forEach(function (a, i) { a.id = Number(libresFut[i]); });
    else sinId.forEach(function (a) { a.id = idAviso_(base, pl, a.fecha); });
  });
}
function hoy_() { return Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyy-MM-dd'); }

function idAviso_(base, planta, n) {
  var s = base + '|' + planta + '|' + n, h = 0;
  for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 2147483647;
  return 8000000000000 + h;      // número fijo para cada descarga y planta
}

/* Avisos que tienen que existir según los correos */
function avisosDe_(base, plan) {
  var out = [];
  if (!plan) return out;
  var orden = plan.plantas.concat(plan.otras).filter(function (p) { return p.orden; }).sort(function (a, b) { return a.orden - b.orden; });
  plan.dias.forEach(function (d, n) {
    plan.plantas.forEach(function (p) {
      var comp = plan.plantas.concat(plan.otras).filter(function (x) { return x.nombre !== p.nombre; });
      var lin = ['⛽ DESCARGA GNL · ' + p.nombre.toUpperCase() + (p.pct && p.pct < 100 ? ' (' + p.pct + ' %)' : ' (entera)')];
      if (comp.length) lin.push('Cisterna compartida con ' + comp.map(function (x) { return x.nombre + ' (' + x.pct + ' %)'; }).join(', '));
      if (orden.length > 1 && p.orden) {
        var antes = orden.filter(function (x) { return x.orden < p.orden; });
        lin.push(p.orden + 'º destino' + (antes.length ? ' · después de ' + antes.map(function (x) { return x.nombre; }).join(', ') + ' (la hora es la de llegada al 1º)' : ''));
      }
      if (d.cisternas > 1) lin.push(d.cisternas + ' cisternas');
      if (d.carga) lin.push('La cisterna ' + d.carga);
      var ped = d.pedido || plan.pedido;
      if (ped) lin.push('Nº de pedido: ' + ped);
      if (plan.desdeAsunto) lin.push('(el día sale del asunto del correo: compruébalo)');
      // nota de «limitada»: su día, o la primera descarga desde ese día (el correo suele hablar del día de la CARGA, el anterior)
      if (plan.notasDia) Object.keys(plan.notasDia).forEach(function (fn) {
        var dest = fn === '*' ? d.fecha : (plan.dias.filter(function (x) { return x.fecha >= fn; })[0] || {}).fecha;
        if (dest === d.fecha) lin.push(plan.notasDia[fn]);
      });
      lin.push('Correo de Redexis: ' + plan.asunto);
      out.push({ planta: p.nombre, fecha: d.fecha, hora: d.hora, emp: 'Redexis', tipo: 'Descarga GNL', texto: lin.join('\n') });
    });
  });
  return out;
}

function correosAgrupados_() {
  var hilos = GmailApp.search('(from:' + REMITENTE + ' OR "' + REMITENTE + '") newer_than:' + DIAS + 'd', 0, 100), grupos = {};
  hilos.forEach(function (h) {
    h.getMessages().forEach(function (m) {
      var asunto = m.getSubject(), plano = m.getPlainBody() || '';
      if (String(m.getFrom()).toLowerCase().indexOf(REMITENTE) < 0) {
        // reenviado por alguien de la empresa: el original de Redexis va dentro
        if (plano.toLowerCase().indexOf(REMITENTE) < 0) return;
        var ma = plano.match(/^\s*(?:asunto|subject)\s*:\s*(.+)$/im); if (ma) asunto = ma[1].trim();
      }
      asunto = asunto.replace(/^\s*((rv|fw|fwd|reenviado)\s*:\s*)+/i, '');
      if (!/gnl|descarga|cisterna/i.test(asunto)) return;
      var b = asuntoBase_(asunto);
      if (/\bglp\b/i.test(asunto) && !/\bgnl\b/i.test(asunto)) return;      // descargas de GLP: no son de esto
      (grupos[b] = grupos[b] || []).push({ fecha: m.getDate(), asunto: asunto, texto: textoCorreo_(m.getBody(), plano), plano: textoCorreo_('', plano), todo: textoCompleto_(m.getBody(), plano) });
    });
  });
  return grupos;
}

function api_(cuerpo) {
  var r = UrlFetchApp.fetch(URL_AVISOS, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify(cuerpo), muteHttpExceptions: true });
  var j = JSON.parse(r.getContentText()); if (!j.ok) throw new Error('Avisos: ' + (j.error || 'error'));
  return j;
}
function avisosActuales_() {
  var r = UrlFetchApp.fetch(URL_AVISOS + '?clave=' + encodeURIComponent(CLAVE), { muteHttpExceptions: true });
  var j = JSON.parse(r.getContentText()); if (!j.ok) throw new Error('Avisos: ' + (j.error || 'error') + ' (¿clave bien puesta?)');
  return j.avisos || [];
}

/* Ver qué entiende de los correos, sin apuntar nada */
function probar() {
  var g = correosAgrupados_();
  Object.keys(g).forEach(function (b) {
    var plan = planDescarga_(g[b]);
    Logger.log('━━ ' + b + '  (' + g[b].length + ' correos)');
    if (!plan) {
      Logger.log('   no he encontrado día ni hora');
      var c0 = g[b][g[b].length - 1], tx = String(c0.plano || c0.texto || '');
      var i0 = tx.search(/(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s+\d/i);
      Logger.log('   (texto' + (i0 >= 0 ? ' cerca del día' : '') + ': ' + JSON.stringify(tx.slice(Math.max(0, i0 - 40), Math.max(0, i0 - 40) + 300)) + ')');
      return;
    }
    if (plan.anulada) Logger.log('   ANULADA');
    avisosDe_(b, plan).forEach(function (a) { if (a.fecha < hoy_()) return; Logger.log('   ' + a.fecha + ' ' + a.hora + '\n' + a.texto.replace(/^/gm, '      ')); });
    if (!plan.plantas.length && !plan.anulada) Logger.log('   no es de nuestras plantas');
  });
  avisosGlp_().forEach(function (a) { if (a.fecha < hoy_()) return; Logger.log('━━ GLP ' + a.fecha + '\n' + a.texto.replace(/^/gm, '      ')); });
  anulacionesGlp_().forEach(function (an) { Logger.log('━━ GLP ANULADA · correo del ' + an.fecha + ' · pedido ' + (an.pedido || '¿?') + ' · depósito ' + an.deps.join(' - ')); });
  avisosGlpUrgencia_().forEach(function (a) { Logger.log('━━ GLP URGENCIA (sin día) · correo del ' + a.recibido + '\n' + a.texto.replace(/^/gm, '      ')); });
}

// ---------- Descargas de GLP: vienen en un archivo .csv adjunto, una fila por depósito ----------
// Columnas: Código de instalación; Nivel del depósito %; Fecha Descarga; Observaciones; Pedido Redexis GAS; Aclaraciones; Municipio; Nombre Instalación
function municipio_(m) {
  var t = String(m || '').trim().replace(/^(LAS|LOS)(?=[A-ZÁÉÍÓÚÑ]{4})/i, '$1 ');       // «LASPEDROÑERAS» → «LAS PEDROÑERAS»
  return t;
}
function filasGlp_(csv) {
  var lin = String(csv || '').split(/\r?\n/).filter(function (l) { return l.trim(); });
  if (lin.length < 2) return [];
  var cab = lin[0].split(';').map(function (c) { return sinTilde_(c).replace(/[^a-z%]/g, ''); });
  function col(re) { for (var i = 0; i < cab.length; i++) if (re.test(cab[i])) return i; return -1; }
  var iCod = col(/^codigo/), iNiv = col(/^nivel/), iFec = col(/^fecha/), iObs = col(/^observ/), iPed = col(/^pedido/), iAcl = col(/^aclarac/), iMun = col(/^municip/), iNom = col(/^nombre/);
  return lin.slice(1).map(function (l) {
    var c = l.split(';').map(function (x) { return x.trim(); });
    var f = String(c[iFec] || '').match(/(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})/);
    // columnas que no conocemos (dirección, nº de depósito…): se apuntan tal cual con su título
    var cabOrig = lin[0].split(';'), extra = [], conocidas = [iCod, iNiv, iFec, iObs, iPed, iAcl, iMun, iNom];
    c.forEach(function (v, i) { if (v && conocidas.indexOf(i) < 0) extra.push((cabOrig[i] || '').trim() + ': ' + v); });
    var iDir = col(/direcc|domicilio|calle|ubicac|emplaz|lugardeentrega|lugar/), iDep = col(/^(?!nivel).*deposito|^ndep|^dep/), iLim = col(/^fechalimite/), iKg = col(/^kilos/), iAyu = col(/^necesitaayuda/);
    conocidas = conocidas.concat([iDir, iDep, iLim, iKg, iAyu]);
    extra = []; c.forEach(function (v, i) { if (v && conocidas.indexOf(i) < 0) extra.push((cabOrig[i] || '').trim() + ': ' + v); });
    // «CL PRINCIPE DE ASTURIAS 45/02500/TOBARRA/Albacete» → calle, código postal, pueblo
    var dirTxt = String((iDir >= 0 && c[iDir]) || ''), mun = municipio_(iMun >= 0 ? c[iMun] : ''), cp = '';
    // «C/» (calle) también lleva barra: «C/ MIGUEL HERNANDEZ -CONSTITUCIONC/PABLO PICASSO/02320/BALAZOTE/Albacete»;
    // se protege antes de partir por «/» para no romper la calle
    dirTxt = dirTxt.replace(/([A-ZÑ])C\/(?=[A-ZÑ])/g, '$1 · C§ ').replace(/(^|[\s,·-])C\/\s*/g, '$1C§ ');
    dirTxt = dirTxt.replace(/(^|[\s\/])S\s*\/\s*N(?=$|[\s\/,])/gi, '$1S§N');   // «S/N» (sin número) tampoco se parte
    var trozos = dirTxt.split('/').map(function (x) { return x.replace(/C§/g, 'C/').replace(/S§N/g, 'S/N').replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    trozos = trozos.reduce(function (r, x) { if (/^S\/N$/i.test(x) && r.length) r[r.length - 1] += ' S/N'; else r.push(x); return r; }, []);
    if (trozos.length && /^RD(?=[A-ZÑ]{3})/.test(trozos[0])) trozos[0] = trozos[0].replace(/^RD/, 'RONDA ');   // «RDSUR» = Ronda Sur
    // también «COMUNID PROP YESAR/DR FLEMING/02200/CASAS-IBAÑEZ/Albacete»: el pueblo va DESPUÉS del código postal,
    // y todo lo de antes es la dirección (antes se cogía «DR FLEMING» como pueblo)
    if (trozos.length >= 3) {
      var iCp = -1; trozos.forEach(function (x, i) { if (iCp < 0 && /^\d{5}$/.test(x)) iCp = i; });
      var iPue = iCp >= 0 ? iCp + 1 : (/^(albacete|cuenca|valencia|murcia|toledo|ciudad real)$/i.test(trozos[trozos.length - 1]) ? trozos.length - 2 : trozos.length - 1);
      cp = iCp >= 0 ? trozos[iCp] : '';
      dirTxt = trozos.slice(0, iCp >= 0 ? iCp : iPue).join(', ');
      if (!mun && trozos[iPue]) mun = municipio_(trozos[iPue]);
    }
    // «COMUNID PROP YESAR/DR FLEMING/…»: eso es el NOMBRE de la comunidad (Yesar / Dr Fleming), no la calle;
    // la dirección son esas calles (la comunidad hace esquina): «YESAR esquina DR FLEMING»
    var comunidad = '';
    // «C.P. TURBULA-PIZARRO»: C.P. es comunidad de propietarios
    if (/^C\.\s*P\.?\s+/i.test(dirTxt)) { dirTxt = dirTxt.replace(/^C\.\s*P\.?\s+/i, ''); comunidad = 'Comunidad de propietarios ' + dirTxt; }
    var pre = dirTxt.split(/\s*,\s*/);
    if (/^(comunid(ad)?|com\.?)\s*(de\s*)?prop(ietarios)?\.?\s+/i.test(pre[0] || '')) {
      pre[0] = pre[0].replace(/^(comunid(ad)?|com\.?)\s*(de\s*)?prop(ietarios)?\.?\s+/i, '');
      pre = pre.filter(Boolean);
      comunidad = 'Comunidad de propietarios ' + pre.join(' / ');
      dirTxt = (/^(cl|c\/|calle|av|avda|avenida|pz|plaza|pza|camino|cm|ctra|carretera|ps|paseo|tr|travesia)\b/i.test(pre[0] || '') ? '' : 'CALLE ') + pre.join(' esquina ');
    }
    var lim = String((iLim >= 0 && c[iLim]) || '').match(/(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})/);
    var dep = String((iDep >= 0 && c[iDep]) || '') || ((l.match(/\bG[A-Z0-9]{5,8}\b/) || [])[0] || '');
    var nomCsv = (c[iNom] || '').replace(/^dep\.?\s+/i, '');
    return { codigo: c[iCod] || '', nivel: c[iNiv] || '', fecha: f ? f[3] + '-' + ('0' + f[2]).slice(-2) + '-' + ('0' + f[1]).slice(-2) : '', obs: c[iObs] || '', pedido: c[iPed] || '', acl: c[iAcl] || '', municipio: mun,
      nombre: comunidad && (!nomCsv || /^redexis\b/i.test(nomCsv)) ? comunidad.toUpperCase() : nomCsv,   // «Redexis GLP S.L.» no dice nada: mejor el nombre de la comunidad
      direccion: dirTxt, cp: cp, deposito: dep, limite: lim ? lim[1] + '/' + lim[2] : '', kilos: iKg >= 0 ? String(c[iKg] || '').replace(/,0+$/, '').trim() : '', ayuda: iAyu >= 0 ? String(c[iAyu] || '') : '',
      extra: extra.filter(function (x) { return x.indexOf(dep) < 0 || !dep; }) };
  }).filter(function (r) { return r.codigo && r.fecha; });
}
function avisosGlp_() {
  var hilos = GmailApp.search('(from:' + REMITENTE + ' OR "' + REMITENTE + '") has:attachment newer_than:' + DIAS + 'd', 0, 100), out = [];
  hilos.forEach(function (h) {
    h.getMessages().forEach(function (m) {
      m.getAttachments().forEach(function (at) {
        if (!/\.csv$/i.test(at.getName()) || !/glp/i.test(at.getName() + ' ' + m.getSubject())) return;
        if (URG_RE.test(m.getSubject())) return;                    // las de urgencia/emergencia van aparte (avisosGlpUrgencia_)
        var txt; try { txt = at.getDataAsString('windows-1252'); } catch (e) { txt = at.getDataAsString(); }
        filasGlp_(txt).forEach(function (r) {
          // mismo formato que escribe la oficina, así la app lo lee igual («50164366 RDX DEP NOMBRE - PUEBLO»)
          var lin = [r.codigo + ' RDX DEP ' + r.nombre + (r.municipio ? ' - ' + r.municipio : '')];
          lin.push('⛽ DESCARGA GLP · ' + (/^5/.test(r.codigo) ? 'Instalación y depósito nº ' : 'Código de instalación: ') + r.codigo + ' · Nivel del depósito: ' + r.nivel + ' %');   // los que empiezan por 5: mismo número de instalación y de depósito
          if (r.deposito && r.deposito !== r.codigo) lin.push('Depósito nº ' + r.deposito);
          if (r.direccion) lin.push('Dirección: ' + r.direccion + (r.municipio ? ', ' + r.municipio : ''));
          if (r.limite) lin.push('Plazo para descargar: hasta el ' + r.limite);
          if (r.kilos) lin.push('Kilos solicitados: ' + r.kilos);
          if (/^s/i.test(r.ayuda)) lin.push('Necesita ayuda: SÍ');
          r.extra.forEach(function (x) { if (!r.direccion || x.indexOf(r.direccion) < 0) lin.push(x); });
          if (r.obs) lin.push(r.obs);
          if (r.acl) lin.push(r.acl);
          if (r.pedido) lin.push('Pedido Redexis: ' + r.pedido);
          lin.push('Antes de empezar y al acabar, llamar al Centro de Control de Redexis: 637441983');
          var s = 'GLP|' + r.codigo + '|' + r.pedido, hh = 0;
          for (var i = 0; i < s.length; i++) hh = (hh * 31 + s.charCodeAt(i)) % 2147483647;
          out.push({ id: 8100000000000 + hh, fecha: r.fecha, hora: '', emp: 'Redexis', tipo: 'Descarga GLP', texto: lin.join('\n') });
        });
      });
    });
  });
  var vistos = {};
  return out.filter(function (a) { if (vistos[a.id]) return false; vistos[a.id] = 1; return true; });
}

// ---------- Descargas de GLP de URGENCIA / EMERGENCIA ----------
// Asunto «Descarga GLP de urgencia(6500417118/50009762)» = (nº de pedido / nº de instalación).
// A veces traen un .csv (en UTF-16, separado por comas) con una fila por depósito:
//   MUNICIPIO, CODIGO DE DEPOSITO (70205401-A1), DESCRIPCION, DIRECCION, NUMERO DE PEDIDO, FECHA ULTIMA LECTURA, NIVEL ACTUAL, NIVEL DESEADO, TIPO, TELEFONO, ACLARACIONES
// No traen día: se llama al contacto para concretarlo. Por eso entran SIN DÍA en «GNL - GLP» y la oficina les pone el día.
// Un solo aviso por pedido, con todos sus depósitos (aunque lleguen dos correos, «urgencia» y «emergencia», del mismo pedido).
var URG_RE = /descarga\s+glp\s+de\s+(urgencia|emergencia)/i;
function textoCsv_(at) {
  var b = at.getBytes(), nul = 0;
  for (var i = 0; i < Math.min(b.length, 400); i++) if (b[i] === 0) nul++;
  // UTF-16 «mal hecho» de Redexis: saltos de línea de 1 byte, filas vacías en ASCII y la Ñ en UTF-8 (C3 91).
  // Quitando los bytes 0 queda UTF-8 normal.
  if (nul > 20) {
    var sin = []; for (var j = 0; j < b.length; j++) if (b[j] !== 0 && !(j < 2 && (b[j] === -1 || b[j] === -2))) sin.push(b[j]);
    try { var u = Utilities.newBlob(sin).getDataAsString('UTF-8'); if (u.indexOf('\uFFFD') < 0) return u; return Utilities.newBlob(sin).getDataAsString('windows-1252'); } catch (e) {}
  }
  try { return at.getDataAsString('windows-1252'); } catch (e) { return at.getDataAsString(); }
}
function filasUrgencia_(csv) {
  var lin = String(csv || '').split(/\r?\n/).map(function (l) { return l.replace(/\u0000/g, ''); }).filter(function (l) { return l.replace(/[\s,;]/g, ''); });
  if (lin.length < 2) return [];
  var sep = (lin[0].match(/;/g) || []).length > (lin[0].match(/,/g) || []).length ? ';' : ',';
  var cab = lin[0].split(sep).map(function (c) { return sinTilde_(c).replace(/[^a-z]/g, ''); });
  function col(re) { for (var i = 0; i < cab.length; i++) if (re.test(cab[i])) return i; return -1; }
  var iMun = col(/^municip/), iDep = col(/^codigodedeposito|^codigo/), iDes = col(/^descripc/), iDir = col(/^direcc/), iPed = col(/pedido/),
      iNiv = col(/^nivelactual/), iDes2 = col(/^niveldeseado/), iTip = col(/^tipo/), iTel = col(/telefono/), iAcl = col(/^aclarac/);
  return lin.slice(1).map(function (l) {
    var c = l.split(sep).map(function (x) { return x.trim(); });
    var n = function (i) { return i >= 0 ? String(c[i] || '').replace(/\.0+$/, '').trim() : ''; };
    return { municipio: municipio_(n(iMun)), deposito: n(iDep), desc: n(iDes).replace(/^dep\.?\s+/i, ''), direccion: n(iDir), pedido: n(iPed),
      nivel: n(iNiv), deseado: n(iDes2), tipo: n(iTip), tel: n(iTel), acl: n(iAcl) };
  }).filter(function (r) { return r.deposito; });
}
function tituloPal_(t) { return String(t || '').toLowerCase().replace(/(^|[\s\/(-])\S/g, function (x) { return x.toUpperCase(); }); }
function avisosGlpUrgencia_() {
  var q = '(from:' + REMITENTE + ' OR "' + REMITENTE + '" OR subject:"descarga glp") newer_than:' + DIAS + 'd';
  var porPedido = {};
  GmailApp.search(q, 0, 100).forEach(function (h) {
    h.getMessages().forEach(function (m) {
      var asunto = m.getSubject(); if (!URG_RE.test(asunto)) return;
      var mm = asunto.match(/\(\s*(\d{6,})\s*\/\s*([A-Z0-9-]+)\s*\)/i);
      var pedido = mm ? mm[1] : '', inst = mm ? mm[2] : '';
      var filas = [];
      m.getAttachments().forEach(function (at) { if (/\.csv$/i.test(at.getName())) filas = filas.concat(filasUrgencia_(textoCsv_(at))); });
      if (!pedido && filas.length) pedido = filas[0].pedido;
      if (!pedido) return;
      var p = porPedido[pedido] || (porPedido[pedido] = { pedido: pedido, inst: inst, filas: [], fecha: m.getDate() });
      if (!p.inst) p.inst = inst;
      filas.forEach(function (f) { if (!p.filas.some(function (x) { return x.deposito === f.deposito; })) p.filas.push(f); });
    });
  });
  return Object.keys(porPedido).map(function (k) {
    var p = porPedido[k], f0 = p.filas[0] || {}, mun = tituloPal_(f0.municipio || '');
    var lin = ['⛽ DESCARGA GLP DE URGENCIA' + (mun ? ' · ' + mun : '') + (p.inst ? ' · Instalación ' + p.inst : '')];
    if (f0.desc) lin.push(tituloPal_(f0.desc));
    // una fila por depósito, con tabuladores (la app las lee como lista de depósitos y las cuenta una a una)
    p.filas.forEach(function (f) {
      lin.push([f.municipio || '', tituloPal_(f.direccion || f.desc) + (f.tipo ? ' (' + f.tipo.toLowerCase() + ')' : '') + (f.nivel ? ' · nivel ' + f.nivel + ' %' + (f.deseado ? ' → ' + f.deseado + ' %' : '') : ''), f.deposito].join('\t'));
    });
    if (!p.filas.length) lin.push('Los depósitos vienen en el correo de Redexis (sin archivo adjunto).');
    lin.push('Pedido Redexis: ' + p.pedido);
    if (f0.tel) lin.push('Teléfono de contacto: ' + f0.tel.replace(/-/g, ' / '));
    if (f0.acl) lin.push(f0.acl);
    lin.push('Llamar lo antes posible (mejor el día anterior) al contacto para concretar la hora de descarga.');
    lin.push('Antes de empezar y al acabar, llamar al Centro de Control de Redexis: 637441983');
    var s = 'GLPU|' + p.pedido, hh = 0;
    for (var i = 0; i < s.length; i++) hh = (hh * 31 + s.charCodeAt(i)) % 2147483647;
    return { id: 8200000000000 + hh, recibido: Utilities.formatDate(p.fecha, 'Europe/Madrid', 'yyyy-MM-dd'), emp: 'Redexis', tipo: 'Descarga GLP', texto: lin.join('\n') };
  });
}

/* Lo que hace cada 10 minutos */
// ---------- Anulaciones de GLP ----------
// «Mediante el presente correo ANULAMOS la solicitud de descarga de GLP realizada el día 20261224
//  con el nº de pedido 6500418563 para el depósito 50095308 - 70208601»
function anulacionesGlp_() {
  var q = '(from:' + REMITENTE + ' OR "' + REMITENTE + '") newer_than:' + DIAS + 'd GLP (anulamos OR anulada OR anulado OR anulación OR anulacion OR anula OR anular OR anulando)', out = [], vistos = {};
  GmailApp.search(q, 0, 100).forEach(function (h) {
    h.getMessages().forEach(function (m) {
      var t = (m.getPlainBody() || '').replace(/\s+/g, ' ');
      if (!/anula/i.test(t) || !/descarga\s+(de\s+)?glp/i.test(t + ' ' + m.getSubject())) return;
      var mp = t.match(/pedido\s*:?\s*(\d{8,12})/i);
      var deps = (t.match(/\b(?:5\d{7}|7\d{7}|[A-Z]{1,4}\d{5,})\b/g) || []).filter(function (x) { return !mp || x !== mp[1]; });
      if (!mp && !deps.length) return;
      var k = (mp ? mp[1] : '') + '|' + deps.join(',');
      if (vistos[k]) return; vistos[k] = 1;
      out.push({ msg: m.getId(), pedido: mp ? mp[1] : '', deps: deps, fecha: Utilities.formatDate(m.getDate(), 'Europe/Madrid', 'yyyy-MM-dd') });
    });
  });
  return out;
}
/* El aviso de GLP al que se refiere una anulación: por el nº de pedido; si el correo no lo trae, por el nº de depósito (solo si está pendiente) */
function avisoAnulado_(an, actuales) {
  return actuales.filter(function (x) {
    if (!/descarga glp/i.test((x.tipo || '') + ' ' + (x.texto || ''))) return false;
    if (an.pedido) return String(x.texto || '').indexOf(an.pedido) >= 0;
    return x.estado === 'pend' && an.deps.some(function (d) { return new RegExp('\\b' + d + '\\b').test(x.texto || ''); });
  });
}
function revisarDescargas() {
  var props = PropertiesService.getScriptProperties();
  // una sola vez: lo que estaba sin asignar en las columnas antiguas «GNL» o «GLP» pasa a «GNL - GLP»
  if (!props.getProperty('columnaUnica')) {
    var mover = avisosActuales_().filter(function (x) { return VIEJAS.indexOf(x.tec) >= 0; }).map(function (x) { return { id: Number(x.id), tec: COLUMNA }; });
    if (mover.length) api_({ clave: CLAVE, quien: 'Correo Redexis', guardar: mover });
    props.setProperty('columnaUnica', '1');
  }
  var g = correosAgrupados_(), actuales = null, guardar = [], borrar = [], comentarios = [];
  Object.keys(g).forEach(function (b) {
    var plan = planDescarga_(g[b]);
    var clave = 'g:' + idAviso_(b, '', 0);
    var antes = JSON.parse(props.getProperty(clave) || '{}');     // id → { planta, fecha, firma } ya apuntado
    var quiero = avisosDe_(b, plan);
    ponerIds_(b, quiero, antes);
    // las descargas ya pasadas no se crean (al ponerlo en marcha no se llena de avisos viejos)
    quiero = quiero.filter(function (a) { return a.fecha >= hoy_() || antes[a.id]; });
    var ahora = {};
    quiero.forEach(function (a) { ahora[a.id] = { planta: a.planta, fecha: a.fecha, firma: a.fecha + ' ' + a.hora + '\n' + a.texto }; });
    if (JSON.stringify(antes) === JSON.stringify(ahora)) return;   // nada nuevo
    if (!actuales) actuales = avisosActuales_();
    quiero.forEach(function (a) {
      if (antes[a.id] && antes[a.id].firma === ahora[a.id].firma) return;
      var ya = actuales.filter(function (x) { return Number(x.id) === a.id; })[0];
      if (!ya) guardar.push({ id: a.id, fecha: a.fecha, hora: a.hora, tec: COLUMNA, emp: a.emp, tipo: a.tipo, texto: a.texto, estado: 'pend', motivo: '', por: 'Redexis' });
      else {
        guardar.push({ id: a.id, fecha: a.fecha, hora: a.hora, texto: a.texto });   // el técnico asignado y el estado no se tocan
        if (ya.fecha !== a.fecha || ya.hora !== a.hora) comentarios.push({ id: a.id, texto: 'Redexis la ha cambiado: ahora ' + a.fecha.split('-').reverse().join('/') + ' a las ' + a.hora + ' (antes ' + String(ya.fecha).split('-').reverse().join('/') + ' ' + ya.hora + ').' });
      }
    });
    Object.keys(antes).forEach(function (id) {
      if (ahora[id]) return;
      if (antes[id].fecha < hoy_()) return;                        // ya pasó: no se toca
      var ya = actuales.filter(function (x) { return String(x.id) === String(id); })[0];
      if (!ya) return;
      if (!ya.tec || ya.tec === COLUMNA || VIEJAS.indexOf(ya.tec) >= 0) borrar.push(Number(id));
      else {
        if (!/^❌ ANULADA/.test(ya.texto)) guardar.push({ id: Number(id), texto: '❌ ANULADA POR REDEXIS\n' + ya.texto });
        comentarios.push({ id: Number(id), texto: 'Redexis ha anulado esta descarga (o la ha quitado de esta planta).' });
      }
    });
    props.setProperty(clave, JSON.stringify(ahora));
  });
  // avisos repetidos de antes: un «MODIFICACION …»/«ANULADA …» sin dos puntos se apuntaba como descarga aparte.
  // Ahora va junto a su descarga; los que salieron de aquel grupo suelto se quitan (sin asignar) o se avisa (asignados).
  Object.keys(g).forEach(function (b) {
    var bien = JSON.parse(props.getProperty('g:' + idAviso_(b, '', 0)) || '{}');
    g[b].map(function (c) { return asuntoBaseViejo_(c.asunto); }).filter(function (v, i, arr) { return v !== b && arr.indexOf(v) === i; }).forEach(function (vieja) {
      var k2 = 'g:' + idAviso_(vieja, '', 0), suelto = JSON.parse(props.getProperty(k2) || 'null');
      if (!suelto) return;
      if (!actuales) actuales = avisosActuales_();
      Object.keys(suelto).forEach(function (id) {
        if (bien[id] || suelto[id].fecha < hoy_()) return;
        var ya = actuales.filter(function (x) { return String(x.id) === String(id); })[0];
        if (!ya) return;
        if (!ya.tec || ya.tec === COLUMNA || VIEJAS.indexOf(ya.tec) >= 0) borrar.push(Number(id));
        else comentarios.push({ id: Number(id), texto: 'Esta descarga salió repetida por un correo de Redexis de modificación/anulación. Mira la otra del mismo día.' });
      });
      props.deleteProperty(k2);
    });
  });
  // GLP: se crean y, si Redexis cambia la fecha del mismo pedido, se actualizan (no se borran)
  var anuladas = anulacionesGlp_();
  avisosGlp_().forEach(function (a) {
    var k = 'glp2:' + a.id, firma = a.fecha + '\n' + a.texto, antes = props.getProperty(k);
    if (antes === firma || (!antes && a.fecha < hoy_())) return;
    if (!antes && anuladas.some(function (an) { return an.pedido && a.texto.indexOf(an.pedido) >= 0; })) { props.setProperty(k, firma); return; }   // llegó ya anulada: no se apunta
    if (!actuales) actuales = avisosActuales_();
    var ya = actuales.filter(function (x) { return Number(x.id) === a.id; })[0];
    if (!ya) guardar.push({ id: a.id, fecha: a.fecha, hora: '', tec: COLUMNA_GLP, emp: a.emp, tipo: a.tipo, texto: a.texto, estado: 'pend', motivo: '', por: 'Redexis' });
    else {
      guardar.push(VIEJAS.indexOf(ya.tec) >= 0 ? { id: a.id, fecha: a.fecha, texto: a.texto, tec: COLUMNA_GLP } : { id: a.id, fecha: a.fecha, texto: a.texto });
      if (ya.fecha !== a.fecha) comentarios.push({ id: a.id, texto: 'Redexis ha cambiado el día: ahora ' + a.fecha.split('-').reverse().join('/') + '.' });
    }
    props.setProperty(k, firma);
  });
  // GLP de urgencia: entran sin día (la oficina se lo pone tras llamar); si llega el archivo después, se completa el texto
  avisosGlpUrgencia_().forEach(function (a) {
    var k = 'glpu:' + a.id, antes = props.getProperty(k);
    if (antes === a.texto) return;
    if (!antes) { var d = new Date(); d.setDate(d.getDate() - 7); if (a.recibido < Utilities.formatDate(d, 'Europe/Madrid', 'yyyy-MM-dd')) { props.setProperty(k, a.texto); return; } }
    if (!actuales) actuales = avisosActuales_();
    var ya = actuales.filter(function (x) { return Number(x.id) === a.id; })[0];
    if (!ya) guardar.push({ id: a.id, fecha: '', hora: '', tec: COLUMNA_GLP, emp: a.emp, tipo: a.tipo, texto: a.texto, estado: 'pend', motivo: '', por: 'Redexis' });
    else guardar.push({ id: a.id, texto: a.texto });   // día, técnico y estado los pone la oficina: no se tocan
    props.setProperty(k, a.texto);
  });
  // GLP anuladas por Redexis: igual que las de GNL. Sin asignar → se borra; asignada a un técnico → «❌ ANULADA» y un comentario.
  // Las ya realizadas no se tocan. Cada correo de anulación se mira una sola vez.
  anuladas.forEach(function (an) {
    var k = 'glpa:' + an.msg;
    if (props.getProperty(k)) return;
    if (!actuales) actuales = avisosActuales_();
    avisoAnulado_(an, actuales).forEach(function (ya) {
      if (ya.estado === 'ok' || ya.estado === 'cerrado') return;
      if (guardar.some(function (g) { return Number(g.id) === Number(ya.id); })) guardar = guardar.filter(function (g) { return Number(g.id) !== Number(ya.id); });
      if (!ya.tec || ya.tec === COLUMNA || ya.tec === COLUMNA_GLP || VIEJAS.indexOf(ya.tec) >= 0) borrar.push(Number(ya.id));
      else {
        if (!/^❌ ANULADA/.test(ya.texto)) guardar.push({ id: Number(ya.id), texto: '❌ ANULADA POR REDEXIS\n' + ya.texto });
        comentarios.push({ id: Number(ya.id), texto: 'Redexis ha anulado esta descarga de GLP' + (an.pedido ? ' (pedido ' + an.pedido + ')' : '') + '.' });
      }
    });
    props.setProperty(k, '1');
  });
  if (guardar.length || borrar.length) api_({ clave: CLAVE, quien: 'Correo Redexis', guardar: guardar, borrar: borrar });
  comentarios.forEach(function (c) { api_({ clave: CLAVE, quien: 'Correo Redexis', comentar: c }); });
  if (guardar.length || borrar.length) Logger.log('Apuntadas/cambiadas: ' + guardar.length + ' · borradas: ' + borrar.length);
}

/* Pone en marcha la revisión cada 10 minutos (ejecutar una sola vez) */
function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'revisarDescargas') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('revisarDescargas').timeBased().everyMinutes(10).create();
  revisarDescargas();
  Logger.log('Listo: revisa los correos de Redexis cada 10 minutos.');
}
