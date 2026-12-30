/**
 * ACCIÓN FÚTBOL — API Asistencia (SEGURO · proyecto independiente)
 * -----------------------------------------------------------------
 * Cuenta compartida de entrenadores: token de Firebase requerido.
 * Rutea Sede+Categoría -> planilla, leyendo la LISTA MAESTRA (extrae el ID de la URL).
 * Escribe SOLO la celda [fila del jugador × columna de la fecha] con OK/F/J/L.
 *
 * Acciones:
 *   GET  ?action=config&idToken=...                         -> {sedes:[{sede,categoria}]}
 *   GET  ?action=roster&sede=..&cat=..&fecha=YYYY-MM-DD&idToken=..
 *                                                           -> {ok,jugadores:[{row,rut,nombre,marca}]}
 *   POST {action:'save',idToken,sede,cat,fecha,marcas:[{row,marca}]}  -> {ok,escritos}
 */

function doGet(e) {
  try {
    var p = (e && e.parameter) ? e.parameter : {};
    var email = afAuth_(p.idToken);
    if (!email) return afOut_({ error: 'No autorizado' });

    if (p.action === 'config') return afOut_({ sedes: afLeerMaestra_().map(function(x){ return {sede:x.sede, categoria:x.categoria}; }) });
    if (p.action === 'roster') return afOut_(afRoster_(p.sede, p.cat, p.fecha));
    if (p.action === 'qrclaves') return afOut_(ciClaves_(p.sedes));
    if (p.action === 'motivo') return afOut_(afMotivoJ_(p.sede, p.cat, p.fecha, p.rut));
    if (p.action === 'uniroster') return afOut_(afUniRoster_(p.sede, p.cat));
    if (p.action === 'partidos') return afOut_(afPartidos_(p.rut));
    if (p.action === 'analisis') return afOut_(afAnalisis_(p.sede, p.cat));
    if (p.action === 'plantel') return afOut_(afPlantel_(p.sede, p.cat));
    if (p.action === 'todos') return afOut_(afTodos_());
    if (p.action === 'reporte') return afOut_(afReporte_(p.desde, p.hasta, p.sede, p.cat));
    if (p.action === 'evalconfig') return afOut_(afEvalConfig_());
    if (p.action === 'evalroster') return afOut_(afEvalRoster_(p.sede, p.cat));
    if (p.action === 'srfechas') return afOut_(afSrFechas_(p.turno));
    if (p.action === 'srroster') return afOut_(afSrRoster_(p.turno, p.col, p.fecha));
    if (p.action === 'srplantel') return afOut_(afSrPlantel_(p.turno));
    return afOut_({ error: 'action no reconocida' });
  } catch (err) {
    return afOut_({ error: err.toString() });
  }
}

function doPost(e) {
  try {
    var body = {};
    try { body = JSON.parse(e.postData.contents); } catch (x) { return afOut_({ error: 'JSON inválido' }); }
    if (/^qr(rut|marcar|nuevo)$/.test(body.action)) return afOut_(ciPublico_(body));   // jugador con el QR (sin sesión, con clave de sede)
    var email = afAuth_(body.idToken);
    if (!email) return afOut_({ error: 'No autorizado' });
    if (body.action === 'save') return afOut_(afGuardar_(body));
    if (body.action === 'motivoent') return afOut_(afMotivoEntrenador_(body));
    if (body.action === 'unisave') return afOut_(afUniGuardar_(body));
    if (body.action === 'observacion') return afOut_(afGuardarObs_(body));
    if (body.action === 'repoent') return afOut_(afRepoEntrenamiento_(body));
    if (body.action === 'evalsave') return afOut_(afEvalGuardar_(body));
    if (body.action === 'noinscrito') return afOut_(afNoInscrito_(body));
    if (body.action === 'srsave') return afOut_(afSrGuardar_(body));
    if (body.action === 'srcitsave') return afOut_(afSrCitGuardar_(body));
    return afOut_({ error: 'action no reconocida' });
  } catch (err) {
    return afOut_({ error: err.toString() });
  }
}

/* ─────────── LISTA MAESTRA ─────────── */
var MAESTRA_ID = '1H5TfnLFvYlW-NgpOcbJezNpPm5PeINF5i52HW50PRhY';

function afLeerMaestra_() {
  var sh = SpreadsheetApp.openById(MAESTRA_ID).getSheets()[0]; // primera pestaña (gid=0)
  var data = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < data.length; i++) { // salta encabezado
    var sede = String(data[i][0] || '').trim();
    var cat  = String(data[i][1] || '').trim();
    var raw  = String(data[i][2] || '').trim();
    if (!sede || !cat || !raw) continue;
    var m = raw.match(/[-\w]{25,}/); // extrae el ID de la URL (o acepta el ID pelado)
    if (!m) continue;
    out.push({ sede: sede, categoria: cat, id: m[0] });
  }
  // Listas fijas que NO están en la LISTA MAESTRA (se agregan aquí directamente).
  out.push({ sede: 'PROYECCIÓN', categoria: 'PROYECCIÓN', id: '1gnKwi19ehEb-bMmGOyx5QSiBMJYcV7Ltw0qdp_9iXPs' });
  out.push({ sede: 'PRO ELITE',  categoria: 'PRO ELITE',  id: '17JQJbAd_M_luRIIhAXRFzYpZF90JqFgqd6KwsEE16cA' });
  out.push({ sede: 'FEMENINO',   categoria: 'FEMENINO',   id: '1TO4DmeiX22BT_2fp2_AUOhwUUxaN87N9WamWIs5NtGc' });
  out.push({ sede: 'MAIPÚ',      categoria: 'MAIPÚ',      id: '1rXHB3iLOl5OImSVNXPCZKQf0Jamurc5ByC_9kR4Osxc' });
  return out;
}

function afBuscarPlanilla_(sede, cat) {
  var s = String(sede || '').trim().toUpperCase();
  var c = String(cat || '').trim().toUpperCase();
  var lista = afLeerMaestra_();
  for (var i = 0; i < lista.length; i++) {
    if (lista[i].sede.toUpperCase() === s && lista[i].categoria.toUpperCase() === c) return lista[i].id;
  }
  return null;
}

/* ─────────── ROSTER ─────────── */
function afRoster_(sede, cat, fecha) {
  var id = afBuscarPlanilla_(sede, cat);
  if (!id) return { error: 'No encontré la planilla para ' + sede + ' · ' + cat };

  var sh = SpreadsheetApp.openById(id).getSheetByName('ASISTENCIA');
  if (!sh) return { error: 'La planilla no tiene pestaña ASISTENCIA' };

  var data = sh.getDataRange().getValues();
  var L = afHdrLayout_(data);
  var hdr = L.hdr;
  if (hdr < 0) return { error: 'No encontré la fila de encabezado (RUT/JUGADORES)' };

  var col = afColumnaFecha_(data[hdr], fecha);
  if (col < 0) return { error: 'La fecha ' + fecha + ' no existe como columna en la planilla' };

  // Columna CATEGORIA (si existe en el encabezado), para mostrarla en la lista (KIDS)
  var catCol = -1;
  for (var cc = 0; cc < data[hdr].length; cc++) {
    if (String(data[hdr][cc] || '').toUpperCase().indexOf('CATEG') >= 0) { catCol = cc; break; }
  }

  // Columnas de fecha (para sugerir "L" a lesionados que siguen activos en fechas nuevas)
  var dcols = [];
  for (var dc = 0; dc < data[hdr].length; dc++) { var dk = afFechaKey_(data[hdr][dc]); if (dk) dcols.push({ c: dc, k: dk }); }
  var curKey = afFechaKey_(data[hdr][col]);

  // Notas de la columna de la fecha: marca la hora de los check-in por QR
  var notasCol = [];
  try { notasCol = sh.getRange(1, col + 1, data.length, 1).getNotes(); } catch (e) {}

  var jugadores = [];
  for (var r = hdr + 1; r < data.length; r++) {
    var nombre = String(data[r][L.cNom] || '').trim();
    if (!nombre) continue;
    var marca = String(data[r][col] || '').trim();
    var sugeridoL = false;
    if (!marca && curKey) {
      // ¿lesionado activo? -> última L anterior sin un OK posterior
      var lastL = '', lastOK = '';
      for (var d = 0; d < dcols.length; d++) {
        if (dcols[d].k >= curKey) continue;
        var v = String(data[r][dcols[d].c] || '').trim().toUpperCase();
        if (v === 'L'  && dcols[d].k > lastL)  lastL  = dcols[d].k;
        if (v === 'OK' && dcols[d].k > lastOK) lastOK = dcols[d].k;
      }
      if (lastL && (!lastOK || lastL > lastOK)) { marca = 'L'; sugeridoL = true; }
    }
    jugadores.push({
      row: r + 1,                       // fila real (1-based)
      rut: (L.cRut >= 0 ? String(data[r][L.cRut] || '').trim() : ''),
      nombre: nombre,
      marca: marca,
      sugeridoL: sugeridoL,
      estado: String(data[r][L.cEst] || '').trim(),   // estado (ACTIVO/NEW/SIN ESTADO...)
      categoria: (catCol >= 0 ? String(data[r][catCol] || '').trim() : ''),
      telJug: (L.cTelJ >= 0 ? String(data[r][L.cTelJ] || '').trim() : ''),   // teléfono jugador
      telApo: (L.cTelA >= 0 ? String(data[r][L.cTelA] || '').trim() : ''),   // teléfono apoderado
      qr: ciHoraQR_(notasCol[r] && notasCol[r][0])                             // hora del check-in QR ('' si no)
    });
  }
  return { ok: true, dateCol: col + 1, jugadores: jugadores };
}

/* ─────────── GUARDAR ─────────── */
function afGuardar_(body) {
  var id = afBuscarPlanilla_(body.sede, body.cat);
  if (!id) return { error: 'No encontré la planilla para ' + body.sede + ' · ' + body.cat };

  var sh = SpreadsheetApp.openById(id).getSheetByName('ASISTENCIA');
  if (!sh) return { error: 'La planilla no tiene pestaña ASISTENCIA' };

  var data = sh.getDataRange().getValues();
  var hdr = afHdrLayout_(data).hdr;
  if (hdr < 0) return { error: 'No encontré la fila de encabezado (RUT/JUGADORES)' };

  var col = afColumnaFecha_(data[hdr], body.fecha);
  if (col < 0) return { error: 'La fecha ' + body.fecha + ' no existe como columna' };

  var VALIDAS = { 'OK':1, 'F':1, 'J':1, 'L':1, 'N/A':1, '':1 };
  var marcas = body.marcas || [];

  // Lee la columna de la fecha SOLO en la región de jugadores y actualiza las filas indicadas
  var primera = hdr + 2;                       // primera fila de jugador (1-based)
  var alto = sh.getLastRow() - primera + 1;
  if (alto < 1) return { error: 'Sin filas de jugadores' };
  var rango = sh.getRange(primera, col + 1, alto, 1);
  var vals = rango.getValues();

  var escritos = 0, tocados = {};
  for (var i = 0; i < marcas.length; i++) {
    var fila = parseInt(marcas[i].row, 10);
    var marca = String(marcas[i].marca || '').trim().toUpperCase();
    if (marca === 'N/A') marca = 'N/A';
    if (!(marca in VALIDAS)) continue;
    var idx = fila - primera;
    if (idx < 0 || idx >= vals.length) continue;
    vals[idx][0] = marca;
    tocados[idx] = true;
    escritos++;
  }
  // Escribe SOLO las celdas enviadas (por tramos contiguos): así no pisa una marca que otro
  // (p. ej. un check-in QR) haya escrito en otra fila entre la lectura y la escritura.
  var ixs = Object.keys(tocados).map(Number).sort(function (a, b) { return a - b; });
  for (var t = 0; t < ixs.length; ) {
    var ini = ixs[t], fin = ini;
    while (t + 1 < ixs.length && ixs[t + 1] === fin + 1) { t++; fin = ixs[t]; }
    t++;
    sh.getRange(primera + ini, col + 1, fin - ini + 1, 1).setValues(vals.slice(ini, fin + 1));
  }

  // ── Al marcar OK, borrar las "L" de las fechas POSTERIORES (el jugador volvió a entrenar).
  //    Las L de fechas anteriores NO se tocan (estuvo lesionado). ──
  var fechaKeyOK = afFechaKey_(body.fecha);
  var forward = [];
  for (var dc = 0; dc < data[hdr].length; dc++) {
    var k = afFechaKey_(data[hdr][dc]);
    if (k && fechaKeyOK && k > fechaKeyOK) forward.push(dc);
  }
  var oks = [];
  for (var q = 0; q < marcas.length; q++) {
    if (String(marcas[q].marca || '').trim().toUpperCase() === 'OK') {
      var f = parseInt(marcas[q].row, 10);
      if (!isNaN(f)) oks.push(f);
    }
  }
  if (forward.length && oks.length) {
    var cStart = forward[0], cEnd = forward[forward.length - 1], width = cEnd - cStart + 1;
    var blk = sh.getRange(primera, cStart + 1, alto, width).getValues();
    var fset = {}; for (var z = 0; z < forward.length; z++) fset[forward[z] - cStart] = true;
    var cambio = false;
    for (var o = 0; o < oks.length; o++) {
      var ridx = oks[o] - primera;
      if (ridx < 0 || ridx >= blk.length) continue;
      for (var bc = 0; bc < width; bc++) {
        if (fset[bc] && String(blk[ridx][bc] || '').trim().toUpperCase() === 'L') { blk[ridx][bc] = ''; cambio = true; }
      }
    }
    if (cambio) sh.getRange(primera, cStart + 1, alto, width).setValues(blk);
  }
  try { apEncolar_(body, data); } catch(e){}   // correo "asistió" a apoderados PRO (ver sección al final)
  try { sbSyncAsistencia_(body.sede, body.cat, body.fecha, body.marcas); } catch(e){}
  return { ok: true, escritos: escritos };
}

