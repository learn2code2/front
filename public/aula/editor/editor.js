// Editor del profe (ARTIFACT_SPEC §11). El profe nunca ve el JSON: cada parte de
// la interfaz edita una parte del documento a través de comandos (con deshacer).
// El lienzo es el propio player en modo "editor".
import { CATALOGO, FAMILIAS, LAYOUTS, FORMATO, propsDe, objetoNuevo, esInteractivo } from '../schema/catalogo.js';
import { validar } from '../schema/validar.js';
import { estadoPantalla } from '../schema/estado.js';
import { PLANTILLAS } from '../examples/index.js';
import * as back from '../datos.js';
import { montarChat, estadoBack } from './ia.js';
import { montarClase } from './clase.js';
import { createTopicTools } from './topicGen.js';
import * as mensajesChat from '../chat.js';
import { campoEspecial, AVANZADAS } from './campos.js';
import { ejecutarPython, entradasDe, soloEntradas, pasosDesdeTraza } from '../player/runner.js';
import { fragmentosDe, generarVarios, firmaVoz, tieneAudio, reproducir, parar as pararVoz, leerConfigVoz, guardarConfigVoz } from '../player/voz.js';

const $ = (s) => document.querySelector(s);
export function h(tag, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const x of hijos.flat(Infinity)) if (x != null && x !== false) el.append(x);
  return el;
}
export const ICONOS = {
  title: 'H', text: '¶', note: '📌', image: '🖼', arrow: '➜', code: '⌨', variable: '𝑥', array: '▦', console: '▸_',
  stack: '☰', trace_table: '▤', choice: '◉', blank: '▭', parsons: '⇅', find_bug: '🐞', flashcard: '🃏', control: '🎛', simulation: '⇄', deck: '🗂',
};
const uid = (p) => `${p}_${Math.random().toString(36).slice(2, 8)}`;
// ---------- acceso ----------
// El editor guarda en el back: hace falta una sesión de profe. Sin ella se tapa todo con el login.
async function acceso() {
  const inicial = await back.sesion().catch(() => undefined);
  if (inicial?.role === 'teacher') return inicial;
  return new Promise((resolver) => {
    const caja = h('section', { class: 'acceso', 'aria-labelledby': 'acceso-titulo' });
    document.body.append(caja);
    const intentar = async (fn) => {
      try { const u = await fn(); if (u?.role === 'teacher') { caja.remove(); resolver(u); } else pintar(u); }
      catch (e) { pintar(null, e.message); }
    };
    const pintar = (u, error = '') => {
      let partes;
      if (u === undefined) partes = [h('p', { class: 'aviso-acceso' }, 'No hay conexión con el servidor.'), h('button', { class: 'primario', onclick: () => intentar(back.sesion) }, 'Reintentar')];
      else if (!u) partes = [
        h('button', { class: 'primario', onclick: () => intentar(() => back.loginDemo(back.DEMO_PROFE)) }, 'Entrar como profe demo'),
        h('button', { onclick: async () => { const motivo = await back.loginAuth0(); if (motivo) pintar(u, motivo); } }, 'Entrar con Auth0')];
      else if (!u.role) partes = [h('p', {}, `Hola, ${u.name}. Esta cuenta todavía no tiene rol.`),
        h('button', { class: 'primario', onclick: () => intentar(() => back.elegirRol('teacher')) }, 'Soy profe'),
        h('a', { href: '/', target: '_top' }, 'Soy alumno: ir a jugar')];
      else partes = [h('p', { class: 'aviso-acceso' }, `Has entrado como alumno (${u.name}). El editor es solo para profes: entra con una cuenta de profe.`),
        h('button', { class: 'primario', onclick: async () => { await back.salir(); pintar(null); } }, 'Cambiar de cuenta'),
        h('a', { href: '/', target: '_top' }, 'Ir a jugar')];
      caja.replaceChildren(h('div', { class: 'acceso-caja' },
        h('strong', { class: 'acceso-marca' }, 'Editor de contenidos'),
        h('h1', { id: 'acceso-titulo' }, 'Entra como profe'),
        h('p', { class: 'ayuda' }, 'El contenido de cada nivel se guarda en el servidor. Cada tema es una isla del archipiélago de tus alumnos y cada nivel, un puesto.'),
        h('div', { class: 'acceso-botones' }, partes),
        error && h('p', { class: 'error-api', role: 'alert' }, error)));
    };
    pintar(inicial);
  });
}
const usuario = await acceso();

// El editor abre un nivel de una asignatura: ?subject=sub_…&artifact=art_… (lo pone el menú del profe).
// El árbol (temas y niveles, sin document) es el de GET /subjects/{id}; el document de cada nivel se pide
// al abrirlo (GET /artifacts/{id}) y se guarda en el propio nodo del árbol.
const parametros = new URLSearchParams(location.search);
const subjectId = parametros.get('subject');
let asig = null;
let errorCarga = '';
if (!subjectId) errorCarga = 'Abre el editor desde el menú del profe: elige un nivel y pulsa «Editar contenido».';
else try { asig = await back.asignatura(subjectId); } catch (e) { errorCarga = e.message; }

// Material del profe y temas generados con IA (topicGen.js).
const temasIA = asig ? createTopicTools({
  subjectId, h, openModal: abrirModal, closeModal: cerrarModal, notify: (t) => avisar(t),
  locale: ['ca', 'es', 'en'].includes(usuario.locale) ? usuario.locale : 'es',
  onTopicCreated: (tema) => { asig.topics.push(tema); pintarArbol(); },
  onGenerated: (ids) => recargarAsignatura(ids[0]),
}) : null;
/** Vuelve a pedir el árbol (p. ej. tras generar niveles con IA) sin perder los document ya cargados, y abre `abrir`. */
async function recargarAsignatura(abrir) {
  await volcar();
  const fresco = await intentar(() => back.asignatura(subjectId));
  if (!fresco) return;
  const docs = new Map(todosTemas().flatMap((t) => t.artifacts.filter((a) => a.document).map((a) => [a.id, a.document])));
  for (const t of fresco.topics) for (const a of t.artifacts) if (docs.has(a.id)) a.document = docs.get(a.id);
  asig = fresco;
  if (abrir && abrir !== artId) await seleccionarArt(abrir); else refrescar();
}

// Guardado del documento: con debounce, un PUT por artifact cambiado. El deshacer sigue siendo local.
const pendientes = new Map(); // id → artifact con cambios sin guardar
let guardarTimer;
let guardando = false;
let errorGuardado = '';
function guardar(a = art()) {
  if (!a) return;
  pendientes.set(a.id, a);
  clearTimeout(guardarTimer); guardarTimer = setTimeout(volcar, 800);
  pintarGuardado();
}
async function volcar() {
  clearTimeout(guardarTimer);
  if (guardando || !pendientes.size) return;
  guardando = true; errorGuardado = ''; pintarGuardado();
  const lote = [...pendientes.values()];
  pendientes.clear();
  for (const a of lote) {
    try { const r = await back.guardarArtifact(a.id, a.document); a.title = r.title; a.kind = r.kind; }
    catch (e) { errorGuardado = e.message; if (!pendientes.has(a.id)) pendientes.set(a.id, a); }
  }
  guardando = false; pintarGuardado();
  if (pendientes.size && !errorGuardado) volcar();
}
function pintarGuardado() {
  const el = $('#guardado');
  const [clase, texto] = errorGuardado && !guardando ? ['error', '⚠ Error al guardar'] : guardando || pendientes.size ? ['guardando', 'Guardando…'] : ['ok', '✓ Guardado'];
  el.className = `guardado ${clase}`; el.textContent = texto;
  el.title = errorGuardado ? `${errorGuardado} Clic para reintentar.` : 'Los cambios se guardan solos en el servidor';
}
addEventListener('beforeunload', (e) => { if (pendientes.size || guardando) { volcar(); e.preventDefault(); } });

// Avisos de errores del back (422 legibles, sin conexión…) sin bloquear el editor.
function avisar(texto) {
  const el = h('div', { class: 'aviso-api', role: 'alert' }, texto);
  document.body.append(el);
  setTimeout(() => el.remove(), 6000);
}
async function intentar(fn) { try { return await fn(); } catch (e) { avisar(e.message); return null; } }

const todosTemas = () => asig?.topics ?? [];
const buscarArt = (id) => {
  for (const t of todosTemas()) { const a = t.artifacts.find((x) => x.id === id); if (a) return { tema: t, art: a }; }
  return {};
};
// Un document sin pantallas (el back crea así los niveles sin plantilla) se abre con una pantalla con el título.
function abrible(d) {
  if (!d.screens?.length) d.screens = [{ id: 's1', layout: 'simple', objects: [{ id: 'h1', type: 'title', zone: 'main', content: d.title }], steps: [], rules: [] }];
  return d;
}
/** Pide el document del nivel si todavía no lo tiene. */
async function cargarDoc(id) {
  const a = buscarArt(id).art;
  if (!a || a.document) return a;
  const r = await back.artifact(id);
  a.document = abrible(r.document);
  return a;
}
// La URL de la página (fuera del iframe) dice qué nivel está abierto: recargar vuelve a él.
function recordarNivel(id) {
  try { top.history.replaceState(null, '', `/editor?subject=${encodeURIComponent(subjectId)}&artifact=${encodeURIComponent(id)}`); } catch { /* sin acceso a la página */ }
}

// ---------- estado del editor ----------
let artId = parametros.get('artifact') ?? todosTemas()[0]?.artifacts[0]?.id ?? null;
if (artId && asig) {
  try { if (!(await cargarDoc(artId))) { errorCarga = 'Ese nivel ya no está en la asignatura: elige otro.'; artId = null; } }
  catch (e) { errorCarga = e.message; artId = null; }
}
let pi = 0; // pantalla
let paso = 0; // 0 = estado inicial (modo grabación)
let objSel = null;
let modoLienzo = 'editor';
let propuesta = null; // propuesta de la IA en vista previa: { id, doc, modo, tema, resumen, uso, errores }
let verPropiedades = (() => { try { return localStorage.getItem('aula-editor.props') === '1'; } catch { return false; } })();
let ia = null;
const historiales = new Map();

