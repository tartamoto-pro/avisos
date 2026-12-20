/**
 * Copia de seguridad de la hoja «Avisos oficina» — una copia cada noche en Drive.
 *
 * Va en un archivo APARTE dentro del mismo proyecto de Apps Script de la hoja de avisos
 * (no hace falta tocar Code.gs ni la clave):
 *  1. En la hoja «Avisos oficina»: Extensiones → Apps Script.
 *  2. A la izquierda, en «Archivos», pulsa ＋ → Secuencia de comandos. Llámalo «copia-seguridad».
 *  3. Borra lo que salga y pega este archivo entero. Guarda (icono del disquete).
 *  4. Arriba, en el desplegable de funciones, elige «instalarCopiaNocturna» y pulsa Ejecutar.
 *     La primera vez pide permiso para usar tu Drive: Revisar permisos → tu cuenta →
 *     Configuración avanzada → Ir a … (no seguro) → Permitir.
 *  5. Listo: hace ya la primera copia y, desde entonces, una cada noche entre las 3 y las 4.
 *
 * Las copias van a la carpeta «Copias avisos» de tu Drive, con la fecha en el nombre.
 * Solo se guardan las 7 últimas; las más viejas van a la papelera de Drive
 * (que se vacía sola a los 30 días).
 *
 * Para recuperar algo: abre la copia del día que quieras y copia de ahí lo que se haya perdido.
 */

var COPIAS_CARPETA = 'Copias avisos';
var COPIAS_GUARDAR = 7;

function copiaNocturna() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  var carpeta = carpetaCopias_();
  var hoy = Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyy-MM-dd');
  var nombre = libro.getName() + ' · copia ' + hoy;

  // si ya hay copia de hoy (se ejecutó dos veces), no se repite
  var ya = carpeta.getFilesByName(nombre);
  if (ya.hasNext()) return;

  DriveApp.getFileById(libro.getId()).makeCopy(nombre, carpeta);

  // dejar solo las últimas COPIAS_GUARDAR; las demás, a la papelera
  var copias = [], it = carpeta.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (f.getName().indexOf(libro.getName() + ' · copia ') === 0) copias.push(f);
  }
  copias.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  copias.slice(COPIAS_GUARDAR).forEach(function (f) { f.setTrashed(true); });
}

function carpetaCopias_() {
  var c = DriveApp.getFoldersByName(COPIAS_CARPETA);
  return c.hasNext() ? c.next() : DriveApp.createFolder(COPIAS_CARPETA);
}

// Ejecutar UNA vez: pone el aviso nocturno y hace ya la primera copia.
function instalarCopiaNocturna() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'copiaNocturna') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('copiaNocturna').timeBased().everyDays(1).atHour(3).inTimezone('Europe/Madrid').create();
  copiaNocturna();
}
