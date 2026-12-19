/**
 * Avisos Butanhogar — script de la hoja de avisos de la oficina.
 *
 * Cómo ponerlo en marcha:
 *  1. Crea una hoja de Google nueva (por ejemplo «Avisos oficina»).
 *  2. Menú Extensiones → Apps Script. Borra lo que haya y pega este archivo entero.
 *  3. Cambia la CLAVE de abajo por la que vayas a dar a la oficina.
 *  4. Guarda (icono del disquete).
 *  5. Implementar → Nueva implementación → tipo «Aplicación web».
 *       Ejecutar como: Yo
 *       Quién tiene acceso: Cualquier usuario
 *     Pulsa Implementar, autoriza los permisos y copia la URL que acaba en /exec.
 *
 * Si más adelante cambias este código: Implementar → Gestionar implementaciones →
 * lápiz → Versión: «Nueva versión» → Implementar. Así la URL no cambia.
 */

// Clave que tendrán que escribir Ángel, Carlos y Mónica la primera vez.
var CLAVE = 'cambia-esta-clave';

var HOJA = 'Avisos';
var COLUMNAS = ['id', 'fecha', 'hora', 'tec', 'emp', 'tipo', 'texto', 'estado', 'motivo', 'por', 'creado', 'cambiado', 'cambiadoPor', 'coment', 'antes'];   // antes: cómo quedó el aviso antes de cerrarlo (para el resumen)

function hoja_() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  var h = libro.getSheetByName(HOJA);
  if (!h) {
    h = libro.insertSheet(HOJA);
    h.appendRow(COLUMNAS);
    h.setFrozenRows(1);
    h.getRange(1, 1, 1, COLUMNAS.length).setFontWeight('bold');
    // Todo como texto, para que la hoja no convierta fechas, horas ni números.
    h.getRange(1, 1, h.getMaxRows(), COLUMNAS.length).setNumberFormat('@');
  }
  // Hojas antiguas: añade el título de la columna nueva de comentarios
  if (h.getLastColumn() < COLUMNAS.length) {
    var ini = h.getLastColumn() + 1, nuevas = COLUMNAS.slice(ini - 1);
    if (h.getMaxColumns() < COLUMNAS.length) h.insertColumnsAfter(h.getMaxColumns(), COLUMNAS.length - h.getMaxColumns());
    h.getRange(1, ini, 1, nuevas.length).setValues([nuevas]).setFontWeight('bold');
    h.getRange(1, ini, h.getMaxRows(), nuevas.length).setNumberFormat('@');
  }
  return h;
}

function leer_() {
  var h = hoja_();
  var n = h.getLastRow();
  if (n < 2) return [];
  var filas = h.getRange(2, 1, n - 1, COLUMNAS.length).getDisplayValues();
  return filas.filter(function (f) { return f[0] !== ''; }).map(function (f) {
    var o = {};
    COLUMNAS.forEach(function (c, i) { o[c] = f[i]; });
    o.id = Number(o.id);
    return o;
  });
}

// ---------- Historial de visitas a cada caldera (pestaña «Visitas») ----------
// Una fila por técnico, dirección y día. Solo el día, sin hora.
var HOJA_VIS = 'Visitas';
var COL_VIS = ['clave', 'piso', 'fecha', 'tec', 'dir', 'caldera', 'tipo', 'hecho', 'estado', 'motivo'];

function hojaVis_() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  var h = libro.getSheetByName(HOJA_VIS);
  if (!h) {
    h = libro.insertSheet(HOJA_VIS);
    h.appendRow(COL_VIS);
    h.setFrozenRows(1);
    h.getRange(1, 1, 1, COL_VIS.length).setFontWeight('bold');
    h.getRange(1, 1, h.getMaxRows(), COL_VIS.length).setNumberFormat('@');
  }
  return h;
}