/* Limpieza única: borra las notas viejas "Informado al entrenador:" de todas las
   planillas de asistencia. Ejecutar A MANO una vez desde el editor. */
function afLimpiarNotasEntrenador() {
  var lista = afLeerMaestra_(), borradas = 0;
  for (var i = 0; i < lista.length; i++) {
    var sh;
    try { sh = SpreadsheetApp.openById(lista[i].id).getSheetByName('ASISTENCIA'); } catch (e) { continue; }
    if (!sh) continue;
    var rng = sh.getDataRange();
    var notas = rng.getNotes();
    var cambio = false;
    for (var r = 0; r < notas.length; r++) {
      for (var c = 0; c < notas[r].length; c++) {
        if (/^Informado al entrenador:/i.test(String(notas[r][c] || '').trim())) {
          notas[r][c] = ''; borradas++; cambio = true;
        }
      }
    }
    if (cambio) rng.setNotes(notas);
  }
  Logger.log('Notas borradas: ' + borradas);
}

var JUSTIF_ID = '1QAnU6YZzSW9CYN9xvo8IgX3790NTWLsc4YZw01isMSA';
var JUSTIF_COL_N = 14;   // columna N (1-based) — "INFORMADO POR EL ENTRENADOR"

/* Ubica la fila de una justificación por RUT + fecha en la pestaña JUSTIFICACIÓN */
function afJustifRow_(rut, fecha) {
  var ss = SpreadsheetApp.openById(JUSTIF_ID);
  var sh = null, all = ss.getSheets();
  for (var i = 0; i < all.length; i++) {
    if (all[i].getName().toUpperCase().indexOf('JUSTIFICAC') >= 0) { sh = all[i]; break; }
  }
  if (!sh) return { found: false, sheet: null };
  var data = sh.getDataRange().getValues();
  var hdr = data[0] || [];
  var motCol = 9; // por defecto col J
  for (var c = 0; c < hdr.length; c++) {
    var h = String(hdr[c] || '').toUpperCase();
    if (h.indexOf('A QUE SE DEBE') >= 0 || h.indexOf('INASISTENCIA AL ENTREN') >= 0) { motCol = c; break; }
  }
  var key = afFechaKey_(fecha), rutN = afNormRut_(rut);
  for (var r = 1; r < data.length; r++) {
    if (afNormRut_(data[r][3]) === rutN && afFechaKey_(data[r][2]) === key) {
      return { found: true, sheet: sh, row: r,
               motivo: String(data[r][motCol] || '').trim(),
               informado: String(data[r][JUSTIF_COL_N - 1] || '').trim() };
    }
  }
  return { found: false, sheet: sh };
}

/* MOTIVO de una "J": justificación del jugador (formulario) + lo informado por el entrenador (col N) */
function afMotivoJ_(sede, cat, fecha, rut) {
  var jr = afJustifRow_(rut, fecha);
  return { ok: true, formulario: jr.found ? jr.motivo : '', entrenador: jr.found ? jr.informado : '' };
}

/* Guarda lo que el entrenador escogió en la columna N del sheet de JUSTIFICACIÓN.
   Si el jugador no llenó el formulario, agrega una fila nueva con fecha+rut+opción. */
function afGuardarMotivoEntrenador_(fecha, rut, opcion) {
  var jr = afJustifRow_(rut, fecha);
  var sh = jr.sheet;
  if (!sh) return { error: 'No encontré la pestaña JUSTIFICACIÓN' };
  if (jr.found) {
    sh.getRange(jr.row + 1, JUSTIF_COL_N).setValue(opcion);
  } else {
    var key = afFechaKey_(fecha), fechaVal = fecha;
    if (key) { var pz = key.split('-'); fechaVal = new Date(+pz[0], +pz[1] - 1, +pz[2]); }
    var nueva = sh.getLastRow() + 1;
    sh.getRange(nueva, 3).setValue(fechaVal);        // C = fecha
    sh.getRange(nueva, 4).setValue(rut);             // D = rut
    sh.getRange(nueva, JUSTIF_COL_N).setValue(opcion); // N = informado por el entrenador
  }
  try { sbSyncJustificacion_(fecha, rut, opcion); } catch(e){}
  return { ok: true };
}

/* Acción del cliente: marca "J" en la asistencia y registra la opción en la columna N */
function afMotivoEntrenador_(body) {
  if (!body.rut) return { error: 'Falta el RUT del jugador' };
  if (!body.opcion) return { error: 'Falta la opción de motivo' };
  if (body.sede && body.cat && body.row) {
    try { afGuardar_({ sede: body.sede, cat: body.cat, fecha: body.fecha, marcas: [{ row: body.row, marca: 'J' }] }); } catch (e) {}
  }
  return afGuardarMotivoEntrenador_(body.fecha, body.rut, body.opcion);
}

/* ─────────── DETALLES DE PARTIDOS (planilla de partidos, por RUT) ─────────── */
var PARTIDOS_ID = '14h1exYm9Ye-U5OaIOOtln8byJUSQ_PFBimL_bnWak9E';

function afFechaTxt_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd-MM-yyyy');
  var k = afFechaKey_(v);
  if (k) { var p = k.split('-'); return p[2] + '-' + p[1] + '-' + p[0]; }
  return String(v || '');
}

/* El marcador (ej. "2-0") a veces Sheets lo interpreta como fecha (mes-día). Lo recupera. */
function afMarcador_(v) {
  if (v instanceof Date) return (v.getMonth() + 1) + '-' + v.getDate();
  return String(v || '');
}

function afPartidos_(rut) {
  if (!rut) return { error: 'Falta el RUT del jugador' };
  var sh = SpreadsheetApp.openById(PARTIDOS_ID).getSheetByName('DATA');
  if (!sh) return { error: 'No encontré la hoja DATA de partidos' };
  var data = sh.getDataRange().getValues();
  var target = afNormRut_(rut);
  var out = [];
  for (var i = 0; i < data.length; i++) {
    var r = data[i];
    var rc = String(r[18] || '');
    if (!rc || rc.trim().toUpperCase() === 'RUT') continue;
    if (afNormRut_(rc) !== target) continue;
    out.push({
      fecha: afFechaTxt_(r[0]),
      equipo: String(r[1] || ''),
      rival: String(r[2] || ''),
      dt: String(r[3] || ''),
      torneo: String(r[4] || ''),
      resultado: String(r[5] || ''),
      marcador: afMarcador_(r[6]),
      estadoConv: String(r[8] || ''),
      estado: String(r[9] || ''),
      minutos: Number(r[10]) || 0,
      posicion: String(r[11] || ''),
      goles: Number(r[12]) || 0,
      gr: Number(r[13]) || 0,
      tarjAma: Number(r[14]) || 0,
      tarjRoja: Number(r[15]) || 0,
      nota: (r[16] === '' || r[16] == null) ? '' : Number(r[16]),
      linkVideo: String(r[17] || '')
    });
  }
  return { ok: true, partidos: out };
}

/* ─────────── REPORTE DEL ENTRENAMIENTO ─────────── */
function afRepoEntrenamiento_(body) {
  var ss = SpreadsheetApp.openById('1QAnU6YZzSW9CYN9xvo8IgX3790NTWLsc4YZw01isMSA');
  var all = ss.getSheets(), sh = null;
  for (var i = 0; i < all.length; i++) { if (all[i].getSheetId() === 1079338476) { sh = all[i]; break; } }
  if (!sh) {
    for (var j = 0; j < all.length; j++) {
      var n = all[j].getName().toUpperCase();
      if (n.indexOf('REPORTE') >= 0 && n.indexOf('ENTREN') >= 0) { sh = all[j]; break; }
    }
  }
  if (!sh) return { error: 'No encontré la pestaña REPORTE DE ENTRENAMIENTO' };
  sh.appendRow([
    new Date(),
    body.fecha || '', body.sede || '', body.cat || '',
    body.horario || '', body.balones || '',
    body.observacion || '', body.entrenador || '', body.enCancha || '',
    (body.asistieron != null ? body.asistieron : ''),
    (body.faltaron != null ? body.faltaron : ''),
    (body.justificaron != null ? body.justificaron : ''),
    (body.lesionados != null ? body.lesionados : ''),
    (body.total != null ? body.total : ''),
    (body.noEnLista != null ? body.noEnLista : ''),
    afNoListaTxt_(body.noEnListaJugadores)
  ]);
  try { sbSyncReporte_(body); } catch(e){}
  return { ok: true };
}

// Convierte la lista JSON de jugadores no en lista a texto legible para la planilla.
function afNoListaTxt_(json) {
  if (!json) return '';
  try {
    var arr = (typeof json === 'string') ? JSON.parse(json) : json;
    if (!arr || !arr.length) return '';
    return arr.map(function (q) {
      return 'NOMBRE: ' + (q.nombre || '') + '\nAÑO: ' + (q.ano || '') + '\nTELEFONO: ' + (q.tel || '');
    }).join('\n\n');
  } catch (e) { return String(json); }
}

/* ─────────── ANÁLISIS DE MINUTAJE (torneo desde DB Apoderados AT + minutos desde DATA) ─────────── */
var DB_APO_ID = '1WhJ-XNDRC7HFy9psKuB4iM9xzY-5aWp8RduB3Jhw4jw';

function afAnalisis_(sede, cat) {
  // 1) Roster (rut, nombre, torneo AT) desde la Base de Datos Apoderados, filtrado por sede+cat.
  var ss = SpreadsheetApp.openById(DB_APO_ID);
  var sh = null, all = ss.getSheets();
  for (var i = 0; i < all.length; i++) { if (all[i].getName().toUpperCase().indexOf('APODERADO') >= 0) { sh = all[i]; break; } }
  if (!sh) return { error: 'No encontré la pestaña Base de Datos Apoderados' };
  var data = sh.getDataRange().getValues();
  var hdr = -1;
  for (var i = 0; i < Math.min(data.length, 15); i++) { if (String(data[i][0]).trim().toUpperCase() === 'RUT') { hdr = i; break; } }
  if (hdr < 0) return { error: 'No encontré el encabezado RUT en Apoderados' };

  var S = afNorm_(sede), C = afCatNum_(cat);
  var roster = [];
  for (var r = hdr + 1; r < data.length; r++) {
    var rut = String(data[r][0] || '').trim(), nombre = String(data[r][1] || '').trim();
    if (!rut || !nombre) continue;
    var estado = String(data[r][2] || '').toUpperCase().trim();   // C = estado
    var estadoOk = estado.indexOf('DESACTIV') < 0 &&
                   (estado.indexOf('ACTIV') >= 0 || estado === 'NEW' || estado === 'FULL');
    if (!estadoOk) continue;
    if (afNorm_(data[r][9]) !== S) continue;    // J = sede
    if (afCatNum_(data[r][11]) !== C) continue;   // L = categoría
    roster.push({ rut: rut, nombre: nombre, torneo: String(data[r][45] || '').trim() }); // AT = torneo
  }

  // 2) Agregar minutos y conteo de partidos por RUT desde la pestaña DATA de partidos.
  var psh = SpreadsheetApp.openById(PARTIDOS_ID).getSheetByName('DATA');
  var agg = {};
  if (psh) {
    var pd = psh.getDataRange().getValues();
    for (var r = 0; r < pd.length; r++) {
      var rc = String(pd[r][18] || '');
      if (!rc || rc.trim().toUpperCase() === 'RUT') continue;
      var k = afNormRut_(rc);
      var tor = String(pd[r][4] || '').toUpperCase();
      var min = Number(pd[r][10]) || 0;
      if (!agg[k]) agg[k] = { min: 0, tor: 0, ami: 0 };
      agg[k].min += min;
      if (tor.indexOf('AMISTOSO') >= 0) agg[k].ami++;
      else if (tor) agg[k].tor++;
    }
  }

  // 3) Combinar.
  var out = [];
  for (var i = 0; i < roster.length; i++) {
    var j = roster[i];
    var a = agg[afNormRut_(j.rut)] || { min: 0, tor: 0, ami: 0 };
    var tn = String(j.torneo || '').toUpperCase().trim();
    var enTorneo = !!tn && tn !== 'N/A' && tn !== 'NO' && tn !== '-' && tn !== 'SIN TORNEO';
    out.push({ rut: j.rut, nombre: j.nombre, torneo: j.torneo, min: a.min, pTorneo: a.tor, pAmistoso: a.ami, enTorneo: enTorneo });
  }
  return { ok: true, jugadores: out };
}

/* ─────────── OBSERVACIÓN DEL ENTRENADOR ─────────── */
function afGuardarObs_(body) {
  var ss = SpreadsheetApp.openById('1QAnU6YZzSW9CYN9xvo8IgX3790NTWLsc4YZw01isMSA');
  var sh = null, all = ss.getSheets();
  for (var i = 0; i < all.length; i++) {
    if (all[i].getName().toUpperCase().indexOf('OBSERVAC') >= 0) { sh = all[i]; break; }
  }
  if (!sh) return { error: 'No encontré la pestaña OBSERVACIÓN DEL ENTRENADOR' };
  if (!body.obs) return { error: 'Falta la observación' };
  if (!body.entrenador) return { error: 'Falta el entrenador' };
  var row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, 6).setValues([[
    body.rut || '', body.nombre || '', body.sede || '', body.cat || '', body.obs || '', body.entrenador || ''
  ]]);
  try { sbSyncObservacion_(body); } catch(e){}
  return { ok: true };
}