const art = () => buscarArt(artId).art;
const doc = () => art()?.document;
const pantalla = () => (propuesta?.doc ?? doc())?.screens[pi];
const hist = () => { if (!historiales.has(artId)) historiales.set(artId, { undo: [], redo: [], grupo: null, t: 0 }); return historiales.get(artId); };

// ---------- comandos ----------
// Cada comando recibe una copia del documento y la modifica. Guardamos el anterior: deshacer gratis.
export function ejecutar(nombre, fn, { grupo = null, sinInspector = false } = {}) {
  const a = art();
  if (!a) return;
  if (propuesta && nombre !== 'ai_edit') descartarPropuesta(false);
  const nuevo = structuredClone(a.document);
  if (fn(nuevo) === false) return;
  const H = hist();
  const agrupar = grupo && H.grupo === grupo && Date.now() - H.t < 1500;
  if (!agrupar) H.undo.push({ nombre, doc: a.document });
  H.grupo = grupo; H.t = Date.now(); H.redo = [];
  a.document = nuevo; a.title = nuevo.title; a.kind = nuevo.kind;
  guardar();
  refrescar({ inspector: !sinInspector });
}
function deshacer() {
  const H = hist(); const a = art();
  if (!H.undo.length) return;
  H.redo.push({ doc: a.document }); a.document = H.undo.pop().doc; a.title = a.document.title; H.grupo = null;
  guardar(); refrescar();
}
function rehacer() {
  const H = hist(); const a = art();
  if (!H.redo.length) return;
  H.undo.push({ doc: a.document }); a.document = H.redo.pop().doc; a.title = a.document.title; H.grupo = null;
  guardar(); refrescar();
}

const idLibre = (d, prefijo) => {
  const usados = new Set(d.screens.flatMap((s) => [s.id, ...s.objects.map((o) => o.id), ...(s.steps ?? []).map((p) => p.id)]));
  let i = 1; while (usados.has(`${prefijo}${i}`)) i++;
  return `${prefijo}${i}`;
};

// Cambiar una propiedad: en el estado inicial o, en modo grabación, como cambio del paso actual.
function cambiarPropiedad(objId, prop, valor, grupo) {
  cambiarVarias(objId, { [prop]: valor }, grupo);
}
function cambiarVarias(objId, cambios, grupo) {
  ejecutar(paso === 0 ? 'set_property' : 'set_step_change', (d) => {
    const s = d.screens[pi];
    for (const [prop, valor] of Object.entries(cambios)) {
      if (paso === 0) {
        const o = s.objects.find((x) => x.id === objId);
        if (valor === undefined) delete o[prop]; else o[prop] = valor;
      } else {
        const lista = s.steps[paso - 1].changes;
        const c = lista.find((x) => x.object === objId && x.property === prop);
        if (c) c.value = valor; else lista.push({ object: objId, property: prop, value: valor });
      }
    }
  }, { grupo, sinInspector: true });
}

// ---------- player (lienzo) ----------
const lienzo = $('#lienzo');
let playerListo = false;
const aPlayer = (m) => playerListo && lienzo.contentWindow.postMessage(m, '*');
function iniciarPlayer() {
  if (!doc()) return;
  aPlayer({ type: 'init', artifact: docVisible(), mode: modoLienzo });
  if (modoLienzo === 'editor') sincronizarPlayer();
}
const docVisible = () => propuesta?.doc ?? doc();
function sincronizarPlayer() {
  aPlayer({ type: 'update', artifact: docVisible() });
  aPlayer({ type: 'go_to', screen: pantalla()?.id, step: paso === 0 ? null : pantalla().steps[paso - 1]?.id });
  aPlayer({ type: 'select', object: objSel });
}
addEventListener('message', (e) => {
  if (e.source !== lienzo.contentWindow || e.data?.source !== 'classroom-player') return;
  const m = e.data;
  if (m.type === 'ready') { playerListo = true; iniciarPlayer(); return; }
  if (propuesta && ['move', 'set', 'add', 'key'].includes(m.type)) return; // revisando una propuesta: no se edita
  else if (m.type === 'select') { objSel = m.object; pintarInspector(); ia?.actualizar(); }
  else if (m.type === 'move') moverObjeto(m.object, m.zone, m.before);
  else if (m.type === 'set') { objSel = m.object; cambiarPropiedad(m.object, m.property, m.value, null); pintarInspector(); }
  else if (m.type === 'key') atajo(m);
  else if (m.type === 'add') anadirObjeto(m.objectType, m.zone, m.before);
  else if (modoLienzo !== 'editor') registrarEvento(m);
});
function registrarEvento(m) {
  const { source, type, ...resto } = m;
  const caja = $('#eventos');
  caja.append(h('div', {}, `→ ${type} ${JSON.stringify(resto)}`));
  caja.scrollTop = caja.scrollHeight;
}

// ---------- pintado ----------
function refrescar({ inspector = true } = {}) {
  if (doc()) {
    pi = Math.min(pi, doc().screens.length - 1);
    paso = Math.min(paso, pantalla().steps?.length ?? 0);
    if (objSel && !pantalla().objects.some((o) => o.id === objSel)) objSel = null;
  }
  pintarArbol(); pintarPantallas(); pintarTira(); pintarValidez(); pintarPropuesta();
  ia?.actualizar();
  if (inspector) pintarInspector();
  $('#deshacer').disabled = !hist().undo.length;
  $('#rehacer').disabled = !hist().redo.length;
  $('.centro').classList.toggle('grabando', paso > 0 && modoLienzo === 'editor');
  if (modoLienzo === 'editor') sincronizarPlayer();
}

// Panel izquierdo: la asignatura y sus niveles por isla, para cambiar de nivel sin salir del editor.
// Crear, ordenar, mover y borrar temas y niveles (y sus prerrequisitos) se hace en el menú del profe.
function pintarArbol() {
  const raiz = $('#arbol');
  const s = asig;
  const menu = s ? `/profe/${encodeURIComponent(s.id)}` : '/profe';
  raiz.replaceChildren(
    h('a', { class: 'volver-menu', href: menu, target: '_top', onclick: () => volcar() }, '← Menú del profe'),
    ...(errorCarga ? [h('p', { class: 'error-carga', role: 'alert' }, errorCarga)] : []),
    ...(s ? [h('div', { class: 'asig' },
      h('div', { class: 'asig-cab' }, h('span', {}, '📚'), h('span', { class: 'nombre' }, s.title)),
      h('div', { class: 'codigo-union', title: 'Los alumnos entran en la portada con este código' }, 'Código de clase: ', h('b', {}, s.join_code)),
      h('a', { class: 'btn-mapa', href: `/w/${s.id}`, target: '_blank', rel: 'noopener', title: 'Abre el mapa de los alumnos (tú no tienes bloqueos)' },
        '🏝 Ver archipiélago', h('small', {}, `${s.topics.length} ${s.topics.length === 1 ? 'isla' : 'islas'} · ${s.topics.reduce((n, t) => n + t.artifacts.length, 0)} niveles`)),
      h('button', { class: 'btn-mapa', onclick: () => panelAudioCurso() }, '🎙 Audio de toda la asignatura', h('small', {}, 'Narración con ElevenLabs')),
      h('button', { class: 'btn-mapa', onclick: () => temasIA.openMaterials() }, '📎 Material', h('small', {}, 'Apuntes y PDFs en los que se basa la IA')),
      h('button', { class: 'btn-mapa btn-ia', onclick: () => temasIA.openNewTopic() }, '✦ Nuevo tema con IA', h('small', {}, 'Un tema entero a partir de un pedido')),
      s.topics.map((t, ti) => h('div', { class: 'tema' },
        h('div', { class: 'fila fila-tema', title: `Isla ${ti + 1} del mapa` }, h('span', { class: 'nombre' }, `${ti + 1}. ${t.title}`)),
        t.artifacts.map((a, ai) => h('div', { class: `fila fila-art ${a.id === artId ? 'sel' : ''}`, onclick: () => seleccionarArt(a.id) },
          h('span', { class: 'nombre', title: a.title }, `${ti + 1}-${ai + 1} ${a.title}`),
          a.prerequisite_ids.length ? h('span', { class: 'chip prerreq', title: `Exige ${a.prerequisite_ids.length} nivel(es) antes; se cambia en el menú del profe` }, `🔗${a.prerequisite_ids.length}`) : null,
          h('span', { class: `chip ${a.kind}` }, a.kind === 'theory' ? 'teoría' : 'práctica'))),
        h('div', { class: 'anadir-grupo' },
          h('div', { class: 'anadir', onclick: () => galeria(t) }, '+ Nivel'),
          h('div', { class: 'anadir anadir-ia', title: 'Varios niveles a la vez: la IA propone un plan y lo genera', onclick: () => temasIA.openGenerate(t) }, '✦ Generar con IA')))),
      h('p', { class: 'ayuda ayuda-menu' }, 'Los temas, el orden y los prerrequisitos se cambian en el menú del profe.'))] : []));
}

async function seleccionarArt(id) {
  if (id !== artId && !(await intentar(() => cargarDoc(id)))) return;
  descartarPropuesta(false); artId = id; pi = 0; paso = 0; objSel = null; recordarNivel(id);
  if (modoLienzo !== 'editor') alternarPrueba();
  refrescar(); iniciarPlayer();
}
/**
 * Crea el nivel en el back (plantilla, lienzo en blanco o propuesta de la IA) y lo abre.
 * extra.despuesDe: id del nivel tras el que se coloca (un refuerzo va justo detrás del nivel fallado).
 */