function guardarVisita_(v) {
  var clave = String(v.clave || '').slice(0, 200);
  if (!clave || !v.tec) return;
  var h = hojaVis_();
  var piso = String(v.piso || ''), fecha = String(v.fecha || '').slice(0, 10), tec = String(v.tec);
  var n = h.getLastRow();
  var filas = n > 1 ? h.getRange(2, 1, n - 1, COL_VIS.length).getDisplayValues() : [];
  var i = -1;
  for (var k = filas.length - 1; k >= 0; k--) {
    if (filas[k][0] === clave && filas[k][1] === piso && filas[k][2] === fecha && filas[k][3] === tec) { i = k; break; }
  }
  var previo = i >= 0 ? filas[i] : null;
  var fila = COL_VIS.map(function (c, k) {
    var x = v[c] === undefined || v[c] === null ? '' : String(v[c]).slice(0, 500);
    if (c === 'fecha') x = fecha;
    // Lo que no se manda se queda como estaba; «hecho» se va juntando (revisión + avería el mismo día)
    if (previo && x === '') return previo[k];
    if (previo && c === 'hecho' && previo[k] && previo[k].indexOf(x) < 0 && x.indexOf(previo[k]) < 0) return previo[k] + ' · ' + x;
    if (previo && c === 'tipo' && previo[k] && previo[k] !== x && previo[k].indexOf(x) < 0) return previo[k] + ' + ' + x;
    return x;
  });
  var r = i >= 0 ? i + 2 : n + 1;
  if (r > h.getMaxRows()) h.insertRowsAfter(h.getMaxRows(), 200);
  var rango = h.getRange(r, 1, 1, COL_VIS.length);
  rango.setNumberFormat('@');
  rango.setValues([fila]);
}

function historial_(clave) {
  var h = hojaVis_(), n = h.getLastRow();
  if (n < 2) return [];
  return h.getRange(2, 1, n - 1, COL_VIS.length).getDisplayValues()
    .filter(function (f) { return f[0] === clave; })
    .map(function (f) { var o = {}; COL_VIS.forEach(function (c, i) { o[c] = f[i]; }); return o; });
}

// ---------- Depósitos de Redexis (pestaña «Depositos», importada del Excel) ----------
// Columnas: claves (códigos de instalación y nº de depósito, separados por espacios), deposito, pueblo, calle, texto, volumen
function depositos_() {
  var h = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Depositos');
  if (!h || h.getLastRow() < 2) return [];
  var f = h.getRange(1, 1, h.getLastRow(), h.getLastColumn()).getDisplayValues();
  var cab = f[0].map(function (c) { return String(c).trim().toLowerCase(); });
  return f.slice(1).filter(function (r) { return r.join('').trim(); }).map(function (r) {
    var o = {}; cab.forEach(function (c, i) { o[c] = r[i]; }); return o;
  });
}

function guardarDeposito_(d, quien) {
  var libro = SpreadsheetApp.getActiveSpreadsheet(), h = libro.getSheetByName('Depositos');
  if (!h) { h = libro.insertSheet('Depositos'); h.appendRow(['claves', 'deposito', 'pueblo', 'calle', 'texto', 'volumen', 'coords', 'guardado']); }
  var ncol = Math.max(h.getLastColumn(), 1);
  var cab = h.getRange(1, 1, 1, ncol).getDisplayValues()[0].map(function (c) { return String(c).trim().toLowerCase(); });
  ['claves', 'deposito', 'pueblo', 'calle', 'texto', 'volumen', 'coords', 'guardado'].forEach(function (c) {
    if (cab.indexOf(c) < 0) { cab.push(c); h.getRange(1, cab.length).setValue(c).setFontWeight('bold'); }
  });
  var col = function (c) { return cab.indexOf(c) + 1; };
  var cod = String(d.codigo).toUpperCase().trim(), n = h.getLastRow(), fila = 0;
  if (n > 1) {
    var cl = h.getRange(2, col('claves'), n - 1, 1).getDisplayValues();
    for (var i = 0; i < cl.length; i++) if ((' ' + String(cl[i][0]).toUpperCase() + ' ').indexOf(' ' + cod + ' ') >= 0) { fila = i + 2; break; }
  }
  var hoy = Utilities.formatDate(new Date(), 'Europe/Madrid', 'dd/MM/yyyy');
  if (!fila) {
    fila = n + 1;
    h.getRange(fila, col('claves')).setNumberFormat('@').setValue(cod);
    if (/^5/.test(cod)) h.getRange(fila, col('deposito')).setNumberFormat('@').setValue(cod);
    if (d.pueblo) h.getRange(fila, col('pueblo')).setValue(String(d.pueblo));
    if (d.calle) h.getRange(fila, col('calle')).setValue(String(d.calle));
    if (d.nombre) h.getRange(fila, col('texto')).setValue(String(d.nombre));
  }
  h.getRange(fila, col('coords')).setNumberFormat('@').setValue(String(d.coords).replace(/\s+/g, ''));
  h.getRange(fila, col('guardado')).setValue(quien + ' · ' + hoy + (d.precision ? ' · ±' + d.precision + ' m' : ''));
}