/* ─────────── UNIFORMES (planilla CONSOLIDADO aparte) ─────────── */
var UNI_ID = '1flSxbuqmOg_EUcjTbUAO-HWHcRHD5zoE_YvwE9m2yhw';
var UNI_COL_NOMBRE = 1;   // A (1-based)
var UNI_COL_RUT    = 2;   // B (1-based)
var UNI_COL_ESTGEN = 3;   // C (1-based) — estado del jugador (ACTIVO/FULL/NEW/LESIONADO)
var UNI_COL_SEDE   = 6;   // F (1-based)
var UNI_COL_CAT    = 7;   // G (1-based)
var UNI_COL_ESTADO = 15;  // O (1-based) — OK / NO (+ fecha como nota)

function afNorm_(s){ return String(s||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9]/g,''); }
function afCatNum_(c){ c = String(c||'').toUpperCase(); if(c.indexOf('14')>=0) return '14'; if(c.indexOf('16')>=0) return '16'; if(c.indexOf('18')>=0) return '18'; return ''; }

function afUniHoja_() {
  var ss = SpreadsheetApp.openById(UNI_ID);
  var all = ss.getSheets();
  for (var i = 0; i < all.length; i++) {
    if (all[i].getName().toUpperCase().indexOf('CONSOLIDAD') >= 0) return all[i];
  }
  return all[0];
}

function afUniIndice_(sh) {
  var data = sh.getDataRange().getValues();
  var lastRow = Math.max(data.length, 1);
  var notes = sh.getRange(1, UNI_COL_ESTADO, lastRow, 1).getNotes();
  var idx = {};
  for (var r = 0; r < data.length; r++) {
    var rut = afNormRut_(data[r][UNI_COL_RUT - 1]);
    if (!rut) continue;
    if (!idx[rut]) idx[rut] = {
      row: r + 1,
      estado: String(data[r][UNI_COL_ESTADO - 1] || '').trim(),
      nota: String((notes[r] && notes[r][0]) || '').trim()
    };
  }
  return { data: data, idx: idx, sh: sh };
}

/* Lista de jugadores DESDE la planilla CONSOLIDADO, filtrada por sede (F) y categoría (G).
   La categoría se compara por número (S14/SUB14 -> 14). */
function afUniRoster_(sede, cat) {
  var sh = afUniHoja_();
  var data = sh.getDataRange().getValues();
  var lastRow = Math.max(data.length, 1);
  var notes = sh.getRange(1, UNI_COL_ESTADO, lastRow, 1).getNotes();
  var S = afNorm_(sede), Cnum = afCatNum_(cat);
  var PERMITIDOS = { 'ACTIVO':1, 'ACTIVOS':1, 'FULL':1, 'NEW':1, 'LESIONADO':1, 'LESIONADOS':1 };
  var out = [];
  for (var r = 0; r < data.length; r++) {
    var nombre = String(data[r][UNI_COL_NOMBRE - 1] || '').trim();
    var rut = String(data[r][UNI_COL_RUT - 1] || '').trim();
    if (!nombre || !rut) continue;
    var estGen = String(data[r][UNI_COL_ESTGEN - 1] || '').trim().toUpperCase();
    if (!PERMITIDOS[estGen]) continue;
    if (afNorm_(data[r][UNI_COL_SEDE - 1]) !== S) continue;
    if (Cnum && afCatNum_(data[r][UNI_COL_CAT - 1]) !== Cnum) continue;
    var raw = String(data[r][UNI_COL_ESTADO - 1] || '').trim().toUpperCase();
    var estado = (raw === 'OK' || raw === 'NO') ? raw : '';
    var fecha = String((notes[r] && notes[r][0]) || '').trim();
    out.push({ rut: rut, nombre: nombre, estado: estado, fecha: fecha, row: r + 1 });
  }
  return { ok: true, jugadores: out };
}

/* Guarda OK/NO en la columna O de CONSOLIDADO (empareja por RUT; agrega fila si no existe).
   La fecha de entrega queda como nota en la celda cuando es OK. */
function afUniGuardar_(body) {
  var sh = afUniHoja_();
  var info = afUniIndice_(sh);
  var marcas = body.marcas || [];
  var hoy = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd-MM-yyyy');
  var escritos = 0;
  for (var i = 0; i < marcas.length; i++) {
    var val = String(marcas[i].val || '').trim().toUpperCase();
    if (val !== 'OK' && val !== 'NO' && val !== '') continue;
    var rutN = afNormRut_(marcas[i].rut);
    if (!rutN) continue;
    var e = info.idx[rutN], row;
    if (e) { row = e.row; }
    else {
      row = sh.getLastRow() + 1;
      sh.getRange(row, UNI_COL_NOMBRE).setValue(marcas[i].nombre || '');
      sh.getRange(row, UNI_COL_RUT).setValue(marcas[i].rut || '');
      info.idx[rutN] = { row: row };
    }
    var cell = sh.getRange(row, UNI_COL_ESTADO);
    cell.setValue(val);
    cell.setNote(val === 'OK' ? ('Entregado el ' + hoy) : '');
    escritos++;
  }
  return { ok: true, escritos: escritos };
}

/* ─────────── PLANTEL (lista de jugadores de una categoría) ─────────── */
function afPlantel_(sede, cat) {
  var id = afBuscarPlanilla_(sede, cat);
  if (!id) return { error: 'No encontré la planilla para ' + sede + ' · ' + cat };
  var sh = SpreadsheetApp.openById(id).getSheetByName('ASISTENCIA');
  if (!sh) return { error: 'La planilla no tiene pestaña ASISTENCIA' };
  var data = sh.getDataRange().getValues();
  var hdr = afFilaEncabezado_(data);
  if (hdr < 0) return { error: 'No encontré la fila de encabezado (RUT)' };
  var jugadores = [];
  for (var r = hdr + 1; r < data.length; r++) {
    var nombre = String(data[r][1] || '').trim();
    if (!nombre) continue;
    jugadores.push({ rut: String(data[r][0] || '').trim(), nombre: nombre });
  }
  return { ok: true, jugadores: jugadores };
}

/* ─────────── TODOS los jugadores (de todas las categorías) ─────────── */
function afTodos_() {
  var lista = afLeerMaestra_(), out = [];
  lista.forEach(function (c) {
    var sh;
    try { sh = SpreadsheetApp.openById(c.id).getSheetByName('ASISTENCIA'); } catch (e) { return; }
    if (!sh) return;
    var data = sh.getDataRange().getValues();
    var hdr = afFilaEncabezado_(data);
    if (hdr < 0) return;
    for (var r = hdr + 1; r < data.length; r++) {
      var nombre = String(data[r][1] || '').trim();
      if (!nombre) continue;
      out.push({ rut: String(data[r][0] || '').trim(), nombre: nombre, sede: c.sede, categoria: c.categoria });
    }
  });
  return { ok: true, jugadores: out };
}

/* ─────────── REPORTE SEMANAL ─────────── */
function afReporte_(desde, hasta, sede, cat) {
  var d0 = afFechaKey_(desde), d1 = afFechaKey_(hasta);
  if (!d0 || !d1) return { error: 'Rango de fechas inválido' };
  var lista = afLeerMaestra_();
  if (sede && cat) {
    var S = String(sede).trim().toUpperCase(), C = String(cat).trim().toUpperCase();
    lista = lista.filter(function (x) { return x.sede.toUpperCase() === S && x.categoria.toUpperCase() === C; });
  }
  var cats = [];
  var glob = { OK:0, F:0, J:0, L:0 };
  var motivos = afMotivosSemana_(d0, d1);   // RUT|fecha -> motivo (justificación)
  var lesiones = afLesionesPorRut_(d1); // RUT -> {date, zona} lesión más reciente hasta 'hasta'
  for (var i = 0; i < lista.length; i++) {
    var c = lista[i], sh = null;
    try { sh = SpreadsheetApp.openById(c.id).getSheetByName('ASISTENCIA'); } catch (e) { sh = null; }
    if (!sh) { cats.push({ sede:c.sede, categoria:c.categoria, error:'sin acceso' }); continue; }
    var data = sh.getDataRange().getValues();
    var hdr = afFilaEncabezado_(data);
    if (hdr < 0) { cats.push({ sede:c.sede, categoria:c.categoria, error:'sin encabezado' }); continue; }
    var cols = [], colKeys = [];
    for (var col = 0; col < data[hdr].length; col++) {
      var k = afFechaKey_(data[hdr][col]);
      if (k && k >= d0 && k <= d1) { cols.push(col); colKeys.push(k); }
    }
    var tot = { OK:0, F:0, J:0, L:0 }, alertas = [], jug = [];
    for (var r = hdr + 1; r < data.length; r++) {
      var nombre = String(data[r][1] || '').trim();
      if (!nombre) continue;
      var rutFila = afNormRut_(data[r][0]);
      var pc = { OK:0, F:0, J:0, L:0 }, pmot = [], pmotL = [], pdias = [];
      for (var j = 0; j < cols.length; j++) {
        var m = String(data[r][cols[j]] || '').trim().toUpperCase();
        if (m === 'OK') { tot.OK++; pc.OK++; }
        else if (m === 'F') { tot.F++; pc.F++; }
        else if (m === 'J') {
          tot.J++; pc.J++;
          var mv = motivos[rutFila + '|' + colKeys[j]];
          if (mv) pmot.push(mv);
        }
        else if (m === 'L') { tot.L++; pc.L++; }
        if (m === 'OK' || m === 'F' || m === 'J' || m === 'L') {
          var kf = colKeys[j].split('-');
          pdias.push({ fecha: kf[2] + '-' + kf[1] + '-' + kf[0], marca: m });
        }
      }
      if (pc.L > 0) {
        var lz = lesiones[rutFila];
        if (lz && lz.zona) pmotL.push(lz.zona);
      }
      jug.push({ nombre: nombre, estado: String(data[r][2] || '').trim(), OK: pc.OK, F: pc.F, J: pc.J, L: pc.L, motivos: pmot, motivosL: pmotL, dias: pdias,
                 telJug: String(data[r][3] || '').trim(), telApo: String(data[r][4] || '').trim() });
      if (pc.F > 2) alertas.push({ nombre: nombre, faltas: pc.F });
    }
    glob.OK += tot.OK; glob.F += tot.F; glob.J += tot.J; glob.L += tot.L;
    cats.push({ sede:c.sede, categoria:c.categoria, entrenamientos:cols.length, OK:tot.OK, F:tot.F, J:tot.J, L:tot.L, alertas:alertas, jugadores:jug });
  }
  return { ok:true, desde:d0, hasta:d1, totales:glob, categorias:cats };
}

/* Semana pasada (lunes a domingo anteriores) en formato YYYY-MM-DD */
function afSemanaPasada_() {
  var tz = Session.getScriptTimeZone();
  var hoy = new Date();
  var dow = hoy.getDay();                    // 0=dom, 1=lun ...
  var lunesEsta = new Date(hoy); lunesEsta.setDate(hoy.getDate() - ((dow + 6) % 7));
  var lunesPasado = new Date(lunesEsta); lunesPasado.setDate(lunesEsta.getDate() - 7);
  var domingoPasado = new Date(lunesPasado); domingoPasado.setDate(lunesPasado.getDate() + 6);
  return {
    desde: Utilities.formatDate(lunesPasado, tz, 'yyyy-MM-dd'),
    hasta: Utilities.formatDate(domingoPasado, tz, 'yyyy-MM-dd')
  };
}

/* Se ejecuta cada lunes (trigger). Envía el reporte por correo. */
function reporteSemanalLunes() {
  var sem = afSemanaPasada_();
  var rep = afReporte_(sem.desde, sem.hasta);
  MailApp.sendEmail({
    to: 'informacion@accionfutbol.cl',
    subject: 'Reporte de asistencia semanal (' + sem.desde + ' a ' + sem.hasta + ')',
    htmlBody: afReporteHtml_(rep)
  });
}

/* Crear el disparador de los lunes (ejecutar UNA vez a mano). */
function crearTriggerLunes() {
  // borra triggers previos de esta función para no duplicar
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'reporteSemanalLunes') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('reporteSemanalLunes').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).create();
}

function afReporteHtml_(rep) {
  if (rep.error) return '<p>Error: ' + rep.error + '</p>';
  var t = rep.totales;
  var h = '<div style="font-family:Arial,sans-serif;color:#1c1c1e">';
  h += '<h2 style="color:#c70f6e;margin:0 0 4px">Reporte de asistencia semanal</h2>';
  h += '<p style="color:#666;margin:0 0 16px">Semana: ' + rep.desde + ' a ' + rep.hasta + '</p>';
  h += '<p><b>Totales:</b> Asistió (OK): ' + t.OK + ' · Faltó (F): ' + t.F + ' · Justificado (J): ' + t.J + ' · Lesionado (L): ' + t.L + '</p>';
  h += '<table style="border-collapse:collapse;width:100%;font-size:13px">';
  h += '<tr style="background:#f2f2f2"><th style="text-align:left;padding:6px;border:1px solid #ddd">Sede</th><th style="text-align:left;padding:6px;border:1px solid #ddd">Categoría</th><th style="padding:6px;border:1px solid #ddd">OK</th><th style="padding:6px;border:1px solid #ddd">F</th><th style="padding:6px;border:1px solid #ddd">J</th><th style="padding:6px;border:1px solid #ddd">L</th></tr>';
  (rep.categorias || []).forEach(function (c) {
    if (c.error) { h += '<tr><td style="padding:6px;border:1px solid #ddd">' + c.sede + '</td><td style="padding:6px;border:1px solid #ddd">' + c.categoria + '</td><td colspan="4" style="padding:6px;border:1px solid #ddd;color:#999">' + c.error + '</td></tr>'; return; }
    h += '<tr><td style="padding:6px;border:1px solid #ddd">' + c.sede + '</td><td style="padding:6px;border:1px solid #ddd">' + c.categoria + '</td><td style="text-align:center;padding:6px;border:1px solid #ddd">' + c.OK + '</td><td style="text-align:center;padding:6px;border:1px solid #ddd">' + c.F + '</td><td style="text-align:center;padding:6px;border:1px solid #ddd">' + c.J + '</td><td style="text-align:center;padding:6px;border:1px solid #ddd">' + c.L + '</td></tr>';
  });
  h += '</table>';
  // Alertas
  var hayAlertas = false;
  var a = '<h3 style="color:#c70f6e;margin:20px 0 6px">Alertas — faltaron más de 2 veces</h3><ul>';
  (rep.categorias || []).forEach(function (c) {
    (c.alertas || []).forEach(function (al) {
      hayAlertas = true;
      a += '<li>' + al.nombre + ' — ' + al.faltas + ' faltas (' + c.sede + ' · ' + c.categoria + ')</li>';
    });
  });
  a += '</ul>';
  h += hayAlertas ? a : '<p style="color:#27a06a;margin-top:16px">Sin alertas: nadie faltó más de 2 veces.</p>';
  h += '</div>';
  return h;
}