export async function anadirArtifact(tema, documento, extra = null) {
  if (!tema) return avisar('Crea antes un tema en el menú del profe.');
  documento.id = uid('art');
  const tras = extra?.despuesDe ? tema.artifacts.findIndex((a) => a.id === extra.despuesDe) : -1;
  const posicion = tras >= 0 ? tras + 2 : null;
  const r = await intentar(() => back.crearArtifact(tema.id, documento, posicion));
  if (!r) return;
  const { document, ...nodo } = r;
  const nuevo = { ...nodo, document: abrible(document), progress: null, locked: false };
  if (posicion) tema.artifacts.splice(posicion - 1, 0, nuevo); else tema.artifacts.push(nuevo);
  tema.artifacts.forEach((a, i) => { a.position = i + 1; });
  seleccionarArt(r.id);
  if (extra?.refuerzo) {
    const sala = `${todosTemas().indexOf(tema) + 1}-${tema.artifacts.indexOf(nuevo) + 1}`;
    clase.refuerzoCreado({ ...extra, artifact: { id: r.id, title: r.title }, salaNueva: sala });
    cambiarPestana('clase');
  }
}

function galeria(tema) {
  const vacio = () => ({
    format: FORMATO, id: '', title: 'Nuevo nivel', kind: 'theory', concepts: [], language: 'python', completion: 'all_screens', hints: [],
    screens: [{ id: 's1', layout: 'simple', objects: [{ id: 'h1', type: 'title', zone: 'main', content: 'Nuevo nivel' }], steps: [], rules: [] }],
  });
  const pedido = h('textarea', { rows: 2, placeholder: 'Ej.: una traza de un bucle que cuente los pares de una lista, con una pregunta a mitad' });
  const crearIA = () => { const t = pedido.value.trim(); if (!t) return pedido.focus(); cerrarModal(); ia.crear(tema, t); };
  pedido.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); crearIA(); } };
  abrirModal(`Nuevo nivel en «${tema.title}»`, h('div', { class: 'galeria' },
    h('div', { class: 'crear-ia' }, h('strong', {}, '✦ Descríbelo y la IA lo crea'), pedido,
      h('div', { class: 'botones' }, h('button', { class: 'ia', onclick: crearIA }, 'Crear con IA'), h('span', { class: 'ayuda' }, 'Verás la propuesta en el lienzo antes de añadirla.'))),
    h('div', { class: 'galeria-sep' }, 'o empieza desde una plantilla'),
    h('button', { onclick: () => { cerrarModal(); anadirArtifact(tema, vacio()); } }, h('strong', {}, 'Lienzo en blanco'), h('small', {}, 'Una pantalla simple con un título.')),
    PLANTILLAS.map((p) => h('button', { onclick: async () => { cerrarModal(); anadirArtifact(tema, await back.cargarPlantilla(p.archivo)); } }, h('strong', {}, p.nombre), h('small', {}, p.descripcion)))));
}

function pintarPantallas() {
  const c = $('#pantallas');
  if (!doc()) return c.replaceChildren(h('span', { class: 'vacio' }, 'Elige un nivel en la lista de la izquierda.'));
  c.replaceChildren(
    ...docVisible().screens.map((s, i) => h('button', { class: `pest mini ${i === pi ? 'activa' : ''}`, onclick: () => { pi = i; paso = 0; objSel = null; refrescar(); } }, `Pantalla ${i + 1}`, h('span', { class: 'ayuda' }, ` · ${s.layout}`))),
    h('button', { class: 'mini', title: 'Añadir pantalla', onclick: () => ejecutar('add_screen', (d) => { d.screens.splice(pi + 1, 0, { id: idLibre(d, 's'), layout: 'simple', objects: [], steps: [], rules: [] }); pi++; paso = 0; }) }, '+ Pantalla'),
    modoLienzo === 'editor'
      ? h('span', { class: 'acciones-lienzo' },
        h('button', { class: `mini btn-props ${verPropiedades ? 'activa' : ''}`, title: 'Ajustes del artifact, de la pantalla y del objeto seleccionado', onclick: alternarPropiedades }, '⚙ Ajustes'),
        h('button', { class: 'btn-anadir', onclick: (e) => menuAnadir(e.currentTarget) }, '+ Añadir'))
      : h('span', { class: 'aviso-prueba' }, 'Vista de alumno · abajo ves los eventos que recibe la plataforma'));
}

function alternarPropiedades() {
  verPropiedades = !verPropiedades;
  try { localStorage.setItem('aula-editor.props', verPropiedades ? '1' : '0'); } catch { /* */ }
  pintarPantallas(); pintarInspector();
}

const DESCRIPCION = {
  title: 'Encabezado', text: 'Párrafo de explicación', note: 'Aviso, pista o idea clave', code: 'Fragmento de código',
  variable: 'Caja con un valor', array: 'Lista de valores con índices', console: 'Salida del programa',
  choice: 'Pregunta con opciones', blank: 'Hueco que hay que completar', parsons: 'Ordenar líneas de código',
  find_bug: 'Señalar la línea con el error', flashcard: 'Tarjeta pregunta / respuesta',
  deck: 'Repaso con tarjetas y opciones (tipo Vaia)', control: 'El alumno cambia los datos', simulation: 'Ejecutar un algoritmo a mano',
  stack: 'Marcos de las funciones', trace_table: 'Valores de las variables paso a paso',
};

// Zona natural de cada tipo: código a la izquierda, estado a la derecha, el resto abajo.
function zonaPorDefecto(tipo) {
  const zonas = LAYOUTS[pantalla().layout].zonas;
  const pref = { code: 'left', variable: 'right', array: 'right', console: 'right', stack: 'right', trace_table: 'right', deck: 'center' }[tipo] ?? 'bottom';
  return zonas.includes(pref) ? pref : zonas.includes('bottom') && tipo !== 'deck' ? 'bottom' : zonas[0];
}

function menuAnadir(boton) {
  document.querySelector('.menu-anadir')?.remove();
  const buscar = h('input', { type: 'search', placeholder: 'Buscar…', 'aria-label': 'Buscar objeto' });
  const cuerpo = h('div', { class: 'menu-cuerpo' });
  const menu = h('div', { class: 'menu-anadir', role: 'menu' }, buscar, cuerpo, h('div', { class: 'menu-pie' }, 'Clic para añadir en su zona · o arrástralo al lienzo'));
  const cerrar = () => { menu.remove(); removeEventListener('pointerdown', fuera, true); };
  const fuera = (e) => { if (!menu.contains(e.target) && e.target !== boton) cerrar(); };
  const pintar = () => {
    const q = buscar.value.trim().toLowerCase();
    cuerpo.replaceChildren(...Object.entries(FAMILIAS).map(([fam, nombre]) => {
      const tipos = Object.entries(CATALOGO).filter(([t, d]) => d.familia === fam && d.fase < 3 && (!q || `${d.nombre} ${DESCRIPCION[t] ?? ''}`.toLowerCase().includes(q)));
      return tipos.length ? h('div', { class: 'menu-grupo' }, h('div', { class: 'menu-titulo' }, nombre), tipos.map(([tipo, d]) => h('button', {
        class: 'menu-item', role: 'menuitem', draggable: true,
        ondragstart: (e) => { e.dataTransfer.setData('text/plain', `tipo:${tipo}`); e.dataTransfer.effectAllowed = 'copy'; setTimeout(cerrar); },
        onclick: () => { cerrar(); anadirObjeto(tipo, zonaPorDefecto(tipo), siguienteTrasSeleccion(zonaPorDefecto(tipo))); },
      }, h('span', { class: 'ico' }, ICONOS[tipo]), h('span', {}, h('strong', {}, d.nombre), h('small', {}, DESCRIPCION[tipo] ?? ''))))) : null;
    }).filter(Boolean));
  };
  buscar.oninput = pintar;
  buscar.onkeydown = (e) => { if (e.key === 'Escape') cerrar(); if (e.key === 'Enter') cuerpo.querySelector('.menu-item')?.click(); };
  pintar();
  const r = boton.getBoundingClientRect();
  Object.assign(menu.style, { top: `${r.bottom + 6}px`, left: `${Math.min(r.left, innerWidth - 330)}px` });
  document.body.append(menu);
  addEventListener('pointerdown', fuera, true);
  buscar.focus();
}

// Si hay un objeto seleccionado en esa zona, lo nuevo va justo detrás de él.
function siguienteTrasSeleccion(zona) {
  const objs = pantalla().objects;
  const i = objs.findIndex((o) => o.id === objSel && o.zone === zona);
  if (i < 0) return null;
  return objs.slice(i + 1).find((o) => o.zone === zona)?.id ?? null;
}

// ---------- propuesta de la IA (vista previa en el lienzo; se decide en el chat) ----------
let contadorPropuestas = 0;
function mostrarPropuesta(p) {
  if (propuesta) descartarPropuesta(false);
  propuesta = { ...p, id: ++contadorPropuestas };
  if (p.modo === 'crear') { objSel = null; pi = 0; paso = 0; }
  refrescar();
  iniciarPlayer();
  return propuesta.id;
}
function descartarPropuesta(repintar = true, id = propuesta?.id) {
  if (!propuesta || propuesta.id !== id) return;
  ia?.propuestaResuelta(propuesta.id, 'descartada');
  propuesta = null;
  if (repintar) { refrescar(); iniciarPlayer(); }
}
function aceptarPropuesta(id = propuesta?.id) {
  if (!propuesta || propuesta.id !== id) return;
  const p = propuesta;
  propuesta = null;
  ia?.propuestaResuelta(p.id, 'aceptada');
  if (p.modo === 'editar') ejecutar('ai_edit', (d) => { Object.keys(d).forEach((k) => delete d[k]); Object.assign(d, p.doc, { id: doc().id }); });
  else anadirArtifact(p.tema, p.doc, p.extra);
  iniciarPlayer();
}
function pintarPropuesta() {
  $('.centro').classList.toggle('previa', !!propuesta);
  $('#propuesta').replaceChildren(...(propuesta ? [h('div', { class: 'insignia-previa' }, '✦ Vista previa de la propuesta · decide en el chat')] : []));
}