function respuesta_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.clave !== CLAVE) return respuesta_({ ok: false, error: 'clave' });
  if (p.historial) return respuesta_({ ok: true, visitas: historial_(String(p.historial)) });
  if (p.depositos) return respuesta_({ ok: true, depositos: depositos_() });
  return respuesta_({ ok: true, avisos: leer_(), hora: new Date().toISOString() });
}

function doPost(e) {
  var datos;
  try { datos = JSON.parse(e.postData.contents); } catch (err) { return respuesta_({ ok: false, error: 'datos' }); }
  if (datos.clave !== CLAVE) return respuesta_({ ok: false, error: 'clave' });

  var cerrojo = LockService.getScriptLock();
  cerrojo.waitLock(20000);
  try {
    // Ubicación de un depósito guardada desde la app (botón «📍 Guardar ubicación del depósito»)
    if (datos.deposito && datos.deposito.codigo && datos.deposito.coords) {
      guardarDeposito_(datos.deposito, String(datos.quien || ''));
      SpreadsheetApp.flush();
      return respuesta_({ ok: true, depositos: depositos_() });
    }
    // Visitas de los técnicos al historial (solo eso: respuesta corta)
    if (datos.visitas) {
      datos.visitas.forEach(function (v) { v.tec = v.tec || String(datos.quien || ''); guardarVisita_(v); });
      SpreadsheetApp.flush();
      return respuesta_({ ok: true });
    }
    var h = hoja_();
    var ahora = new Date().toISOString();
    var quien = String(datos.quien || '');
    var ids = h.getLastRow() > 1 ? h.getRange(2, 1, h.getLastRow() - 1, 1).getValues().map(function (f) { return Number(f[0]); }) : [];

    (datos.guardar || []).forEach(function (a) {
      var i = ids.indexOf(Number(a.id));
      var previo = i >= 0 ? h.getRange(i + 2, 1, 1, COLUMNAS.length).getDisplayValues()[0] : null;
      var fila = COLUMNAS.map(function (c, k) {
        if (c === 'creado') return previo ? previo[k] : ahora;
        if (c === 'por') return previo && previo[k] ? previo[k] : (a.por || quien);
        if (c === 'cambiado') return ahora;
        if (c === 'cambiadoPor') return quien;
        // Los comentarios solo se añaden con «comentar» (así nadie borra los de otro sin querer)
        if (c === 'coment') return previo ? previo[k] : '';
        var v = a[c];
        // Lo que no se manda se queda como estaba
        if ((v === undefined || v === null) && previo) return previo[k];
        return v === undefined || v === null ? '' : String(v);
      });
      var r = i >= 0 ? i + 2 : h.getLastRow() + 1;
      if (r > h.getMaxRows()) h.insertRowsAfter(h.getMaxRows(), 200);
      var rango = h.getRange(r, 1, 1, COLUMNAS.length);
      rango.setNumberFormat('@');
      rango.setValues([fila]);
      if (i < 0) ids.push(Number(a.id));
    });

    // Comentario nuevo: se añade al final de los que ya tiene el aviso
    if (datos.comentar && datos.comentar.id && String(datos.comentar.texto || '').trim()) {
      var ic = ids.indexOf(Number(datos.comentar.id));
      if (ic >= 0) {
        var kc = COLUMNAS.indexOf('coment'), celda = h.getRange(ic + 2, kc + 1);
        var lista = [];
        try { lista = JSON.parse(celda.getDisplayValue() || '[]'); } catch (err) { lista = []; }
        // Los comentarios de los técnicos se guardan solo con el día, sin la hora
        lista.push({ q: quien, t: datos.comentar.soloDia ? ahora.slice(0, 10) : ahora, x: String(datos.comentar.texto).trim().slice(0, 1000) });
        celda.setNumberFormat('@'); celda.setValue(JSON.stringify(lista));
      }
    }

    // Borrar de abajo arriba para que no se muevan las filas.
    var borrar = (datos.borrar || []).map(Number);
    var filasBorrar = [];
    ids.forEach(function (id, i) { if (borrar.indexOf(id) >= 0) filasBorrar.push(i + 2); });
    filasBorrar.sort(function (a, b) { return b - a; }).forEach(function (f) { h.deleteRow(f); });

    SpreadsheetApp.flush();
    return respuesta_({ ok: true, avisos: leer_(), hora: ahora });
  } finally {
    cerrojo.releaseLock();
  }
}