/* ─────────── MOTIVOS del formulario de justificación ─────────── */
function afMotivosSemana_(d0, d1) {
  var map = {};
  try {
    var ss = SpreadsheetApp.openById('1QAnU6YZzSW9CYN9xvo8IgX3790NTWLsc4YZw01isMSA');
    var sh = null, all = ss.getSheets();
    for (var i = 0; i < all.length; i++) {
      if (all[i].getName().toUpperCase().indexOf('JUSTIFICAC') >= 0) { sh = all[i]; break; }
    }
    if (!sh) return map;
    var data = sh.getDataRange().getValues();
    if (data.length < 2) return map;
    // columna del motivo (por encabezado; fallback col J = índice 9)
    var motCol = 9;
    var hdr = data[0];
    for (var c = 0; c < hdr.length; c++) {
      var h = String(hdr[c] || '').toUpperCase();
      if (h.indexOf('A QUE SE DEBE') >= 0 || h.indexOf('INASISTENCIA AL ENTREN') >= 0) { motCol = c; break; }
    }
    for (var r = 1; r < data.length; r++) {
      var key = afFechaKey_(data[r][2]);          // C = fecha
      if (!key || key < d0 || key > d1) continue;
      var rut = afNormRut_(data[r][3]);           // D = rut
      if (!rut) continue;
      var motivo = String(data[r][motCol] || '').trim();
      if (!motivo) continue;
      map[rut + '|' + key] = motivo;              // último gana si hay duplicado
    }
  } catch (e) {}
  return map;
}

/* Lesión más reciente por RUT (con fecha <= 'hasta'). La "L" se marca durante
   todo el período de lesión, así que cruzamos por jugador, no por fecha exacta. */
function afLesionesPorRut_(hasta) {
  var map = {}; // rut -> { date: 'YYYY-MM-DD', zona: '...' }
  try {
    var ss = SpreadsheetApp.openById('1QAnU6YZzSW9CYN9xvo8IgX3790NTWLsc4YZw01isMSA');
    var sh = null, all = ss.getSheets();
    for (var i = 0; i < all.length; i++) {
      if (all[i].getName().toUpperCase().indexOf('LESIONAD') >= 0) { sh = all[i]; break; }
    }
    if (!sh) return map;
    var data = sh.getDataRange().getValues();
    for (var r = 1; r < data.length; r++) {
      var key = afFechaKey_(data[r][8]);           // I = fecha de la lesión
      if (!key) continue;
      if (hasta && key > hasta) continue;          // ignorar lesiones posteriores al reporte
      var rut = afNormRut_(data[r][2]);            // C = rut
      if (!rut) continue;
      var zona = String(data[r][9] || '').trim();  // J = zona del cuerpo
      if (!zona) continue;
      if (!map[rut] || key >= map[rut].date) map[rut] = { date: key, zona: zona };
    }
  } catch (e) {}
  return map;
}

function afNormRut_(r) { return String(r || '').replace(/[.\-\s]/g, '').toUpperCase().trim(); }

/* ─────────── Helpers ─────────── */
function afFilaEncabezado_(data) {
  for (var i = 0; i < Math.min(data.length, 20); i++) {
    if (String(data[i][0]).trim().toUpperCase() === 'RUT') return i;
  }
  return -1;
}

// Detecta la fila de encabezado y el layout de la planilla ASISTENCIA.
//  - 'std': col A = 'RUT'  (RUT | JUGADOR | ESTADO | TEL JUG | TEL APO | ... | fechas)
//  - 'fem': col A = 'JUGADORES' sin RUT (JUGADORES | ESTADO | ... | fechas)
function afHdrLayout_(data) {
  for (var i = 0; i < Math.min(data.length, 25); i++) {
    var a = String(data[i][0] || '').trim().toUpperCase();
    if (a === 'RUT') return { hdr: i, layout: 'std', cRut: 0, cNom: 1, cEst: 2, cTelJ: 3, cTelA: 4 };
    if (a === 'JUGADORES' || a === 'JUGADOR') return { hdr: i, layout: 'fem', cRut: -1, cNom: 0, cEst: 1, cTelJ: -1, cTelA: -1 };
  }
  return { hdr: -1 };
}

function afColumnaFecha_(headerRow, fecha) {
  var objetivo = afFechaKey_(fecha);
  if (!objetivo) return -1;
  for (var c = 0; c < headerRow.length; c++) {
    if (afFechaKey_(headerRow[c]) === objetivo) return c;
  }
  return -1;
}

function afFechaKey_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var s = String(v || '').trim();
  var m = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{2,4})$/);
  if (m) { var d = ('0'+m[1]).slice(-2), mo = ('0'+m[2]).slice(-2), y = m[3]; if (y.length === 2) y = '20'+y; return y+'-'+mo+'-'+d; }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[3]).slice(-2);
  return '';
}

function afAuth_(idToken) {
  if (!idToken) return null;
  var PERMITIDOS = { 'asistenciacontactoaccionfutbol@gmail.com':1, 'informacion@accionfutbol.cl':1 };
  var cache = CacheService.getScriptCache();
  var ckey = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken)).substring(0, 24);
  var hit = cache.get(ckey);
  if (hit) return PERMITIDOS[hit] ? hit : null;
  var API_KEY = 'AIzaSyDZZsCyfgVTBOswlFPrbdf_pr7uzmQgnTs';
  try {
    var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + API_KEY, {
      method:'post', contentType:'application/json',
      payload: JSON.stringify({ idToken: idToken }), muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 200) return null;
    var d = JSON.parse(res.getContentText());
    if (!d.users || !d.users.length) return null;
    var email = (d.users[0].email || '').toLowerCase().trim();
    if (email) cache.put(ckey, email, 300);
    return PERMITIDOS[email] ? email : null;
  } catch (e) { return null; }
}

function afOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ═══════════ ASISTENCIA SENIOR (AM / PM) ═══════════ */
var SR_ID = '16qtrtUtB5frjR--iCt9OCpELmztcAwFPbDHee_wggGA';

function afSrHoja_(turno) {
  var t = String(turno || '').toUpperCase().indexOf('PM') >= 0 ? 'PM' : 'AM';
  var ss = SpreadsheetApp.openById(SR_ID), all = ss.getSheets(), sh = null;
  for (var i = 0; i < all.length; i++) {
    var n = all[i].getName().toUpperCase();
    if (n.indexOf('ASISTENCIA') >= 0 && n.indexOf(t) >= 0) { sh = all[i]; break; }
  }
  if (!sh) return null;
  var data = sh.getDataRange().getValues();
  var hdr = -1;
  for (var r = 0; r < Math.min(data.length, 8); r++) {
    if (String(data[r][0]).trim().toUpperCase().indexOf('JUGADOR') >= 0) { hdr = r; break; }
  }
  if (hdr < 0) return null;
  var estadoCol = -1, telCol = -1;
  for (var c = 0; c < data[hdr].length; c++) {
    var hc = String(data[hdr][c]).trim().toUpperCase();
    if (estadoCol < 0 && hc === 'ESTADO') estadoCol = c;
    if (telCol < 0 && (hc.indexOf('TELEF') >= 0 || hc.indexOf('FONO') >= 0 || hc.indexOf('CELUL') >= 0 || hc.indexOf('WHATS') >= 0)) telCol = c;
  }
  // Respaldos por si el encabezado no lo detecta: PM = columna AD (índice 29), AM = columna C (índice 2)
  if (telCol < 0) telCol = (t === 'PM') ? 29 : 2;
  return { sh: sh, data: data, hdr: hdr, estadoCol: estadoCol, telCol: telCol };
}

function afSrEsDate_(v) {
  return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime());
}
// Devuelve {d,m,y} si la celda es una fecha (Date real o texto dd/mm/aa), o null.
function afSrYMD_(v) {
  if (afSrEsDate_(v)) return { d: v.getDate(), m: v.getMonth() + 1, y: v.getFullYear() };
  var s = String(v || '').trim();
  if (!/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(s)) return null;
  var p = s.split('/'); var yy = +p[2]; if (yy < 100) yy += 2000;
  return { d: +p[0], m: +p[1], y: yy };
}
function afSrEsFecha_(v) { return afSrYMD_(v) != null; }
var AF_MESES_ = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function afSrFechas_(turno) {
  var h = afSrHoja_(turno);
  if (!h) return { error: 'No encontré la pestaña de asistencia ' + (turno || '') };
  var hd = h.data[h.hdr], out = [];
  for (var c = 0; c < hd.length; c++) {
    var ymd = afSrYMD_(hd[c]);
    if (!ymd) continue;
    var label = ('0' + ymd.d).slice(-2) + '/' + ('0' + ymd.m).slice(-2) + '/' + String(ymd.y).slice(-2);
    out.push({ col: c, label: label, mes: AF_MESES_[ymd.m] || '' });
  }
  return { fechas: out };
}