// Coloca el objeto en la zona, justo antes de "antesDe" (o al final de esa zona).
// El orden dentro de una zona es el orden de la lista objects.
function colocar(objetos, o, zona, antesDe) {
  const i = objetos.indexOf(o);
  if (i >= 0) objetos.splice(i, 1);
  o.zone = zona;
  const j = antesDe ? objetos.findIndex((x) => x.id === antesDe) : -1;
  if (j >= 0) return objetos.splice(j, 0, o);
  const ultimo = objetos.map((x) => x.zone).lastIndexOf(zona);
  objetos.splice(ultimo >= 0 ? ultimo + 1 : objetos.length, 0, o);
}

function moverObjeto(id, zona, antesDe) {
  if (paso > 0) return;
  ejecutar('move_object', (d) => {
    const s = d.screens[pi];
    const o = s.objects.find((x) => x.id === id);
    if (!o || !LAYOUTS[s.layout].zonas.includes(zona)) return false;
    colocar(s.objects, o, zona, antesDe);
    objSel = id;
  });
}

function anadirObjeto(tipo, zona, antesDe = null) {
  const codigo = pantalla().objects.find((o) => o.type === 'code');
  if (tipo === 'find_bug' && !codigo) return alert('Añade primero un objeto Código: el bug se señala en él.');
  const arrays = pantalla().objects.filter((o) => o.type === 'array');
  if (tipo === 'simulation' && !arrays.length) return alert('Añade primero un Array: la simulación se hace sobre él.');
  ejecutar('add_object', (d) => {
    const s = d.screens[pi];
    const prefijo = { code: 'c', variable: 'v', array: 'a', console: 'k', choice: 'q', blank: 'b', parsons: 'p', find_bug: 'f', flashcard: 'fc', note: 'n', title: 'h', text: 'x', deck: 'd', control: 'ctl', simulation: 'sim', stack: 'st', trace_table: 'tt' }[tipo] ?? tipo.slice(0, 2);
    const id = idLibre(d, prefijo);
    const o = objetoNuevo(tipo, id, zona);
    if (tipo === 'find_bug') { delete o.zone; o.in = codigo.id; }
    if (tipo === 'simulation') o.on = arrays[0].id;
    if (tipo === 'trace_table' && codigo?.bindings?.length) o.columns = codigo.bindings.map((b) => b.name);
    if (tipo === 'control') {
      // Apunta al primer array (o variable) enlazado al código y, al cambiar, vuelve a ejecutarlo.
      const enlazado = (codigo?.bindings ?? []).map((b) => s.objects.find((x) => x.id === b.object)).find((x) => x && ['array', 'variable'].includes(x.type));
      const objetivo = enlazado ?? s.objects.find((x) => ['array', 'variable'].includes(x.type));
      if (objetivo) { o.target = objetivo.id; o.variant = objetivo.type === 'array' ? 'number_list' : 'slider'; o.label = `Cambia ${objetivo.name}:`; }
      if (codigo) (s.rules ??= []).push({ when: { event: 'change', object: id }, do: [{ action: 'run', object: codigo.id }] });
    }
    if (paso > 0) o.visible = false; // si se graba un paso, aparece en ese paso
    if (o.zone) colocar(s.objects, o, zona, antesDe); else s.objects.push(o);
    if (paso > 0) s.steps[paso - 1].changes.push({ object: id, property: 'visible', value: true });
    objSel = id;
  });
}

// Ejecuta el código con Pyodide (sys.settrace) y escribe un paso por línea ejecutada.
// Los valores salen de la ejecución, nunca de la IA (ARTIFACT_SPEC §4).
async function generarPasos(boton) {
  const s = pantalla();
  const code = s.objects.find((o) => o.id === objSel && o.type === 'code') ?? s.objects.find((o) => o.type === 'code' && o.bindings?.length);
  if (!code) return;
  const antes = s.steps?.length ?? 0;
  if (antes && !confirm(`Se sustituirán los ${antes} pasos de esta pantalla por los que salen de ejecutar el código. ¿Seguir?`)) return;
  const texto = boton.textContent;
  boton.disabled = true; boton.textContent = '⏳ Ejecutando Python…';
  const inicial = new Map(s.objects.map((o) => [o.id, o]));
  const r = await ejecutarPython(code.source, { entradas: soloEntradas(code, entradasDe(code, inicial)), nombres: (code.bindings ?? []).map((b) => b.name), trazar: true });
  boton.disabled = false; boton.textContent = texto;
  if (!r.ok) return alert(`No se pudo ejecutar: ${r.error}`);
  if (!r.eventos.length) return alert(r.error ? `El código da un error: ${r.error}` : 'El código no ha ejecutado ninguna línea.');
  ejecutar('generate_trace', (d) => {
    const sc = d.screens[pi];
    // Los objetos que van a cambiar empiezan vacíos: los rellena la traza.
    for (const b of code.bindings ?? []) { const o = sc.objects.find((x) => x.id === b.object); if (o?.type === 'variable') o.value = null; }
    const t = sc.objects.find((x) => x.type === 'trace_table'); if (t) t.rows = [];
    const k = sc.objects.find((x) => x.id === code.output); if (k) k.lines = [];
    sc.steps = pasosDesdeTraza(code, sc.objects, r, `${sc.id}_t`);
    if (r.error) sc.steps.at(-1)?.changes.push(...(k ? [{ object: k.id, property: 'lines', value: [...(r.salida ? r.salida.trimEnd().split('\n') : []), `⚠ ${r.error}`] }] : []));
    paso = 0;
  });
}

function pintarTira() {
  const c = $('#tira');
  if (!doc()) return c.replaceChildren();
  const s = pantalla();
  const pasos = s.steps ?? [];
  const pasoBtn = (k, texto, extra = '') => h('button', { class: `paso mini ${paso === k ? 'activo' : ''} ${extra}`, onclick: () => { paso = k; refrescar(); } }, texto);
  c.replaceChildren(
    pasoBtn(0, 'Estado inicial'),
    ...pasos.map((p, i) => pasoBtn(i + 1, `${i + 1}${p.narration ? ` · ${p.narration}` : ''}`, p.waitFor ? 'pregunta' : '')),
    h('button', { class: 'mini', title: 'Añadir un paso después del actual', onclick: () => ejecutar('add_step', (d) => {
      const st = d.screens[pi].steps ??= [];
      st.splice(paso, 0, { id: idLibre(d, 't'), origin: 'manual', changes: [] });
      paso++;
    }) }, '+ Paso'),
    h('button', { class: 'mini btn-generar', disabled: !s.objects.some((o) => o.type === 'code' && o.bindings?.length) || !!propuesta,
      title: 'Ejecuta el código de verdad y crea un paso por línea, con los valores reales', onclick: (e) => generarPasos(e.currentTarget) }, '⟳ Generar pasos desde el código'),
    h('span', { class: `estado-grab ${paso > 0 ? 'rec' : ''}` }, paso > 0 ? `● Grabando el paso ${paso}: lo que cambies se guarda en este paso` : 'Editando el estado inicial'));
}

function pintarValidez() {
  const v = $('#validez');
  if (!doc()) return v.replaceChildren();
  const err = validar(docVisible());
  v.className = `validez ${err.length ? 'mal' : 'ok'}`;
  v.textContent = err.length ? `⚠ ${err.length} error${err.length > 1 ? 'es' : ''}` : '✓ Válido';
  v.onclick = err.length ? () => abrirModal('Errores de validación', h('ul', {}, err.map((e) => h('li', {}, e)))) : null;
}

// ---------- inspector ----------
// Cómo se le enseñan al profe los valores del formato (que están en inglés).
const NOMBRES = {
  zone: { main: 'Principal', left: 'Izquierda', right: 'Derecha', bottom: 'Abajo', center: 'Centro' },
  emphasis: { normal: 'Normal', highlighted: 'Destacado', dimmed: 'Atenuado', correct: 'Correcto (verde)', error: 'Error (rojo)' },
  variant: { info: 'Información', hint: 'Pista', warning: 'Aviso', success: 'Éxito', slider: 'Deslizador', number: 'Número', text: 'Texto', number_list: 'Lista de números', button: 'Botón' },
  check: { text: 'Comparar con las respuestas aceptadas', run: 'Ejecutar el código con los tests' },
  verifier: { bubble_sort: 'Burbuja', selection_sort: 'Selección', insertion_sort: 'Inserción', expected_states: 'Estados escritos a mano' },
  kind: { theory: 'Teoría', practice: 'Práctica' },
  completion: { all_screens: 'Al ver todas las pantallas', all_interactives_solved: 'Al resolver todos los ejercicios', last_screen: 'Al llegar a la última pantalla' },
};
const LAYOUT_INFO = {
  simple: { nombre: 'Una columna', uso: 'Texto, explicaciones y preguntas', zonas: ['main'] },
  'code-state': { nombre: 'Código y estado', uso: 'Código a la izquierda; variables y consola a la derecha', zonas: ['left', 'right', 'bottom'] },
  'two-columns': { nombre: 'Dos columnas', uso: 'Comparar dos cosas o código y salida', zonas: ['left', 'right', 'bottom'] },
  card: { nombre: 'Tarjeta', uso: 'Flashcards y mazos de repaso', zonas: ['center'] },
};