function afSrColDeFecha_(h, fecha) {
  var m = String(fecha || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return -1;
  var y = +m[1], mo = +m[2], d = +m[3];
  var hd = h.data[h.hdr];
  for (var c = 0; c < hd.length; c++) {
    var ymd = afSrYMD_(hd[c]);
    if (ymd && ymd.d === d && ymd.m === mo && ymd.y === y) return c;
  }
  return -1;
}

function afSrRoster_(turno, col, fecha) {
  var h = afSrHoja_(turno);
  if (!h) return { error: 'No encontré la pestaña de asistencia ' + (turno || '') };
  col = parseInt(col, 10);
  if (isNaN(col) && fecha) col = afSrColDeFecha_(h, fecha);
  if (isNaN(col) || col < 0) return { error: 'Esa fecha no es un entrenamiento del turno ' + (turno || '') + '. Elige una fecha de entrenamiento.' };
  var data = h.data, jug = [];
  for (var r = h.hdr + 1; r < data.length; r++) {
    var nombre = String(data[r][0] || '').trim();
    if (!nombre) continue;
    var estado = h.estadoCol >= 0 ? String(data[r][h.estadoCol] || '').trim() : '';
    var celda = String(data[r][col] || '').trim().toUpperCase();
    var marca = (celda === 'OK') ? 'OK' : (celda === 'F') ? 'F' : '';
    var tel = h.telCol >= 0 ? String(data[r][h.telCol] || '').trim() : '';
    jug.push({ row: r + 1, nombre: nombre, estado: estado, marca: marca, tel: tel });
  }
  return { ok: true, jugadores: jug };
}

function afSrGuardar_(body) {
  var h = afSrHoja_(body.turno);
  if (!h) return { error: 'No encontré la pestaña de asistencia ' + (body.turno || '') };
  var col = parseInt(body.col, 10);
  if (isNaN(col) && body.fecha) col = afSrColDeFecha_(h, body.fecha);
  if (isNaN(col) || col < 0) return { error: 'Esa fecha no es un entrenamiento del turno ' + (body.turno || '') };
  var marcas = body.marcas || [];
  var first = h.hdr + 2, alto = h.sh.getLastRow() - first + 1;
  if (alto < 1) return { error: 'Sin jugadores' };
  var rng = h.sh.getRange(first, col + 1, alto, 1);
  var vals = rng.getValues(), esc = 0;
  for (var i = 0; i < marcas.length; i++) {
    var idx = (marcas[i].row - first);
    if (idx < 0 || idx >= alto) continue;
    var mk = marcas[i].marca;
    vals[idx][0] = (mk === 'OK') ? 'OK' : (mk === 'F') ? 'F' : '';
    esc++;
  }
  rng.setValues(vals);
  try { sbSyncAsistencia_('SENIOR', body.turno, body.fecha, body.marcas); } catch(e){}
  return { ok: true, escritos: esc };
}

/* Plantel Senior de un turno (para elegir citados) — sin DESACTIVADO. */
function afSrPlantel_(turno) {
  var h = afSrHoja_(turno);
  if (!h) return { error: 'No encontré la pestaña de asistencia ' + (turno || '') };
  var data = h.data, jug = [];
  for (var r = h.hdr + 1; r < data.length; r++) {
    var nombre = String(data[r][0] || '').trim();
    if (!nombre) continue;
    var estado = h.estadoCol >= 0 ? String(data[r][h.estadoCol] || '').trim() : '';
    if (estado.toUpperCase().indexOf('DESACTIV') >= 0) continue;
    jug.push({ nombre: nombre, estado: estado });
  }
  jug.sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
  return { ok: true, jugadores: jug };
}

/* Guarda una citación en la pestaña CITACIONES (la crea si no existe). */
function afSrCitGuardar_(body) {
  var ss = SpreadsheetApp.openById(SR_ID), all = ss.getSheets(), sh = null;
  for (var i = 0; i < all.length; i++) { if (all[i].getName().toUpperCase().indexOf('CITAC') >= 0) { sh = all[i]; break; } }
  if (!sh) { sh = ss.insertSheet('CITACIONES'); sh.appendRow(['FECHA', 'RIVAL', 'LUGAR', 'HORA', 'TURNO', 'CITADOS']); }
  else if (sh.getLastRow() === 0) { sh.appendRow(['FECHA', 'RIVAL', 'LUGAR', 'HORA', 'TURNO', 'CITADOS']); }
  sh.appendRow([body.fecha || '', body.rival || '', body.lugar || '', body.hora || '', body.turno || '', body.citados || '']);
  return { ok: true };
}

/* ═══════════ JUGADORES NO INSCRITOS ═══════════ */
function afHojaNoInscritos_() {
  var ss = SpreadsheetApp.openById('1QAnU6YZzSW9CYN9xvo8IgX3790NTWLsc4YZw01isMSA');
  var all = ss.getSheets();
  for (var i = 0; i < all.length; i++) if (all[i].getSheetId() === 1368402664) return all[i];
  for (var j = 0; j < all.length; j++) if (all[j].getName().toUpperCase().indexOf('NO INSCRIT') >= 0) return all[j];
  return null;
}
function afNoInscrito_(body) {
  var sh = afHojaNoInscritos_();
  if (!sh) return { error: 'No encontré la pestaña JUGADORES NO INSCRITOS' };
  sh.appendRow([
    body.nombre || '', body.ano || '', body.categoria || '',
    body.sede || '', body.telApo || '', body.entrenador || ''
  ]);
  return { ok: true };
}

/* ═══════════ EVALUACIONES (Portal Entrenador) ═══════════ */
var EVAL_ID = '1s90v7MoQ3tHLBYnOaoq3SsArNKeNQqbxiI2bCcmPoKA';
// Índices de columna (0-based) en la pestaña de evaluaciones:
var EV = { RUT:0, NOMBRE:1, ESTADO:2, CAT:4, NIVEL:6, SEDE:7, SUBNIVEL:8,
           POSPRIN:9, POSSEC:10, PIE:11, TOR1:12, TOR2:13,
           NOTATEC:15, NOTAFIS:17, NOTAACT:21, PROM:23, COMENT:24 };

function afEvalHoja_() {
  var ss = SpreadsheetApp.openById(EVAL_ID);
  var all = ss.getSheets();
  for (var i = 0; i < all.length; i++) {
    var d = all[i].getDataRange().getValues();
    for (var r = 0; r < Math.min(d.length, 15); r++) {
      if (String(d[r][0]).trim().toUpperCase() === 'RUT') {
        return { sh: all[i], data: d, hdr: r };
      }
    }
  }
  return null;
}

function afEvalEstadoOk_(v) {
  var s = String(v || '').toUpperCase().trim();
  if (s.indexOf('DESACTIV') >= 0) return false;
  return s === 'ACTIVO' || s === 'FULL' || s === 'NEW';
}

function afEvalConfig_() {
  var h = afEvalHoja_();
  if (!h) return { error: 'No encontré la pestaña de evaluaciones' };
  var data = h.data, seen = {}, sedes = [];
  for (var r = h.hdr + 1; r < data.length; r++) {
    if (!afEvalEstadoOk_(data[r][EV.ESTADO])) continue;
    var sede = String(data[r][EV.SEDE] || '').trim();
    var cat = String(data[r][EV.CAT] || '').trim();
    if (!sede || !cat) continue;
    var k = sede + '||' + cat;
    if (!seen[k]) { seen[k] = 1; sedes.push({ sede: sede, categoria: cat }); }
  }
  sedes.sort(function (a, b) { return (a.sede + a.categoria).localeCompare(b.sede + b.categoria); });
  return { sedes: sedes };
}

function afEvalOpc_(sh, hdr, colIdx, data) {
  var out = [];
  try {
    var dv = sh.getRange(hdr + 2, colIdx + 1).getDataValidation();
    if (dv) {
      var t = dv.getCriteriaType(), v = dv.getCriteriaValues();
      if (t === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) {
        out = v[0].map(function (x) { return String(x).trim(); });
      } else if (t === SpreadsheetApp.DataValidationCriteria.VALUE_IN_RANGE) {
        out = v[0].getValues().map(function (r) { return String(r[0]).trim(); });
      }
    }
  } catch (e) {}
  out = out.filter(function (x) { return x !== ''; });
  if (!out.length) {
    var seen = {};
    for (var r = hdr + 1; r < data.length; r++) {
      var x = String(data[r][colIdx] || '').trim();
      if (x && !seen[x]) { seen[x] = 1; out.push(x); }
    }
  }
  return out;
}

function afEvalRoster_(sede, cat) {
  var h = afEvalHoja_();
  if (!h) return { error: 'No encontré la pestaña de evaluaciones' };
  var data = h.data, S = afNorm_(sede), C = afNorm_(cat);
  var jug = [];
  for (var r = h.hdr + 1; r < data.length; r++) {
    if (!afEvalEstadoOk_(data[r][EV.ESTADO])) continue;
    if (afNorm_(data[r][EV.SEDE]) !== S) continue;
    if (afNorm_(data[r][EV.CAT]) !== C) continue;
    var row = data[r];
    jug.push({
      rut: String(row[EV.RUT] || '').trim(),
      nombre: String(row[EV.NOMBRE] || '').trim(),
      estado: String(row[EV.ESTADO] || '').trim(),
      nivel: String(row[EV.NIVEL] || '').trim(),
      subnivel: String(row[EV.SUBNIVEL] || '').trim(),
      posPrin: String(row[EV.POSPRIN] || '').trim(),
      posSec: String(row[EV.POSSEC] || '').trim(),
      pie: String(row[EV.PIE] || '').trim(),
      tor1: String(row[EV.TOR1] || '').trim(),
      tor2: String(row[EV.TOR2] || '').trim(),
      notaTec: String(row[EV.NOTATEC] || '').trim(),
      notaFis: String(row[EV.NOTAFIS] || '').trim(),
      notaAct: String(row[EV.NOTAACT] || '').trim(),
      promedio: String(row[EV.PROM] || '').trim(),
      comentario: String(row[EV.COMENT] || '').trim()
    });
  }
  jug.sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
  var opciones = {
    nivel: afEvalOpc_(h.sh, h.hdr, EV.NIVEL, data),
    subnivel: afEvalOpc_(h.sh, h.hdr, EV.SUBNIVEL, data),
    posPrin: afEvalOpc_(h.sh, h.hdr, EV.POSPRIN, data),
    posSec: afEvalOpc_(h.sh, h.hdr, EV.POSSEC, data),
    pie: afEvalOpc_(h.sh, h.hdr, EV.PIE, data),
    tor1: afEvalOpc_(h.sh, h.hdr, EV.TOR1, data),
    tor2: afEvalOpc_(h.sh, h.hdr, EV.TOR2, data)
  };
  return { ok: true, opciones: opciones, jugadores: jug };
}

function afEvalProm_(a, b, c) {
  var arr = [a, b, c].map(function (x) { return parseFloat(String(x).replace(',', '.')); })
                     .filter(function (x) { return !isNaN(x); });
  if (!arr.length) return '';
  var m = arr.reduce(function (s, x) { return s + x; }, 0) / arr.length;
  m = Math.round(m * 10) / 10;
  if (m < 1) m = 1; if (m > 7) m = 7;
  return m;
}

function afEvalSet_(sh, row1, col1, val) {
  var cell = sh.getRange(row1, col1);
  try { cell.setValue(val); }
  catch (e) {
    var dv = cell.getDataValidation();
    cell.setDataValidation(null);
    SpreadsheetApp.flush();
    cell.setValue(val);
    if (dv) cell.setDataValidation(dv);
  }
}

function afEvalGuardar_(body) {
  var h = afEvalHoja_();
  if (!h) return { error: 'No encontré la pestaña de evaluaciones' };
  var data = h.data, sh = h.sh, objetivo = afNormRut_(body.rut), fila = -1;
  for (var r = h.hdr + 1; r < data.length; r++) {
    if (afNormRut_(data[r][EV.RUT]) === objetivo) { fila = r + 1; break; }  // 1-based
  }
  if (fila < 0) return { error: 'No encontré al jugador (RUT ' + body.rut + ')' };

  var prom = afEvalProm_(body.notaTec, body.notaFis, body.notaAct);
  var sets = [
    [EV.NIVEL, body.nivel], [EV.SUBNIVEL, body.subnivel],
    [EV.POSPRIN, body.posPrin], [EV.POSSEC, body.posSec], [EV.PIE, body.pie],
    [EV.TOR1, body.tor1], [EV.TOR2, body.tor2],
    [EV.NOTATEC, body.notaTec], [EV.NOTAFIS, body.notaFis], [EV.NOTAACT, body.notaAct],
    [EV.PROM, prom], [EV.COMENT, body.comentario]
  ];
  for (var i = 0; i < sets.length; i++) {
    var col = sets[i][0], val = sets[i][1];
    if (val === undefined) continue;                 // no enviado -> no tocar
    afEvalSet_(sh, fila, col + 1, (val == null ? '' : val));
  }
  try { sbSyncEvaluacion_(body); } catch(e){}
  return { ok: true, promedio: prom };
}

/* ═══════════════════════════════════════════════════════════════════════
   SYNC A SUPABASE — Fase Puente
   ═══════════════════════════════════════════════════════════════════════
   Replica cada escritura a Supabase (PostgreSQL) para que la app nueva
   (Next.js) tenga datos actualizados. Si falla, no afecta Sheets.
   ═════════════════════════════════════════════════════════════════════ */

// ── CONFIGURACIÓN ──
// IMPORTANTE: reemplazar estos valores antes de desplegar
var SB_URL = 'https://TU-PROYECTO.supabase.co';
var SB_KEY = 'TU_SERVICE_ROLE_KEY_AQUI';

// ── Helpers genéricos ──

function sbFetch_(method, path, payload) {
  var opts = {
    method: method,
    headers: {
      'apikey': SB_KEY,
      'Authorization': 'Bearer ' + SB_KEY,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation'
    },
    muteHttpExceptions: true
  };
  if (payload) opts.payload = JSON.stringify(payload);
  return UrlFetchApp.fetch(SB_URL + path, opts);
}

function sbGet_(path) {
  var r = sbFetch_('get', path, null);
  if (r.getResponseCode() >= 300) return null;
  return JSON.parse(r.getContentText());
}

function sbPost_(path, payload) {
  return sbFetch_('post', path, payload);
}

function sbUpsert_(table, payload) {
  var opts = {
    method: 'post',
    headers: {
      'apikey': SB_KEY,
      'Authorization': 'Bearer ' + SB_KEY,
      'Content-Type': 'application/json',
      'Prefer': 'resolution=merge-duplicates,return=representation'
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };
  return UrlFetchApp.fetch(SB_URL + '/rest/v1/' + table, opts);
}

// ── Cache en memoria (dura solo durante la ejecución) ──
var SB_CACHE_ = {};

function sbJugadorIdPorRut_(rut) {
  var norm = afNormRut_(rut);
  if (!norm) return null;
  if (SB_CACHE_['j_' + norm]) return SB_CACHE_['j_' + norm];
  var arr = sbGet_('/rest/v1/jugadores?rut=eq.' + encodeURIComponent(rut.trim()) + '&select=id');
  if (!arr || !arr.length) {
    arr = sbGet_('/rest/v1/jugadores?rut=eq.' + encodeURIComponent(norm) + '&select=id');
  }
  if (arr && arr.length) { SB_CACHE_['j_' + norm] = arr[0].id; return arr[0].id; }
  return null;
}

function sbSedeId_(nombre) {
  var k = 's_' + afNorm_(nombre);
  if (SB_CACHE_[k]) return SB_CACHE_[k];
  var arr = sbGet_('/rest/v1/sedes?nombre=ilike.' + encodeURIComponent('%' + nombre.trim() + '%') + '&select=id&limit=1');
  if (arr && arr.length) { SB_CACHE_[k] = arr[0].id; return arr[0].id; }
  return null;
}

function sbCategoriaId_(nombre, sedeId) {
  var k = 'c_' + afNorm_(nombre) + '_' + (sedeId || '');
  if (SB_CACHE_[k]) return SB_CACHE_[k];
  var q = '/rest/v1/categorias?nombre=ilike.' + encodeURIComponent('%' + nombre.trim() + '%') + '&select=id';
  if (sedeId) q += '&sede_id=eq.' + sedeId;
  q += '&limit=1';
  var arr = sbGet_(q);
  if (arr && arr.length) { SB_CACHE_[k] = arr[0].id; return arr[0].id; }
  return null;
}

function sbEntrenadorIdPorNombre_(nombre) {
  if (!nombre) return null;
  var k = 'e_' + afNorm_(nombre);
  if (SB_CACHE_[k]) return SB_CACHE_[k];
  var arr = sbGet_('/rest/v1/entrenadores?nombre=ilike.' + encodeURIComponent('%' + nombre.trim() + '%') + '&select=id&limit=1');
  if (arr && arr.length) { SB_CACHE_[k] = arr[0].id; return arr[0].id; }
  return null;
}

function sbSesionId_(fecha, categoriaId, sedeId) {
  if (!fecha || !categoriaId) return null;
  var arr = sbGet_('/rest/v1/sesiones_entrenamiento?fecha=eq.' + fecha + '&categoria_id=eq.' + categoriaId + '&select=id&limit=1');
  if (arr && arr.length) return arr[0].id;
  var payload = { fecha: fecha, categoria_id: categoriaId };
  if (sedeId) payload.sede_id = sedeId;
  var r = sbUpsert_('sesiones_entrenamiento', payload);
  if (r.getResponseCode() < 300) {
    var created = JSON.parse(r.getContentText());
    if (created && created.length) return created[0].id;
  }
  return null;
}

function sbFechaISO_(fechaTxt) {
  var k = afFechaKey_(fechaTxt);
  if (k) return k;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(fechaTxt))) return fechaTxt;
  return null;
}

// ═══════════════════════════════════════════════════════
// SYNC 1: ASISTENCIA
// ═══════════════════════════════════════════════════════

function sbSyncAsistencia_(sede, cat, fecha, marcas) {
  try {
    var sedeId = sbSedeId_(sede);
    var catId = sbCategoriaId_(cat, sedeId);
    if (!catId) return;

    var fechaISO = sbFechaISO_(fecha);
    if (!fechaISO) return;

    var sesionId = sbSesionId_(fechaISO, catId, sedeId);
    if (!sesionId) return;

    var planillaId = afBuscarPlanilla_(sede, cat);
    if (!planillaId) return;

    var sh = SpreadsheetApp.openById(planillaId).getSheetByName('ASISTENCIA');
    if (!sh) return;
    var data = sh.getDataRange().getValues();
    var L = afHdrLayout_(data);
    if (L.hdr < 0 || L.cRut < 0) return;

    var filaRut = {};
    for (var r = L.hdr + 1; r < data.length; r++) {
      var rut = String(data[r][L.cRut] || '').trim();
      if (rut) filaRut[r + 1] = rut;
    }

    var upserts = [];
    for (var i = 0; i < marcas.length; i++) {
      var mk = String(marcas[i].marca || '').trim().toUpperCase();
      if (['OK','F','J','L'].indexOf(mk) < 0) continue;
      var rut = filaRut[parseInt(marcas[i].row, 10)];
      if (!rut) continue;
      var jugadorId = sbJugadorIdPorRut_(rut);
      if (!jugadorId) continue;
      upserts.push({ sesion_id: sesionId, jugador_id: jugadorId, marca: mk });
    }

    for (var b = 0; b < upserts.length; b += 50) {
      sbUpsert_('asistencia', upserts.slice(b, b + 50));
    }
  } catch (e) {
    Logger.log('sbSyncAsistencia_ error: ' + e.toString());
  }
}

// ═══════════════════════════════════════════════════════
// SYNC 2: REPORTE DE ENTRENAMIENTO
// ═══════════════════════════════════════════════════════

function sbSyncReporte_(body) {
  try {
    var sedeId = sbSedeId_(body.sede);
    var catId = sbCategoriaId_(body.cat, sedeId);
    if (!catId) return;

    var fechaISO = sbFechaISO_(body.fecha);
    if (!fechaISO) return;

    var sesionId = sbSesionId_(fechaISO, catId, sedeId);
    if (!sesionId) return;

    var updates = {
      horario: body.horario || null,
      balones: body.balones ? parseInt(body.balones, 10) : null,
      en_cancha: body.enCancha ? parseInt(body.enCancha, 10) : null,
      observacion: body.observacion || null,
      entrenador_nombre: body.entrenador || null
    };
    if (sedeId) updates.sede_id = sedeId;

    if (body.noEnListaJugadores) {
      try {
        var arr = (typeof body.noEnListaJugadores === 'string') ? JSON.parse(body.noEnListaJugadores) : body.noEnListaJugadores;
        updates.jugadores_no_inscritos = arr || [];
      } catch (e2) { updates.jugadores_no_inscritos = []; }
    }

    sbFetch_('patch', '/rest/v1/sesiones_entrenamiento?id=eq.' + sesionId, updates);
  } catch (e) {
    Logger.log('sbSyncReporte_ error: ' + e.toString());
  }
}

// ═══════════════════════════════════════════════════════
// SYNC 3: OBSERVACIÓN DEL ENTRENADOR
// ═══════════════════════════════════════════════════════

function sbSyncObservacion_(body) {
  try {
    if (!body.rut || !body.obs) return;
    var jugadorId = sbJugadorIdPorRut_(body.rut);
    if (!jugadorId) return;

    var entrenadorId = sbEntrenadorIdPorNombre_(body.entrenador);
    if (!entrenadorId) return;

    var tipo = 'OTRO';
    var obsUpper = body.obs.toUpperCase();
    if (obsUpper.indexOf('DESACTIV') >= 0) tipo = 'DESACTIVAR';
    else if (obsUpper.indexOf('LESION') >= 0 || obsUpper.indexOf('LESIÓN') >= 0) tipo = 'LESION';
    else if (obsUpper.indexOf('CAMBIO') >= 0 && obsUpper.indexOf('CATEG') >= 0) tipo = 'CAMBIO_CATEGORIA';

    sbPost_('/rest/v1/observaciones', {
      jugador_id: jugadorId,
      entrenador_id: entrenadorId,
      tipo: tipo,
      texto: body.obs
    });
  } catch (e) {
    Logger.log('sbSyncObservacion_ error: ' + e.toString());
  }
}

// ═══════════════════════════════════════════════════════
// SYNC 4: JUSTIFICACIÓN
// ═══════════════════════════════════════════════════════

function sbSyncJustificacion_(fecha, rut, motivo) {
  try {
    if (!rut || !motivo) return;
    var jugadorId = sbJugadorIdPorRut_(rut);
    if (!jugadorId) return;

    var fechaISO = sbFechaISO_(fecha);
    if (!fechaISO) return;

    sbPost_('/rest/v1/justificaciones', {
      jugador_id: jugadorId,
      fecha: fechaISO,
      motivo: motivo,
      informado_entrenador: true,
      reportado_por: 'ENTRENADOR'
    });
  } catch (e) {
    Logger.log('sbSyncJustificacion_ error: ' + e.toString());
  }
}

// ═══════════════════════════════════════════════════════
// SYNC 5: EVALUACIONES TÉCNICAS
// ═══════════════════════════════════════════════════════

function sbSyncEvaluacion_(body) {
  try {
    if (!body.rut) return;
    var jugadorId = sbJugadorIdPorRut_(body.rut);
    if (!jugadorId) return;

    var now = new Date();
    var anio = now.getFullYear();
    var semestre = (now.getMonth() < 6) ? 1 : 2;

    var row = {
      jugador_id: jugadorId,
      semestre: semestre,
      anio: anio
    };
    if (body.notaTec !== undefined && body.notaTec !== '') row.nota_tecnica = parseFloat(body.notaTec);
    if (body.notaFis !== undefined && body.notaFis !== '') row.nota_fisica = parseFloat(body.notaFis);
    if (body.notaAct !== undefined && body.notaAct !== '') row.nota_actitudinal = parseFloat(body.notaAct);
    if (body.comentario !== undefined) row.comentario = body.comentario;

    var notas = [row.nota_tecnica, row.nota_fisica, row.nota_actitudinal].filter(function(n){ return n != null && !isNaN(n); });
    if (notas.length) row.promedio = Math.round(notas.reduce(function(a,b){ return a+b; }, 0) / notas.length * 10) / 10;

    sbUpsert_('evaluaciones', row);
  } catch (e) {
    Logger.log('sbSyncEvaluacion_ error: ' + e.toString());
  }
}

/* ═══════════════════════════════════════════════════════════════════════
   CORREO "TU JUGADOR ASISTIÓ" — solo jugadores PRO
   ═══════════════════════════════════════════════════════════════════════
   1) afGuardar_ → apEncolar_: deja en cola (Script Properties) los RUT marcados OK
      de esa sesión (fecha + sede + categoría). Si el entrenador cambia OK → F/J/L
      antes del envío, el jugador sale de la cola.
   2) Trigger cada 10 min → apEnviarCorreosAsistencia: cuando la sesión lleva
      AP_ESPERA_MIN minutos sin cambios, envía 1 correo por jugador y sesión,
      SOLO si en DATA FUTBOL (pestaña Base) su Tipo (col K) está en AP_TIPOS (hoy solo PRO).
      Destinatario: Mail Ap. (col AA); si está vacío, Mail Jugador (col W).
   3) Cada envío queda registrado en la pestaña AP_LOG_HOJA de la planilla de
      respuestas de formularios (JUSTIF_ID).
   Puesta en marcha (UNA vez, a mano, desde el editor):
      - apCorreoPrueba()                  → manda un ejemplo a informacion@
      - crearTriggerCorreosAsistencia()   → activa el envío automático
   Para apagarlo: AP_ACTIVO = false (y re-desplegar) o borrar el trigger.
   Las planillas sin RUT (layout femenino) no participan.
   ═════════════════════════════════════════════════════════════════════ */
var AP_ACTIVO      = true;
var AP_DF_ID       = '196dXsAPdaJIQEnBV5ieI51kaGfWzhCxHCZJULN6np7M';  // DATA FUTBOL A.F 2026
var AP_DF_HOJA     = 'Base';
var AP_LOG_HOJA    = 'CORREOS ASISTENCIA PRO';
var AP_ESPERA_MIN  = 10;   // minutos sin cambios en la sesión antes de enviar (margen para corregir)
var AP_MAX_DIAS    = 2;    // no se envía por entrenamientos de hace más de N días
var AP_TIPOS       = { 'PRO': 1 };   // Tipos (col K de Base) que reciben el correo (PROY pendiente: revisar RUT en planilla Proyección)
var AP_DIAS_SEM    = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
// Logo AF (blanco, fondo transparente, 105x144 px) incrustado en el correo como imagen inline (cid:aflogo)
var AP_LOGO_B64    = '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';
var AP_MESES       = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
                      'septiembre', 'octubre', 'noviembre', 'diciembre'];

function apLogo_() {
  return { aflogo: Utilities.newBlob(Utilities.base64Decode(AP_LOGO_B64), 'image/png', 'logo-af.png') };
}

/* Fecha clave (YYYY-MM-DD) de hace N días */
function apLimiteKey_() {
  return afFechaKey_(new Date(Date.now() - AP_MAX_DIAS * 86400000));
}

/* Llamado desde afGuardar_ con la data LEÍDA ANTES de escribir (mismas filas). */
function apEncolar_(body, data) {
  if (!AP_ACTIVO) return;
  var L = afHdrLayout_(data);
  if (L.hdr < 0 || L.cRut < 0) return;                 // sin columna RUT: no aplica
  var fk = afFechaKey_(body.fecha);
  if (!fk || fk < apLimiteKey_()) return;

  var cambios = {}, hay = false, marcas = body.marcas || [];
  for (var i = 0; i < marcas.length; i++) {
    var r = parseInt(marcas[i].row, 10) - 1;           // índice 0-based en data
    if (isNaN(r) || r <= L.hdr || r >= data.length) continue;
    var rut = afNormRut_(data[r][L.cRut]);
    if (!rut) continue;
    var mk = String(marcas[i].marca || '').trim().toUpperCase();
    cambios[rut] = (mk === 'OK') ? (String(data[r][L.cNom] || '').trim() || rut) : null;
    hay = true;
  }
  if (!hay) return;

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var props = PropertiesService.getScriptProperties();
    var key = 'APQ|' + fk + '|' + String(body.sede || '').trim() + '|' + String(body.cat || '').trim();
    var q = JSON.parse(props.getProperty(key) || '{"t":0,"j":{}}');
    for (var k in cambios) {
      if (cambios[k]) q.j[k] = cambios[k]; else delete q.j[k];
    }
    q.t = Date.now();
    props.setProperty(key, JSON.stringify(q));
  } finally {
    lock.releaseLock();
  }
}

/* Lee la Base de DATA FUTBOL → { rutNorm: {nombre, tipo, apoderado, correos[]} } */
function apLeerBase_() {
  var sh = SpreadsheetApp.openById(AP_DF_ID).getSheetByName(AP_DF_HOJA);
  if (!sh) throw new Error('No encontré la pestaña ' + AP_DF_HOJA + ' en DATA FUTBOL');
  var data = sh.getRange(1, 1, sh.getLastRow(), Math.min(sh.getLastColumn(), 30)).getValues();
  var hdr = 0;
  for (var i = 0; i < Math.min(data.length, 12); i++) {
    if (String(data[i][0]).trim().toUpperCase() === 'RUT') { hdr = i; break; }
  }
  var map = {};
  for (var r = hdr + 1; r < data.length; r++) {
    var rut = afNormRut_(data[r][0]);
    if (!rut) continue;
    var correos = apCorreos_(data[r][26]);             // AA = Mail Ap.
    if (!correos.length) correos = apCorreos_(data[r][22]);   // W = Mail Jugador
    map[rut] = {
      nombre: String(data[r][1] || '').trim(),         // B
      tipo: String(data[r][10] || '').trim().toUpperCase(),   // K
      apoderado: String(data[r][24] || '').trim(),     // Y = Nombre Apoderado
      correos: correos
    };
  }
  return map;
}

/* Extrae correos válidos de una celda (puede traer varios separados por , ; / o espacios) */
function apCorreos_(v) {
  var m = String(v || '').toLowerCase().match(/[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}/g);
  if (!m) return [];
  var out = [];
  m.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
  return out;
}