/** Nombre de un objeto para el profe: su tipo y un trozo de su contenido, nunca su id. */
export function etiquetaObjeto(o) {
  if (!o) return '';
  const texto = o.content ?? o.prompt ?? o.front ?? o.label ?? (o.name ? `${o.name}` : null) ?? (o.source ? String(o.source).split('\n')[0] : null)
    ?? (o.cards ? `${o.cards.length} tarjetas` : null) ?? (o.lines ? `${o.lines.length} líneas` : '');
  const corto = String(texto ?? '').replace(/[`*]/g, '').replace(/\s+/g, ' ').trim();
  return `${CATALOGO[o.type]?.nombre ?? o.type}${corto ? `: «${corto.length > 34 ? `${corto.slice(0, 33)}…` : corto}»` : ''}`;
}

function campo(prop, valor, alCambiar, { objetos = [], deshabilitado = false } = {}) {
  const etiqueta = prop.label ?? prop.name;
  const ayuda = prop.ayuda ? h('span', { class: 'ayuda' }, prop.ayuda) : null;
  switch (prop.kind) {
    case 'bool':
      return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!valor, disabled: deshabilitado, onchange: (e) => alCambiar(e.target.checked) }), etiqueta);
    case 'enum':
      return h('label', {}, etiqueta, h('select', { disabled: deshabilitado, onchange: (e) => alCambiar(e.target.value) },
        prop.options.map((o) => h('option', { value: o, selected: o === valor }, NOMBRES[prop.name]?.[o] ?? o))), ayuda);
    case 'ref': {
      const candidatos = objetos.filter((o) => !prop.refTipo || o.type === prop.refTipo);
      return h('label', {}, etiqueta, h('select', { disabled: deshabilitado, onchange: (e) => alCambiar(e.target.value || null) },
        h('option', { value: '' }, '(ninguno)'), candidatos.map((o) => h('option', { value: o.id, selected: o.id === valor }, etiquetaObjeto(o)))), ayuda);
    }
    case 'numero': case 'entero':
      return h('label', {}, etiqueta, h('input', { type: 'number', step: prop.kind === 'entero' ? 1 : 'any', value: valor ?? '', disabled: deshabilitado,
        oninput: (e) => alCambiar(e.target.value === '' ? (prop.nullable ? null : 0) : Number(e.target.value)) }));
    case 'markdown': case 'codigo': {
      const ta = h('textarea', { class: prop.kind === 'codigo' ? 'mono' : '', rows: prop.kind === 'codigo' ? 6 : 3, disabled: deshabilitado, spellcheck: prop.kind !== 'codigo', oninput: (e) => alCambiar(e.target.value) });
      ta.value = valor ?? '';
      return h('label', {}, etiqueta, ta, ayuda);
    }
    case 'lista': case 'json': {
      const ta = h('textarea', { class: 'mono', rows: Math.min(8, Math.max(2, JSON.stringify(valor ?? null, null, 1).split('\n').length)), disabled: deshabilitado });
      ta.value = valor === undefined ? '' : JSON.stringify(valor, null, 1);
      ta.oninput = () => {
        try {
          const v = ta.value.trim() === '' ? (prop.kind === 'lista' ? [] : null) : JSON.parse(ta.value);
          if (prop.kind === 'lista' && !Array.isArray(v)) throw new Error();
          ta.classList.remove('invalido'); alCambiar(v);
        } catch { ta.classList.add('invalido'); }
      };
      return h('label', {}, etiqueta, ta, ayuda);
    }
    default:
      return h('label', {}, etiqueta, h('input', { value: valor ?? '', disabled: deshabilitado, oninput: (e) => alCambiar(e.target.value) }), ayuda);
  }
}

function pintarInspector() {
  const c = $('#inspector');
  c.hidden = !verPropiedades || modoLienzo !== 'editor';
  if (c.hidden) return;
  if (!doc()) return c.replaceChildren(h('p', { class: 'vacio' }, 'Nada seleccionado.'));
  if (modoLienzo !== 'editor') return c.replaceChildren(h('p', { class: 'vacio' }, 'Estás probando el artifact como alumno. Pulsa «◼ Volver al editor» para seguir editando.'));
  if (propuesta) return c.replaceChildren(h('p', { class: 'vacio' }, '✦ Estás viendo la propuesta de la IA en el lienzo. Puedes moverte por sus pasos; acéptala o descártala para seguir editando.'));
  const s = pantalla();
  const estado = estadoPantalla(s, paso);
  const o = objSel && s.objects.find((x) => x.id === objSel);
  const partes = [h('button', { class: 'cerrar-cajon', title: 'Cerrar los ajustes', 'aria-label': 'Cerrar los ajustes', onclick: alternarPropiedades }, '✕')];
  if (paso > 0) partes.push(h('div', { class: 'grabando-aviso' }, `● Grabando el paso ${paso}. Los cambios se guardan como cambios de este paso (no en el estado inicial).`));

  if (o) {
    const actual = estado.get(o.id);
    const cambiosPaso = paso > 0 ? new Set(s.steps[paso - 1].changes.filter((x) => x.object === o.id).map((x) => x.property)) : new Set();
    const def = CATALOGO[o.type];
    partes.push(
      h('h3', { class: 'cab-obj', title: `id: ${o.id}` }, h('span', { class: 'ico' }, ICONOS[o.type]), def.nombre),
      h('div', { class: 'botones' },
        h('button', { class: 'mini', onclick: () => { objSel = null; aPlayer({ type: 'select', object: null }); pintarInspector(); ia?.actualizar(); } }, '← Pantalla'),
        h('button', { class: 'mini btn-ia', title: 'Pide a la IA cambios sobre este objeto', onclick: () => ia.enfocar() }, '✦ Pedir a la IA'),
        h('button', { class: 'mini', disabled: paso > 0, onclick: () => ejecutar('duplicate_object', (d) => { const sc = d.screens[pi]; const copia = { ...structuredClone(o), id: idLibre(d, o.id.replace(/\d+$/, '')) }; sc.objects.splice(sc.objects.indexOf(sc.objects.find((x) => x.id === o.id)) + 1, 0, copia); objSel = copia.id; }) }, 'Duplicar'),
        h('button', { class: 'mini peligro', onclick: () => ejecutar('remove_object', (d) => borrarObjeto(d.screens[pi], o.id)) }, 'Borrar')),
      o.in != null ? null : campo({ name: 'zone', kind: 'enum', options: LAYOUTS[s.layout].zonas, label: 'Dónde está' }, o.zone, (v) => ejecutar('set_property', (d) => { d.screens[pi].objects.find((x) => x.id === o.id).zone = v; }), { deshabilitado: paso > 0 }),
      ...camposObjeto(o, actual, cambiosPaso, s));
  } else {
    partes.push(h('p', { class: 'ayuda intro-ajustes' }, 'Aquí se ajusta lo que no se edita directamente en el lienzo. Para cambiar un texto, haz doble clic en él; para ver las opciones de un objeto, haz clic en él.'));
    if (paso > 0) partes.push(...inspectorPaso(s));
    partes.push(...inspectorArtifact(), ...inspectorPantalla(s));
    partes.push(h('div', { class: 'atajos' }, '⌨ ', h('kbd', {}, 'Doble clic'), ' editar en el lienzo · ', h('kbd', {}, 'Supr'), ' borrar · ', h('kbd', {}, 'Ctrl+D'), ' duplicar · ',
      h('kbd', {}, '←'), h('kbd', {}, '→'), ' pasos · ', h('kbd', {}, '+'), ' nuevo paso · ', h('kbd', {}, 'Esc'), ' deseleccionar · ', h('kbd', {}, 'Ctrl+Z'), ' deshacer'));
  }
  c.replaceChildren(...partes.filter(Boolean));
}

// Campos del objeto, agrupados: contenido · aspecto · avanzado (JSON).
function camposObjeto(o, actual, cambiosPaso, s) {
  const contenido = []; const aspecto = []; const avanzado = [];
  for (const p of propsDe(o.type)) {
    const valor = actual[p.name] ?? (p.name === 'visible' ? true : undefined);
    const alCambiar = (v) => cambiarPropiedad(o.id, p.name, v, `${o.id}.${p.name}.${paso}`);
    let el = AVANZADAS.has(p.name) ? null : campoEspecial(o, p, valor, alCambiar, { objetos: s.objects, cambiarVarias: (c) => cambiarVarias(o.id, c, `${o.id}.varias.${paso}`) });
    if (el === false) continue;
    const especial = !!el;
    el ??= campo(p, valor, alCambiar, { objetos: s.objects });
    if (cambiosPaso.has(p.name)) {
      el.prepend(h('span', { class: 'marca-paso', title: 'Esta propiedad cambia en este paso' }, '● cambia en este paso'));
      el.append(h('button', { class: 'mini', onclick: (e) => { e.preventDefault(); ejecutar('remove_step_change', (d) => { const st = d.screens[pi].steps[paso - 1]; st.changes = st.changes.filter((x) => !(x.object === o.id && x.property === p.name)); }); } }, 'Quitar el cambio de este paso'));
    }
    if (['visible', 'emphasis'].includes(p.name)) aspecto.push(el);
    else if (AVANZADAS.has(p.name) || (!especial && ['lista', 'json'].includes(p.kind))) avanzado.push(el);
    else contenido.push(el);
  }
  const seccion = (titulo, els, abierta) => (els.length ? h('details', { class: 'seccion', open: abierta }, h('summary', {}, titulo), ...els) : null);
  return [
    ...contenido,
    seccion('Aspecto y visibilidad', aspecto, paso > 0 || cambiosPaso.has('visible') || cambiosPaso.has('emphasis')),
    seccion('Avanzado', avanzado, false),
    h('p', { class: 'ayuda' }, ['title', 'text', 'note', 'code', 'choice', 'flashcard'].includes(o.type) ? '✎ Doble clic en el lienzo para editar el texto ahí mismo.' : ''),
  ];
}

function borrarObjeto(s, id) {
  s.objects = s.objects.filter((x) => x.id !== id);
  for (const p of s.steps ?? []) { p.changes = p.changes.filter((x) => x.object !== id); if (p.waitFor === id) delete p.waitFor; }
  s.rules = (s.rules ?? []).filter((r) => r.when?.object !== id).map((r) => ({ ...r, do: r.do.filter((a) => String(a.object ?? '').split('#')[0] !== id) }));
  for (const o of s.objects) {
    if (o.type === 'code') { o.bindings = (o.bindings ?? []).filter((b) => b.object !== id); if (o.output === id) o.output = null; }
    if (o.in === id) s.objects = s.objects.filter((x) => x !== o);
  }
  objSel = null;
}

function inspectorPaso(s) {
  const p = s.steps[paso - 1];
  const upd = (fn, grupo) => ejecutar('set_step', (d) => fn(d.screens[pi].steps[paso - 1]), { grupo, sinInspector: !!grupo });
  const porObjeto = new Map();
  for (const c of p.changes) porObjeto.set(c.object, [...(porObjeto.get(c.object) ?? []), c.property]);
  const PROP = { visible: 'aparece/desaparece', value: 'valor', values: 'valores', activeLine: 'línea activa', emphasis: 'resalte', lines: 'salida', pointers: 'punteros', rows: 'filas', frames: 'marcos' };
  return [
    h('h3', { title: `id: ${p.id}` }, `Paso ${paso}`, p.origin === 'trace' ? h('span', { class: 'tipo' }, 'generado ejecutando el código') : null),
    campo({ name: 'narration', kind: 'texto', label: 'Narración (se muestra y se lee en voz alta)' }, p.narration, (v) => upd((st) => { if (v) st.narration = v; else delete st.narration; }, `${p.id}.narr`)),
    p.narration ? estadoAudio(p.narration) : null,
    campo({ name: 'waitFor', kind: 'ref', label: 'Pregunta: el alumno no avanza hasta resolver…', nullable: true,
      ayuda: 'Elige un ejercicio de esta pantalla para convertir el paso en una pregunta.' }, p.waitFor, (v) => upd((st) => { if (v) st.waitFor = v; else delete st.waitFor; }), { objetos: s.objects.filter((o) => esInteractivo(o.type)) }),
    h('div', { class: 'ayuda' }, p.changes.length
      ? `En este paso cambia: ${[...porObjeto].map(([id, props]) => `${etiquetaObjeto(s.objects.find((o) => o.id === id))} (${props.map((x) => PROP[x] ?? x).join(', ')})`).join(' · ')}`
      : 'Este paso aún no cambia nada: haz clic en un objeto del lienzo y modifícalo.'),
    h('div', { class: 'botones' },
      h('button', { class: 'mini', disabled: paso === 1, onclick: () => ejecutar('move_step', (d) => { const st = d.screens[pi].steps; [st[paso - 2], st[paso - 1]] = [st[paso - 1], st[paso - 2]]; paso--; }) }, '← Antes'),
      h('button', { class: 'mini', disabled: paso === s.steps.length, onclick: () => ejecutar('move_step', (d) => { const st = d.screens[pi].steps; [st[paso], st[paso - 1]] = [st[paso - 1], st[paso]]; paso++; }) }, 'Después →'),
      h('button', { class: 'mini peligro', onclick: () => ejecutar('remove_step', (d) => {
        const sc = d.screens[pi]; const [quitado] = sc.steps.splice(paso - 1, 1);
        sc.rules = (sc.rules ?? []).filter((r) => r.when?.if?.step !== quitado.id).map((r) => ({ ...r, do: r.do.filter((a) => a.step !== quitado.id) }));
        paso--;
      }) }, 'Borrar paso')),
  ];
}

function inspectorPantalla(s) {
  const cambiarLayout = (v) => ejecutar('set_layout', (d) => {
    const sc = d.screens[pi]; sc.layout = v;
    const zonas = LAYOUTS[v].zonas;
    for (const o of sc.objects) if (o.zone && !zonas.includes(o.zone)) o.zone = zonas.includes('bottom') ? 'bottom' : zonas[0]; // recoloca lo que no cabe
  });
  const miniatura = (k) => h('span', { class: `mini-layout ml-${k}`, 'aria-hidden': 'true' }, LAYOUT_INFO[k].zonas.map((z) => h('i', { class: `z-${z}` })));
  const reglas = s.rules ?? [];
  return [
    h('h3', { class: 'seccion-titulo', title: `id: ${s.id}` }, `🖼 Pantalla ${pi + 1} de ${doc().screens.length}`),
    h('div', { class: 'ayuda' }, 'Distribución'),
    h('div', { class: 'layouts', role: 'radiogroup', 'aria-label': 'Distribución de la pantalla' }, Object.keys(LAYOUT_INFO).map((k) => h('button', {
      class: `layout-op ${s.layout === k ? 'activo' : ''}`, role: 'radio', 'aria-checked': s.layout === k, title: LAYOUT_INFO[k].uso,
      onclick: () => s.layout !== k && cambiarLayout(k),
    }, miniatura(k), h('span', {}, LAYOUT_INFO[k].nombre)))),
    h('div', { class: 'ayuda' }, LAYOUT_INFO[s.layout]?.uso ?? ''),
    h('div', { class: 'botones' },
      h('button', { class: 'mini', onclick: () => ejecutar('duplicate_screen', (d) => {
        const copia = structuredClone(d.screens[pi]); copia.id = idLibre(d, 's');
        const mapa = new Map(); for (const o of copia.objects) { const nid = idLibre(d, o.id.replace(/\d+$/, '')); mapa.set(o.id, nid); o.id = nid; d.screens[pi].objects.push({ id: nid }); }
        d.screens[pi].objects = d.screens[pi].objects.filter((o) => o.type);
        const cambiar = (x) => mapa.get(x) ?? x;
        for (const o of copia.objects) { if (o.in) o.in = cambiar(o.in); if (o.output) o.output = cambiar(o.output); (o.bindings ?? []).forEach((b) => { b.object = cambiar(b.object); }); if (o.source) o.source = o.source.replace(/\{\{(\w+)\}\}/g, (_, x) => `{{${cambiar(x)}}}`); }
        for (const p of copia.steps ?? []) { p.id = `${copia.id}_${p.id}`; p.changes.forEach((c) => { c.object = cambiar(c.object); }); if (p.waitFor) p.waitFor = cambiar(p.waitFor); }
        copia.rules = [];
        d.screens.splice(pi + 1, 0, copia); pi++;
      }) }, 'Duplicar pantalla'),
      h('button', { class: 'mini peligro', disabled: doc().screens.length < 2, onclick: () => ejecutar('remove_screen', (d) => { d.screens.splice(pi, 1); pi = Math.max(0, pi - 1); }) }, 'Borrar pantalla')),
    h('details', { class: 'seccion', open: reglas.length > 0 },
      h('summary', {}, `⚡ Reacciones${reglas.length ? ` (${reglas.length})` : ''}`),
      h('p', { class: 'ayuda' }, 'Haz que la pantalla responda a lo que hace el alumno. Por ejemplo: si falla una pregunta, mostrar una nota con una pista.'),
      ...reglas.map((r, i) => h('div', { class: 'regla' }, h('span', {}, describirRegla(r, s)),
        h('button', { class: 'mini', title: 'Quitar esta reacción', onclick: () => ejecutar('remove_rule', (d) => { d.screens[pi].rules.splice(i, 1); }) }, '✕'))),
      constructorRegla(s)),
  ];
}

// ---------- reacciones (reglas) en lenguaje natural ----------
const CUANDO = [
  { v: 'answer:incorrect', t: 'falla', necesita: 'interactivo' },
  { v: 'answer:correct', t: 'acierta', necesita: 'interactivo' },
  { v: 'answer:option', t: 'elige la opción…', necesita: 'choice' },
  { v: 'answer:misconception', t: 'comete el error…', necesita: 'interactivo' },
  { v: 'press', t: 'pulsa el botón', necesita: 'control' },
  { v: 'change', t: 'cambia los datos de', necesita: 'control' },
  { v: 'enter_step', t: 'llega al paso…', necesita: null },
  { v: 'enter_screen', t: 'entra en la pantalla', necesita: null },
  { v: 'hint_requested', t: 'pide una pista', necesita: null },
];
const HAZ = [
  { v: 'show', t: 'mostrar', destino: 'objeto' }, { v: 'hide', t: 'ocultar', destino: 'objeto' }, { v: 'highlight', t: 'resaltar', destino: 'objeto' },
  { v: 'go_to_step', t: 'ir al paso', destino: 'paso' }, { v: 'go_to_screen', t: 'ir a la pantalla', destino: 'pantalla' },
  { v: 'next', t: 'pasar al siguiente paso' }, { v: 'give_hint', t: 'dar una pista' }, { v: 'run', t: 'ejecutar el código', destino: 'codigo' },
  { v: 'complete', t: 'dar el artifact por completado' },
];
const nombrePaso = (s, id) => { const k = (s.steps ?? []).findIndex((p) => p.id === id); return k < 0 ? id : `paso ${k + 1}${s.steps[k].narration ? ` («${s.steps[k].narration.slice(0, 24)}…»)` : ''}`; };
const nombrePantalla = (id) => { const k = doc().screens.findIndex((x) => x.id === id); return k < 0 ? id : `pantalla ${k + 1}`; };

function describirRegla(r, s) {
  const obj = (id) => etiquetaObjeto(s.objects.find((o) => o.id === String(id).split('#')[0])) || id;
  const c = r.when ?? {};
  const cond = c.if;
  let cuando;
  if (c.event === 'answer') {
    const que = cond === 'correct' ? 'acierta' : cond === 'incorrect' ? 'falla' : cond?.option ? `elige la opción «${s.objects.find((o) => o.id === c.object)?.options?.find((x) => x.id === cond.option)?.text ?? cond.option}» en` : cond?.misconception ? `comete el error «${cond.misconception}» en` : 'responde';
    cuando = `el alumno ${que} ${c.object ? obj(c.object) : 'cualquier ejercicio'}`;
  } else {
    cuando = { press: `el alumno pulsa ${obj(c.object)}`, change: `el alumno cambia ${obj(c.object)}`, enter_step: `llega al ${nombrePaso(s, cond?.step)}`, enter_screen: 'entra en la pantalla', hint_requested: 'pide una pista' }[c.event] ?? c.event;
  }
  const hacer = (r.do ?? []).map((a) => {
    const t = HAZ.find((x) => x.v === a.action)?.t ?? a.action;
    return a.object ? `${t} ${obj(a.object)}` : a.step ? `${t} ${nombrePaso(s, a.step).replace(/^paso /, '')}` : a.screen ? `${t} ${nombrePantalla(a.screen).replace(/^pantalla /, '')}` : t;
  }).join(' y ');
  return `Si ${cuando} → ${hacer}`;
}

function constructorRegla(s) {
  const opcion = (v, t) => h('option', { value: v }, t);
  const ev = h('select', {}, CUANDO.map((c) => opcion(c.v, c.t)));
  const obj = h('select');
  const extra = h('select');
  const acc = h('select', {}, HAZ.map((a) => opcion(a.v, a.t)));
  const destino = h('select');
  const candidatos = (necesita) => s.objects.filter((o) => necesita === 'interactivo' ? esInteractivo(o.type) : necesita === 'choice' ? o.type === 'choice' : necesita === 'control' ? o.type === 'control' : false);
  const pintar = () => {
    const c = CUANDO.find((x) => x.v === ev.value);
    const objs = candidatos(c.necesita);
    const antes = obj.value;
    obj.replaceChildren(...objs.map((o) => opcion(o.id, etiquetaObjeto(o))));
    if (objs.some((o) => o.id === antes)) obj.value = antes;
    obj.hidden = !c.necesita;
    const o = s.objects.find((x) => x.id === obj.value);
    const misc = [...new Set([...(o?.options ?? []), ...(o?.knownErrors ?? []), ...(o?.distractors ?? [])].map((x) => x.misconception).filter(Boolean))];
    const extras = c.v === 'answer:option' ? (o?.options ?? []).map((x) => opcion(x.id, `«${x.text}»`))
      : c.v === 'answer:misconception' ? misc.map((m) => opcion(m, m))
        : c.v === 'enter_step' ? (s.steps ?? []).map((p) => opcion(p.id, nombrePaso(s, p.id))) : [];
    extra.replaceChildren(...extras);
    extra.hidden = !extras.length;
    const a = HAZ.find((x) => x.v === acc.value);
    const dest = a.destino === 'objeto' ? s.objects.filter((x) => !x.in).map((x) => opcion(x.id, etiquetaObjeto(x)))
      : a.destino === 'paso' ? (s.steps ?? []).map((p) => opcion(p.id, nombrePaso(s, p.id)))
        : a.destino === 'pantalla' ? doc().screens.map((x) => opcion(x.id, nombrePantalla(x.id)))
          : a.destino === 'codigo' ? s.objects.filter((x) => x.type === 'code').map((x) => opcion(x.id, etiquetaObjeto(x))) : [];
    destino.replaceChildren(...dest);
    destino.hidden = !dest.length;
    boton.disabled = (!!c.necesita && !objs.length) || (['answer:option', 'answer:misconception', 'enter_step'].includes(c.v) && !extras.length) || (!!a.destino && !dest.length);
  };
  const boton = h('button', { class: 'mini', onclick: () => {
    const [evento, cond] = ev.value.split(':');
    const regla = { when: { event: evento }, do: [{ action: acc.value }] };
    if (!obj.hidden && obj.value) regla.when.object = obj.value;
    if (cond === 'correct' || cond === 'incorrect') regla.when.if = cond;
    else if (cond) regla.when.if = { [cond]: extra.value };
    if (evento === 'enter_step') regla.when.if = { step: extra.value };
    const a = regla.do[0];
    const dest = HAZ.find((x) => x.v === acc.value).destino;
    if (dest === 'objeto' || dest === 'codigo') a.object = destino.value;
    if (dest === 'paso') a.step = destino.value;
    if (dest === 'pantalla') a.screen = destino.value;
    ejecutar('add_rule', (d) => { (d.screens[pi].rules ??= []).push(regla); });
  } }, '+ Añadir reacción');
  ev.onchange = pintar; obj.onchange = pintar; acc.onchange = pintar;
  pintar();
  return h('div', { class: 'constructor' },
    h('div', { class: 'fila2' }, 'Si el alumno', ev), h('div', { class: 'fila2' }, obj, extra),
    h('div', { class: 'fila2' }, 'entonces', acc), h('div', { class: 'fila2' }, destino),
    boton);
}

function inspectorArtifact() {
  const d = doc();
  const upd = (fn, grupo) => ejecutar('set_artifact', (x) => fn(x), { grupo, sinInspector: !!grupo });
  const pistas = h('textarea', { rows: 3, placeholder: 'Una pista por línea, de más vaga a más concreta', oninput: (e) => upd((x) => { x.hints = e.target.value.split('\n').filter((l) => l.trim()).map((text, i) => ({ level: i + 1, text })); }, 'hints') });
  pistas.value = (d.hints ?? []).map((p) => p.text).join('\n');
  const segmento = (valor, opciones, al) => h('div', { class: 'segmentos', role: 'radiogroup' }, opciones.map(([v, t]) => h('button', {
    class: `seg ${valor === v ? 'activo' : ''}`, role: 'radio', 'aria-checked': valor === v, onclick: () => valor !== v && al(v),
  }, t)));
  return [
    h('h3', { class: 'seccion-titulo', title: `id: ${d.id}` }, '📄 Este artifact'),
    campo({ name: 'title', kind: 'texto', label: 'Título' }, d.title, (v) => upd((x) => { x.title = v; }, 'title')),
    h('div', { class: 'campo' }, h('span', { class: 'ayuda' }, 'Tipo'),
      segmento(d.kind, [['theory', '📖 Teoría'], ['practice', '🛠 Práctica']], (v) => upd((x) => { x.kind = v; }))),
    campo({ name: 'completion', kind: 'enum', options: ['all_screens', 'all_interactives_solved', 'last_screen'], label: 'Se da por completado…' }, d.completion ?? 'all_screens', (v) => upd((x) => { x.completion = v; })),
    h('details', { class: 'seccion' }, h('summary', {}, 'Pistas y conceptos'),
      h('label', {}, 'Pistas para el alumno', pistas, h('span', { class: 'ayuda' }, 'Salen al pulsar «💡 Pista», en este orden. Que guíen sin dar la respuesta.')),
      campo({ name: 'concepts', kind: 'texto', label: 'Conceptos que trabaja', ayuda: 'Separados por comas. Sirven para agrupar los errores de la clase.' }, (d.concepts ?? []).join(', '), (v) => upd((x) => { x.concepts = v.split(',').map((c) => c.trim()).filter(Boolean); }, 'concepts'))),
    ...panelNarracion(d),
  ];
}

// ---------- narración (ElevenLabs) ----------
// El audio lo genera el profe aquí, una vez; el alumno solo lo reproduce (player/voz.js).
let estadoVozCache = null;
async function firmaActual() {
  estadoVozCache ??= estadoBack();
  return firmaVoz(leerConfigVoz(), await estadoVozCache);
}

function estadoAudio(texto) {
  const estado = h('span', { class: 'ayuda' }, '…');
  void (async () => {
    const firma = await firmaActual();
    estado.textContent = await tieneAudio(texto, firma) ? '✓ Audio de ElevenLabs listo'
      : await tieneAudio(texto) ? 'Tiene audio, pero de otra voz: pulsa «Generar» para rehacerlo' : 'Sin audio generado: se leerá con la voz del navegador';
  })();
  return h('div', { class: 'fila-audio' },
    h('button', { class: 'mini', title: 'Escuchar cómo sonará', onclick: () => reproducir(texto) }, '▶ Escuchar'),
    h('button', { class: 'mini', title: 'Parar', onclick: () => pararVoz() }, '■'), estado);
}

// Genera con barra de progreso; lo usan el panel del artifact y el del curso.
async function generarConProgreso(fragmentos, { boton, progreso, barra }) {
  const firma = await firmaActual();
  boton.disabled = true;
  try {
    const r = await generarVarios(fragmentos, {
      firma,
      alAvanzar: ({ hechos, total, nuevos }) => {
        progreso.textContent = `Preparando el audio… ${hechos}/${total} (${nuevos} generados)`;
        if (barra) barra.style.width = `${total ? (hechos / total) * 100 : 100}%`;
      },
    });
    progreso.textContent = r.errores.length
      ? `⚠ ${r.nuevos} generados, ${r.errores.length} con error: ${r.errores[0].error}`
      : `✓ Listo para los alumnos: ${r.nuevos} generados, ${r.subidos} subidos desde este navegador (gratis), ${r.yaEstaban} ya estaban.`;
    return r;
  } finally {
    boton.disabled = false;
  }
}

function panelNarracion(d) {
  const fragmentos = fragmentosDe(d);
  const caracteres = fragmentos.reduce((n, f) => n + f.texto.length, 0);
  const resumen = h('div', { class: 'ayuda' }, fragmentos.length ? `${fragmentos.length} fragmentos · ${caracteres} caracteres` : 'Este artifact aún no tiene texto que leer: añade una narración a los pasos o textos a las pantallas.');
  const progreso = h('div', { class: 'ayuda progreso-audio' });
  const contar = async () => {
    const firma = await firmaActual();
    const con = (await Promise.all(fragmentos.map((f) => tieneAudio(f.texto, firma)))).filter(Boolean).length;
    if (fragmentos.length) resumen.textContent = `${fragmentos.length} fragmentos · ${caracteres} caracteres · ${con} con audio de esta voz`;
  };
  const generar = h('button', { class: 'mini primario', disabled: !fragmentos.length, onclick: async () => {
    await generarConProgreso(fragmentos, { boton: generar, progreso });
    void contar();
  } }, '🎙 Generar audio con ElevenLabs');
  void contar();
  return [
    h('h3', { class: 'seccion-titulo' }, '🔊 Narración', h('span', { class: 'tipo' }, 'ElevenLabs')),
    resumen,
    h('div', { class: 'botones' }, generar,
      h('button', { class: 'mini', disabled: !fragmentos.length, onclick: () => reproducir(fragmentos[0].texto) }, '▶ Escuchar el inicio'),
      h('button', { class: 'mini', title: 'Configurar la voz', onclick: configurarVoz }, '⚙ Voz')),
    progreso,
    fragmentos.length ? h('details', { class: 'seccion' }, h('summary', {}, 'Guion de narración'),
      h('ol', { class: 'guion' }, fragmentos.map((f) => h('li', {}, h('small', {}, f.donde), ' ', f.texto)))) : null,
  ];
}

// Audio de toda la asignatura de una vez: todos sus niveles (el document de cada uno se pide al back).
function panelAudioCurso() {
  const resumen = h('p', { class: 'ayuda' }, 'Calculando…');
  const lista = h('ul', { class: 'lista-audio' });
  const progreso = h('div', { class: 'ayuda' });
  const barra = h('div');
  const niveles = () => todosTemas().flatMap((t) => t.artifacts.map((a) => ({ ...a, tema: t })));
  let fragmentos = [];
  const pintar = async () => {
    const firma = await firmaActual();
    const filas = [];
    fragmentos = [];
    for (const nivel of niveles()) {
      const a = await cargarDoc(nivel.id).catch(() => null);
      const fr = a?.document ? fragmentosDe(a.document) : [];
      fragmentos.push(...fr);
      const con = (await Promise.all(fr.map((f) => tieneAudio(f.texto, firma)))).filter(Boolean).length;
      filas.push({ a: nivel, total: fr.length, con });
    }
    const total = filas.reduce((n, f) => n + f.total, 0);
    const hechos = filas.reduce((n, f) => n + f.con, 0);
    const caracteres = fragmentos.reduce((n, f) => n + f.texto.length, 0);
    resumen.textContent = `${filas.length} niveles · ${total} fragmentos · ${caracteres} caracteres · faltan ${total - hechos}`;
    lista.replaceChildren(...filas.map(({ a, total: t, con }) => h('li', { class: !t ? 'sin' : con === t ? 'ok' : '' },
      h('span', {}, a.title), h('small', {}, a.tema.title), h('b', {}, !t ? 'sin texto' : con === t ? '✓' : `${con}/${t}`))));
    generar.disabled = total === hechos;
  };
  const generar = h('button', { class: 'primario', disabled: true, onclick: async () => {
    await generarConProgreso(fragmentos, { boton: generar, progreso, barra });
    void pintar();
  } }, '🎙 Generar lo que falta');
  void pintar();
  abrirModal('Audio de toda la asignatura', h('div', { class: 'form-ia' },
    h('p', { class: 'ayuda' }, 'Genera con ElevenLabs la narración de todos los niveles, 3 a la vez. Solo se genera lo que falta o lo que se hizo con otra voz.'),
    resumen, lista,
    h('div', { class: 'progreso-curso' }, barra), progreso,
    h('div', { class: 'botones' }, h('button', { class: 'mini', onclick: configurarVoz }, '⚙ Voz'), generar)));
}

async function configurarVoz() {
  const c = leerConfigVoz();
  estadoVozCache = estadoBack();
  const e = await estadoVozCache;
  const voz = h('input', { class: 'mono', value: c.voiceId, placeholder: e.voice_id ? `${e.voice_id} (la del back)` : 'la del back' });
  const modelo = h('select', {}, h('option', { value: '' }, 'El del back (eleven_multilingual_v2)'),
    ['eleven_multilingual_v2', 'eleven_flash_v2_5', 'eleven_turbo_v2_5'].map((m) => h('option', { value: m, selected: m === c.modelo }, m)));
  abrirModal('Configurar la voz (ElevenLabs)', h('div', { class: 'form-ia' },
    h('div', { class: `estado-servicio ${e.elevenlabs ? 'ok' : 'mal'}` }, e.elevenlabs ? '✓ ElevenLabs configurado en el back'
      : e.conectado ? '✗ Falta ELEVEN_LABS_KEY en back/.env' : '✗ Back sin conexión: cd back && uv run python -m uvicorn app.main:app --reload'),
    h('p', { class: 'ayuda' }, 'El audio lo genera el back con su clave. El alumno solo reproduce el audio ya generado.'),
    h('label', {}, 'ID de la voz (opcional)', voz, h('span', { class: 'ayuda' }, 'Cópialo de la biblioteca de voces de ElevenLabs. Con el modelo multilingüe, cualquier voz habla en español.')),
    h('label', {}, 'Modelo', modelo),
    h('div', { class: 'botones' }, h('button', { class: 'primario', onclick: () => {
      guardarConfigVoz({ voiceId: voz.value.trim(), modelo: modelo.value });
      estadoVozCache = null;
      cerrarModal(); pintarInspector();
    } }, 'Guardar'))));
}

// ---------- modo prueba ----------
function alternarPrueba() {
  modoLienzo = modoLienzo === 'editor' ? 'preview' : 'editor';
  $('#probar').textContent = modoLienzo === 'editor' ? '▶ Probar como alumno' : '◼ Volver al editor';
  $('#eventos').hidden = modoLienzo === 'editor';
  $('#eventos').replaceChildren(h('div', {}, '# eventos que el player envía a la plataforma'));
  iniciarPlayer();
  refrescar();
}

// ---------- modal ----------
export function abrirModal(titulo, contenido) { $('#modal-titulo').textContent = titulo; $('#modal-cuerpo').replaceChildren(contenido); $('#modal').showModal(); }
export function cerrarModal() { $('#modal').close(); }

// ---------- arranque ----------
$('#deshacer').onclick = deshacer;
$('#rehacer').onclick = rehacer;
$('#probar').onclick = alternarPrueba;
$('#ver-json').onclick = () => doc() && abrirModal('JSON del artifact (solo para depurar)', h('pre', {}, JSON.stringify(doc(), null, 2)));
$('#usuario').textContent = usuario.name;
$('#salir').onclick = async () => { await volcar(); await back.salir(); location.reload(); };
$('#guardado').onclick = () => { if (errorGuardado) volcar(); };
// Atajos: también llegan desde el lienzo (el player reenvía las teclas en modo editor).
function atajo({ key, ctrl, shift }) {
  if (modoLienzo !== 'editor' || !doc()) return false;
  const k = key.toLowerCase();
  if (ctrl && k === 'z') { if (shift) rehacer(); else deshacer(); return true; }
  if (ctrl && k === 'y') { rehacer(); return true; }
  if (ctrl && k === 'd' && objSel && paso === 0) {
    const o = pantalla().objects.find((x) => x.id === objSel);
    ejecutar('duplicate_object', (d) => { const sc = d.screens[pi]; const copia = { ...structuredClone(o), id: idLibre(d, o.id.replace(/\d+$/, '')) }; sc.objects.splice(sc.objects.findIndex((x) => x.id === o.id) + 1, 0, copia); objSel = copia.id; });
    return true;
  }
  if (ctrl) return false;
  if ((key === 'Delete' || key === 'Backspace') && objSel) { ejecutar('remove_object', (d) => borrarObjeto(d.screens[pi], objSel)); return true; }
  if (key === 'Escape') { objSel = null; aPlayer({ type: 'select', object: null }); pintarInspector(); return true; }
  if (key === 'ArrowRight' && paso < (pantalla().steps?.length ?? 0)) { paso++; refrescar(); return true; }
  if (key === 'ArrowLeft' && paso > 0) { paso--; refrescar(); return true; }
  if (key === '+' ) { ejecutar('add_step', (d) => { const st = d.screens[pi].steps ??= []; st.splice(paso, 0, { id: idLibre(d, 't'), origin: 'manual', changes: [] }); paso++; }); return true; }
  return false;
}
addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || $('#modal').open) return;
  if (atajo({ key: e.key, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })) e.preventDefault();
});

ia = montarChat($('#chat'), {
  documento: doc,
  artId: () => artId,
  seleccion: () => (objSel && !propuesta ? pantalla()?.objects.find((o) => o.id === objSel) ?? null : null),
  temaActual: () => buscarArt(artId).tema ?? todosTemas()[0],
  material: () => temasIA?.chatMaterials() ?? null,
  generarTema: temasIA ? (tema, pedido) => temasIA.openGenerate(tema, { prompt: pedido, auto: true }) : null,
  mostrarPropuesta,
  aceptar: (id) => aceptarPropuesta(id),
  descartar: (id) => descartarPropuesta(true, id),
  deseleccionar: () => { objSel = null; aPlayer({ type: 'select', object: null }); pintarInspector(); ia.actualizar(); },
  abrirModal,
  cerrarModal,
  h,
});
// ---------- pestañas: ✏️ Contenido · 📊 Mi clase ----------
const clase = montarClase($('#clase'), {
  h,
  subjectId: asig ? subjectId : null,
  crearRefuerzo: (texto, refuerzo = null) => {
    cambiarPestana('contenido');
    const tema = refuerzo ? buscarArt(refuerzo.despuesDe).tema : null;
    if (!tema) return ia.escribir(texto);
    ia.crear(tema, texto, refuerzo);
  },
  abrirArtifact: (id) => { cambiarPestana('contenido'); if (id && buscarArt(id).art) seleccionarArt(id); },
});
function cambiarPestana(p) {
  const enClase = p === 'clase';
  document.body.classList.toggle('modo-clase', enClase);
  $('#clase').hidden = !enClase;
  $('#tab-contenido').classList.toggle('activa', !enClase); $('#tab-contenido').setAttribute('aria-pressed', String(!enClase));
  $('#tab-clase').classList.toggle('activa', enClase); $('#tab-clase').setAttribute('aria-pressed', String(enClase));
  try { localStorage.setItem('aula-editor.pestana', p); } catch { /* */ }
  if (enClase) clase.activar(); else refrescar();
}
$('#tab-contenido').onclick = () => cambiarPestana('contenido');
$('#tab-clase').onclick = () => cambiarPestana('clase');
// Mensajes de alumnos sin leer: aviso en la pestaña aunque estés editando contenido.
function avisoMensajes() {
  const n = mensajesChat.totalNoLeidos();
  $('#tab-clase-aviso').hidden = !n;
  $('#tab-clase-aviso').textContent = n;
}
mensajesChat.alCambiar(avisoMensajes);
if (asig) mensajesChat.iniciar(subjectId);
avisoMensajes();

refrescar();
// Se abre en «Mi clase» si la URL lo pide (botón del menú del profe) o si fue la última pestaña usada.
const pestanaInicial = parametros.get('tab') ?? (() => { try { return localStorage.getItem('aula-editor.pestana'); } catch { return null; } })();
if (pestanaInicial === 'clase') cambiarPestana('clase');
// El player puede haber enviado "ready" antes de que este script escuchara: le preguntamos.
lienzo.contentWindow?.postMessage({ type: 'ping' }, '*');
lienzo.addEventListener('load', () => lienzo.contentWindow.postMessage({ type: 'ping' }, '*'));