function apEsc_(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* "martes 9 de diciembre" */
function apFechaLarga_(fk) {
  var p = fk.split('-');
  var d = new Date(+p[0], +p[1] - 1, +p[2]);
  return AP_DIAS_SEM[d.getDay()] + ' ' + d.getDate() + ' de ' + AP_MESES[d.getMonth()];
}

/* Nombre propio: "JUAN PÉREZ" → "Juan Pérez" */
function apTitulo_(s) {
  return String(s || '').toLowerCase().replace(/(^|[\s\-])(\S)/g, function (m, a, b) { return a + b.toUpperCase(); });
}

function apGrupo_(sede, cat) {
  sede = String(sede || '').trim(); cat = String(cat || '').trim();
  if (!sede) return cat;
  if (!cat || sede.toUpperCase() === cat.toUpperCase()) return sede;
  return cat + ' · ' + sede;
}

function apArmarCorreo_(jugador, apoderado, fk, sede, cat) {
  var jug = apTitulo_(jugador);
  var saludo = apoderado ? ('Hola ' + apTitulo_(apoderado.split(/\s+/)[0]) + ',') : 'Hola,';
  var fecha = apFechaLarga_(fk);
  var grupo = apGrupo_(sede, cat);
  var asunto = '✅ ' + jug + ' asistió al entrenamiento (' + fk.split('-').reverse().join('-') + ')';
  var html =
    '<div style="background:#f4f4f6;padding:24px 12px;font-family:Arial,Helvetica,sans-serif">' +
      '<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e6e6ea">' +
        '<div style="background:#0f0f12;padding:16px 24px;border-bottom:4px solid #ff2e93">' +
          '<table role="presentation" style="border-collapse:collapse"><tr>' +
            '<td style="padding:0 14px 0 0;vertical-align:middle"><img src="cid:aflogo" width="53" height="72" alt="Acción Fútbol" style="display:block;border:0"></td>' +
            '<td style="vertical-align:middle">' +
              '<div style="color:#ff2e93;font-weight:bold;font-size:20px;letter-spacing:1px">ACCIÓN FÚTBOL</div>' +
              '<div style="color:#bdbdc4;font-size:12px;margin-top:2px">Registro de asistencia</div>' +
            '</td>' +
          '</tr></table>' +
        '</div>' +
        '<div style="padding:24px;color:#1c1c1e;font-size:15px;line-height:1.55">' +
          '<p style="margin:0 0 14px">' + apEsc_(saludo) + '</p>' +
          '<p style="margin:0 0 18px">Te confirmamos que <b>' + apEsc_(jug) + '</b> asistió al entrenamiento del <b>' + apEsc_(fecha) + '</b>.</p>' +
          '<table style="border-collapse:collapse;font-size:14px;margin:0 0 18px">' +
            '<tr><td style="padding:4px 14px 4px 0;color:#77777f">Jugador</td><td style="padding:4px 0"><b>' + apEsc_(jug) + '</b></td></tr>' +
            '<tr><td style="padding:4px 14px 4px 0;color:#77777f">Grupo</td><td style="padding:4px 0">' + apEsc_(grupo) + '</td></tr>' +
            '<tr><td style="padding:4px 14px 4px 0;color:#77777f">Asistencia</td><td style="padding:4px 0;color:#1f9d5b"><b>✔ Presente</b></td></tr>' +
          '</table>' +
          '<p style="margin:0">¡Gracias por el compromiso! Nos vemos en el próximo entrenamiento.</p>' +
          '<p style="margin:18px 0 0;color:#c70f6e;font-weight:bold">Equipo Acción Fútbol</p>' +
        '</div>' +
        '<div style="padding:12px 24px;background:#fafafb;color:#9a9aa2;font-size:11px;border-top:1px solid #eee">' +
          'Correo automático enviado cuando el entrenador registra la asistencia.' +
        '</div>' +
      '</div>' +
    '</div>';
  var texto = saludo + '\n\nTe confirmamos que ' + jug + ' asistió al entrenamiento del ' + fecha +
              ' (' + grupo + ').\n\n¡Gracias por el compromiso!\nEquipo Acción Fútbol';
  return { asunto: asunto, html: html, texto: texto };
}

/* Pestaña de registro (se crea sola) */
function apHojaLog_() {
  var ss = SpreadsheetApp.openById(JUSTIF_ID);
  var sh = ss.getSheetByName(AP_LOG_HOJA);
  if (!sh) {
    sh = ss.insertSheet(AP_LOG_HOJA);
    sh.appendRow(['ENVIADO EL', 'FECHA ENTRENAMIENTO', 'SEDE', 'CATEGORÍA', 'RUT', 'JUGADOR', 'CORREO', 'RESULTADO']);
    sh.setFrozenRows(1);
  }
  return sh;
}

/* TRIGGER (cada 10 min): procesa la cola y envía los correos. */
function apEnviarCorreosAsistencia() {
  if (!AP_ACTIVO) return;
  var inicio = Date.now();
  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();

  // 1) Foto de la cola (lock corto para no bloquear los guardados de asistencia)
  if (!lock.tryLock(20000)) return;
  var todo;
  try { todo = props.getProperties(); } finally { lock.releaseLock(); }

  var hoyK = afFechaKey_(new Date()), limK = apLimiteKey_();
  var listas = [], borrar = [];
  for (var key in todo) {
    var p = key.split('|');
    if (p[0] === 'APS' && p[1] < limK) { borrar.push(key); continue; }   // registro de enviados viejo
    if (p[0] !== 'APQ') continue;
    if (p[1] < limK) { borrar.push(key); continue; }                    // sesión muy antigua
    if (p[1] > hoyK) continue;                                           // fecha futura: esperar
    var q; try { q = JSON.parse(todo[key]); } catch (e) { borrar.push(key); continue; }
    if (Date.now() - (q.t || 0) < AP_ESPERA_MIN * 60000) continue;      // aún la están editando
    listas.push({ key: key, fk: p[1], sede: p[2], cat: p.slice(3).join('|'), q: q });
  }

  var base = null, cuota = MailApp.getRemainingDailyQuota(), log = [], resultados = [];
  var ahora = new Date();
  for (var i = 0; i < listas.length; i++) {
    var s = listas[i];
    var sKey = 'APS|' + s.key.substring(4);
    var hechos = {};
    try { (JSON.parse(todo[sKey] || '[]')).forEach(function (x) { hechos[x] = 1; }); } catch (e) {}
    var completa = true;
    for (var rut in s.q.j) {
      if (hechos[rut]) continue;
      if (Date.now() - inicio > 4.5 * 60000 || cuota <= 0) { completa = false; break; }
      if (!base) base = apLeerBase_();
      var info = base[rut];
      if (!info || !AP_TIPOS[info.tipo]) { hechos[rut] = 1; continue; }   // tipo no habilitado: no se envía
      var nombre = info.nombre || s.q.j[rut];
      if (!info.correos.length) {
        hechos[rut] = 1;
        log.push([ahora, s.fk, s.sede, s.cat, rut, nombre, '', 'SIN CORREO EN BASE']);
        continue;
      }
      var c = apArmarCorreo_(nombre, info.apoderado, s.fk, s.sede, s.cat);
      var res = 'ENVIADO';
      try {
        MailApp.sendEmail({ to: info.correos.join(','), subject: c.asunto, htmlBody: c.html, body: c.texto, name: 'Acción Fútbol', inlineImages: apLogo_() });
        cuota -= info.correos.length;
      } catch (e) {
        res = 'ERROR: ' + e.message;
      }
      hechos[rut] = 1;
      log.push([ahora, s.fk, s.sede, s.cat, rut, nombre, info.correos.join(', '), res]);
    }
    resultados.push({ s: s, sKey: sKey, hechos: Object.keys(hechos), completa: completa });
    if (!completa) break;
  }

  // 2) Guardar progreso (lock corto). La cola se borra solo si nadie la modificó mientras se enviaba.
  lock.waitLock(20000);
  try {
    resultados.forEach(function (r) {
      props.setProperty(r.sKey, JSON.stringify(r.hechos));
      if (r.completa) {
        var actual = props.getProperty(r.s.key);
        if (actual) { try { if (JSON.parse(actual).t === r.s.q.t) props.deleteProperty(r.s.key); } catch (e) {} }
      }
    });
    borrar.forEach(function (k) { props.deleteProperty(k); });
  } finally {
    lock.releaseLock();
  }

  if (log.length) {
    var sh = apHojaLog_();
    sh.getRange(sh.getLastRow() + 1, 1, log.length, log[0].length).setValues(log);
  }
}

/* Activa el envío automático (ejecutar UNA vez a mano, logueado como informacion@). */
function crearTriggerCorreosAsistencia() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'apEnviarCorreosAsistencia') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('apEnviarCorreosAsistencia').timeBased().everyMinutes(10).create();
  Logger.log('Trigger creado. Cuota de correos disponible hoy: ' + MailApp.getRemainingDailyQuota());
}

/* Manda un correo de EJEMPLO a informacion@ para ver cómo se ve (no toca la cola). */
function apCorreoPrueba() {
  var c = apArmarCorreo_('JUAN PÉREZ GONZÁLEZ', 'MARÍA GONZÁLEZ', afFechaKey_(new Date()), 'LAS CONDES', 'S16');
  MailApp.sendEmail({ to: 'informacion@accionfutbol.cl', subject: '[PRUEBA] ' + c.asunto, htmlBody: c.html, body: c.texto, name: 'Acción Fútbol', inlineImages: apLogo_() });
  Logger.log('Prueba enviada. Cuota restante hoy: ' + MailApp.getRemainingDailyQuota());
}

/* Diagnóstico: muestra en el registro lo que hay en cola. */
function apVerCola() {
  var all = PropertiesService.getScriptProperties().getProperties();
  Object.keys(all).sort().forEach(function (k) {
    if (k.indexOf('APQ|') === 0 || k.indexOf('APS|') === 0) Logger.log(k + ' → ' + all[k]);
  });
}

/* ═══════════ CHECK-IN CON QR (QR fijo impreso en la entrada de cada sede) ═══════════
   El jugador escanea el QR → jugadoraccionfutbol.cl/checkin.html?sede=XXX&k=CLAVE → escribe su
   RUT → ve su nombre → presiona que asistió y queda OK. SIN iniciar sesión.
   Acciones públicas (POST), protegidas por la clave secreta de la sede que va en el QR:
     {action:'qrrut',    sede, k, rut}         → {ok, nombre, listas:[{id,sede,cat,ok}]}
                                                 {noEsta:true, registrado} si no está en ninguna lista de la sede
     {action:'qrmarcar', sede, k, rut, lista}  → {ok, nombre, sede, cat, hora} | {ok, ya:true}
     {action:'qrnuevo',  sede, k, rut, nombre, apellido1, apellido2, telJug, ano, apoderado, telApo}
                                               → {ok} (queda en JUGADORES NO INSCRITOS) | {ok, ya:true}
   Hacia afuera solo sale el nombre del RUT consultado: nunca la lista, teléfonos ni marcas J/L.
   Si la planilla no tiene bien el RUT, se busca el nombre en DATA FUTBOL y se cruza por nombre (único).
   Solo escribe OK, solo en la columna de HOY, y usa afGuardar_ (mismo efecto que el entrenador:
   borra L futuras, correo PRO, sync). Deja la nota "Check-in QR HH:mm" en la celda.
   Las claves las pide el entrenador (con sesión) desde qr-checkin.html: ?action=qrclaves&sedes=A|B.
   Si un QR se filtra: ejecutar ciCambiarClaves() en el editor y volver a imprimir los afiches. */
var CI_PROP = 'CI_QR_SECRETO';
var CI_TTL  = 21600;   // 6 h de caché del índice de RUT por sede
var CI_VIEJO = 120;    // si un RUT no aparece, el índice se rehace solo si tiene más de 2 min

/* Clave de una sede (HMAC del secreto del proyecto). crear=true solo desde acciones con sesión. */
function ciClave_(sede, crear) {
  var s = afNorm_(sede);
  if (!s) return '';
  var props = PropertiesService.getScriptProperties();
  var sec = props.getProperty(CI_PROP);
  if (!sec) {
    if (!crear) return '';
    sec = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty(CI_PROP, sec);
  }
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, sec)).replace(/[^A-Za-z0-9]/g, '').substring(0, 12);
}

/* Entrenador (con sesión): claves para armar los afiches */
function ciClaves_(sedes) {
  var out = {};
  String(sedes || '').split('|').forEach(function (s) { s = s.trim(); if (s) out[s] = ciClave_(s, true); });
  return { ok: true, claves: out };
}

/* A MANO desde el editor: invalida todos los QR impresos (hay que reimprimir los afiches). */
function ciCambiarClaves() {
  PropertiesService.getScriptProperties().deleteProperty(CI_PROP);
  Logger.log('Claves anuladas. Abre qr-checkin.html e imprime los afiches nuevos.');
}

/* Entrada de las acciones públicas del QR */
function ciPublico_(body) {
  var clave = ciClave_(body.sede, false);
  if (!clave || String(body.k || '') !== clave) return { error: 'Este código QR ya no es válido. Avisa a tu entrenador.' };
  var rut = ciDoc_(body.rut);
  if (!rut) return { error: 'Escribe tu RUT completo, con dígito verificador.' };
  var b = ciBuscar_(body.sede, rut);
  if (body.action === 'qrnuevo') return b.listas.length ? { error: 'Ya estás en la lista. Escanea el QR de nuevo y escribe tu RUT.' } : ciNuevo_(body, rut);
  if (!b.listas.length) return { error: 'No te encuentras en la lista de asistencia de ' + body.sede + '.', noEsta: true, registrado: ciRegistradoSeguro_(rut) };
  if (body.action === 'qrrut') return ciVerRut_(b, rut);
  if (body.action === 'qrmarcar') {
    for (var i = 0; i < b.listas.length; i++) {
      if (b.listas[i].sede + '||' + b.listas[i].cat === body.lista) return ciMarcar_(b.listas[i], rut, b.nombre);
    }
    return { error: 'No estás en esa lista. Escanea el QR de nuevo.' };
  }
  return { error: 'action no reconocida' };
}

/* Listas de una sede: SOLO las que llevan esa sede en la LISTA MAESTRA (la maestra queda 10 min en caché) */
function ciListas_(sede) {
  var cache = CacheService.getScriptCache(), todas = null, hit = cache.get('CIMAESTRA');
  if (hit) { try { todas = JSON.parse(hit); } catch (e) {} }
  if (!todas) {
    todas = afLeerMaestra_().map(function (x) { return { sede: x.sede, cat: x.categoria, id: x.id }; });
    try { cache.put('CIMAESTRA', JSON.stringify(todas), 600); } catch (e) {}
  }
  var qs = afNorm_(sede);
  return todas.filter(function (x) { return afNorm_(x.sede).indexOf(qs) >= 0; });
}

function ciNombre_(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }

/* RUT o documento limpio: solo letras y números, sin ceros a la izquierda ('' si no parece documento) */
function ciDoc_(v) {
  var d = String(v || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^0+/, '');
  return d.replace(/\D/g, '').length >= 5 && d.length <= 15 ? d : '';
}

/* ¿RUT chileno con dígito verificador correcto? */
function ciRutOk_(d) {
  if (!/^\d{7,8}[0-9K]$/.test(d)) return false;
  var s = 0, m = 2;
  for (var i = d.length - 2; i >= 0; i--) { s += (+d.charAt(i)) * m; m = m === 7 ? 2 : m + 1; }
  var v = 11 - s % 11;
  return d.slice(-1) === (v === 11 ? '0' : v === 10 ? 'K' : String(v));
}

function ciPalabras_(s) {
  return String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(function (w) { return w.length > 1; });
}

/* Mismo nombre: todas las palabras del nombre más corto (mín. 2) están en el más largo */
function ciMismoNombre_(a, b) {
  var ta = ciPalabras_(a), tb = ciPalabras_(b);
  if (ta.length > tb.length) { var t = ta; ta = tb; tb = t; }
  return ta.length >= 2 && ta.every(function (w) { return tb.indexOf(w) >= 0; });
}

/* Índice (en caché) de una sede: {t, l:[lista], r:{rut:{n:nombre, l:[li]}}, n:[[li, nombre]] = filas sin RUT correcto} */
function ciIndice_(sede, maxSeg) {
  var cache = CacheService.getScriptCache(), key = 'CI2|' + afNorm_(sede);
  var leer = function () {
    try { var x = JSON.parse(cache.get(key)); return x && Date.now() - x.t < maxSeg * 1000 ? x : null; } catch (e) { return null; }
  };
  var idx = leer();
  if (idx) return idx;
  // Si llegan varios jugadores juntos, uno arma el índice y los demás lo esperan. Aviso en caché y no
  // LockService: ese candado lo usa la cola de correos PRO y no hay que retrasarla.
  for (var i = 0; i < 12 && cache.get(key + '|armando'); i++) {
    Utilities.sleep(1500);
    idx = leer();
    if (idx) return idx;
  }
  cache.put(key + '|armando', '1', 30);
  try {
    idx = { t: Date.now(), l: [], r: {}, n: [] };
    var completo = true;
    ciListas_(sede).forEach(function (x) {
      var li = idx.l.length;
      idx.l.push(x);
      try {
        var sh = SpreadsheetApp.openById(x.id).getSheetByName('ASISTENCIA');
        var data = sh.getRange(1, 1, sh.getLastRow(), 2).getValues();
        var L = afHdrLayout_(data);
        if (L.hdr < 0) { completo = false; return; }
        for (var r = L.hdr + 1; r < data.length; r++) {
          var nom = ciNombre_(data[r][L.cNom]);
          if (!nom || nom.charAt(0) === '#') continue;            // fila vacía o fórmula rota
          var doc = L.cRut >= 0 ? ciDoc_(data[r][L.cRut]) : '';
          if (doc) {
            var e = idx.r[doc] || (idx.r[doc] = { n: nom, l: [] });
            if (e.l.indexOf(li) < 0) e.l.push(li);
          }
          if (!ciRutOk_(doc)) idx.n.push([li, nom]);
        }
      } catch (e) { completo = false; }
    });
    // Si alguna planilla no abrió, el índice sirve solo un rato
    try { cache.put(key, JSON.stringify(idx), completo ? CI_TTL : 60); } catch (e) {}
    return idx;
  } finally { cache.remove(key + '|armando'); }
}

/* Nombre en DATA FUTBOL de un RUT ('' si no está) */
function ciNombreDF_(rut) {
  var cache = CacheService.getScriptCache(), hit = cache.get('CIN2|' + rut);
  if (hit) return hit === '-' ? '' : hit;
  var nom = '';
  try {
    var base = apLeerBase_();
    for (var k in base) if (ciDoc_(k) === rut) { nom = ciNombre_(base[k].nombre); break; }
  } catch (e) { return ''; }
  cache.put('CIN2|' + rut, nom || '-', nom ? CI_TTL : 600);
  return nom;
}

/* Listas de la sede donde está el RUT: {nombre, listas:[{sede,cat,id}]} */
function ciBuscar_(sede, rut) {
  var res = ciEnIndice_(ciIndice_(sede, CI_TTL), rut);
  return res.listas.length ? res : ciEnIndice_(ciIndice_(sede, CI_VIEJO), rut);   // ¿jugador recién agregado?
}
function ciEnIndice_(idx, rut) {
  var e = idx.r[rut], lis = e ? e.l.slice() : [], nombre = e ? e.n : '';
  if (idx.n.length) {
    if (!nombre && ciRutOk_(rut)) nombre = ciNombreDF_(rut);
    if (nombre) {
      var veces = {};
      idx.n.forEach(function (x) { if (ciMismoNombre_(nombre, x[1])) veces[x[0]] = (veces[x[0]] || 0) + 1; });
      for (var li in veces) if (veces[li] === 1 && lis.indexOf(+li) < 0) lis.push(+li);
    }
  }
  return { nombre: nombre, listas: lis.map(function (i) { return idx.l[i]; }) };
}

/* Abre la lista y ubica la columna de HOY y la fila del jugador (siempre en la planilla fresca) */
function ciAbrir_(x, rut, nombre) {
  var sh = SpreadsheetApp.openById(x.id).getSheetByName('ASISTENCIA');
  if (!sh) return null;
  var data = sh.getDataRange().getValues();
  var L = afHdrLayout_(data);
  if (L.hdr < 0) return null;
  var hoy = afFechaKey_(new Date());
  var col = afColumnaFecha_(data[L.hdr], hoy);
  if (col < 0) return { sinFecha: true };
  var fila = -1, porNombre = [];
  for (var r = L.hdr + 1; r < data.length; r++) {
    var nom = ciNombre_(data[r][L.cNom]);
    if (!nom || nom.charAt(0) === '#') continue;
    var doc = L.cRut >= 0 ? ciDoc_(data[r][L.cRut]) : '';
    if (doc === rut) { fila = r; break; }
    if (!ciRutOk_(doc) && ciMismoNombre_(nombre, nom)) porNombre.push(r);
  }
  if (fila < 0 && porNombre.length === 1) fila = porNombre[0];
  if (fila < 0) return null;
  return { sh: sh, hoy: hoy, col: col, fila: fila, nombre: ciNombre_(data[fila][L.cNom]),
           marca: String(data[fila][col] || '').trim().toUpperCase() };
}

/* Nombre del jugador y sus listas que entrenan HOY */
function ciVerRut_(b, rut) {
  var nombre = '', listas = [], sinFecha = [];
  b.listas.forEach(function (x) {
    var t = ciAbrir_(x, rut, b.nombre);
    if (!t) return;
    if (t.sinFecha) { sinFecha.push(x.cat); return; }
    nombre = nombre || t.nombre;
    listas.push({ id: x.sede + '||' + x.cat, sede: x.sede, cat: x.cat, ok: t.marca === 'OK' });
  });
  if (listas.length) return { ok: true, nombre: nombre, listas: listas };
  if (sinFecha.length) return { error: 'Hoy no hay entrenamiento en tu categoría (' + sinFecha.join(', ') + '). Avisa a tu entrenador.', sinFecha: true };
  return { error: 'La lista cambió. Inténtalo de nuevo en unos minutos o avisa a tu entrenador.' };
}

function ciMarcar_(x, rut, nombre) {
  var t = ciAbrir_(x, rut, nombre);
  if (!t) return { error: 'La lista cambió. Inténtalo de nuevo en unos minutos o avisa a tu entrenador.' };
  if (t.sinFecha) return { error: 'Hoy no hay entrenamiento en ' + x.cat + '. Avisa a tu entrenador.' };
  var info = { ok: true, nombre: t.nombre, sede: x.sede, cat: x.cat };
  if (t.marca === 'OK') { info.ya = true; return info; }
  if (t.marca === 'L') return { error: 'Habla con tu entrenador para que te marque presente.' };

  var res = afGuardar_({ sede: x.sede, cat: x.cat, fecha: t.hoy, marcas: [{ row: t.fila + 1, marca: 'OK' }] });
  if (res.error) return { error: 'No se pudo guardar. Avisa a tu entrenador.' };
  info.hora = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HH:mm');
  try {
    var celda = t.sh.getRange(t.fila + 1, t.col + 1);
    var prev = String(celda.getNote() || '').replace(/\n?Check-in QR \d{1,2}:\d{2}/g, '').trim();
    celda.setNote((prev ? prev + '\n' : '') + 'Check-in QR ' + info.hora);
  } catch (e) {}
  return info;
}

/* ── Jugador que no está en la lista: deja sus datos en JUGADORES NO INSCRITOS ──
   A-F son las columnas de siempre (las llena también la app del entrenador); G-J las agrega el QR. */
var CI_NI_COLS = ['RUT', 'TELEFONO JUGADOR', 'NOMBRE APODERADO', 'FECHA REGISTRO QR'];   // G, H, I, J

function ciYaRegistrado_(sh, rut) {
  if (!sh || sh.getLastRow() < 2) return false;
  return sh.getRange(2, 7, sh.getLastRow() - 1, 1).getValues().some(function (f) { return ciDoc_(f[0]) === rut; });
}

/* Igual, pero si la planilla no abre se ofrece el formulario en vez de mostrar un error */
function ciRegistradoSeguro_(rut) { try { return ciYaRegistrado_(afHojaNoInscritos_(), rut); } catch (e) { return false; } }

/* Texto que llega de un formulario público: una línea, corto y sin que la planilla lo tome como fórmula */
function ciTexto_(v) { return ciNombre_(String(v || '').replace(/[\u0000-\u001f<>]/g, ' ')).replace(/^[=+\-@'\s]+/, '').substring(0, 60).trim().toUpperCase(); }

/* Teléfono solo con números; los chilenos quedan como 9XXXXXXXX ('' si no es válido) */
function ciFono_(v) {
  var d = String(v || '').replace(/\D/g, '').replace(/^0+/, '');
  if (/^56\d{9}$/.test(d)) d = d.substring(2);
  return d.length >= 9 && d.length <= 15 ? d : '';
}

function ciNuevo_(body, rut) {
  if (/^\d{7,8}[0-9K]$/.test(rut) && !ciRutOk_(rut)) return { error: 'Ese RUT no es correcto. Revisa los números y el dígito verificador.' };
  var nom = ciTexto_(body.nombre), ap1 = ciTexto_(body.apellido1), ap2 = ciTexto_(body.apellido2), apo = ciTexto_(body.apoderado);
  var telJ = ciFono_(body.telJug), telA = ciFono_(body.telApo), ano = parseInt(body.ano, 10);
  if (!nom || !ap1 || !ap2 || !apo) return { error: 'Completa todos los datos.' };
  if (!telJ || !telA) return { error: 'Revisa los teléfonos: deben tener 9 números.' };
  if (!(ano >= 1940 && ano <= new Date().getFullYear() - 2)) return { error: 'Revisa el año de nacimiento.' };

  var sh = afHojaNoInscritos_();
  if (!sh) return { error: 'No se pudo guardar. Avisa a tu entrenador.' };
  if (ciYaRegistrado_(sh, rut)) return { ok: true, ya: true };

  // Tope por sede y hora, por si alguien abusa del formulario
  var cache = CacheService.getScriptCache(), ck = 'CINUEVO|' + afNorm_(body.sede), van = parseInt(cache.get(ck), 10) || 0;
  if (van >= 100) return { error: 'Hay muchos registros en este momento. Avisa a tu entrenador.' };
  cache.put(ck, String(van + 1), 3600);

  if (!String(sh.getRange(1, 7).getValue() || '').trim()) sh.getRange(1, 7, 1, CI_NI_COLS.length).setValues([CI_NI_COLS]);
  sh.appendRow([nom + ' ' + ap1 + ' ' + ap2, ano, '', ciNombre_(body.sede).toUpperCase(), telA, 'REGISTRO QR',
                ciRutOk_(rut) ? rut.slice(0, -1) + '-' + rut.slice(-1) : rut, telJ, apo, new Date()]);
  return { ok: true };
}

/* Hora del check-in QR guardada en la nota de la celda ('' si no hay) */
function ciHoraQR_(nota) {
  var m = /Check-in QR (\d{1,2}:\d{2})/.exec(String(nota || ''));
  return m ? m[1] : '';
}
