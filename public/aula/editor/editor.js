// Editor del profe (ARTIFACT_SPEC §11). El profe nunca ve el JSON: cada parte de
// la interfaz edita una parte del documento a través de comandos (con deshacer).
// El lienzo es el propio player en modo "editor".
import { CATALOGO, FAMILIAS, LAYOUTS, FORMATO, propsDe, objetoNuevo, esInteractivo, EVENTOS_REGLA, ACCIONES_REGLA } from '../schema/catalogo.js';
import { validar } from '../schema/validar.js';
import { estadoPantalla } from '../schema/estado.js';
import { PLANTILLAS } from '../examples/index.js';
import * as back from '../datos.js';
import { montarChat } from './ia.js';
import { campoEspecial, AVANZADAS } from './campos.js';
import { ejecutarPython, entradasDe, soloEntradas, pasosDesdeTraza } from '../player/runner.js';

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
        h('a', { href: '/join', target: '_top' }, 'Soy alumno: ir a jugar')];
      else partes = [h('p', { class: 'aviso-acceso' }, `Has entrado como alumno (${u.name}). El editor es solo para profes: entra con una cuenta de profe.`),
        h('button', { class: 'primario', onclick: async () => { await back.salir(); pintar(null); } }, 'Cambiar de cuenta'),
        h('a', { href: '/join', target: '_top' }, 'Ir a jugar')];
      caja.replaceChildren(h('div', { class: 'acceso-caja' },
        h('strong', { class: 'acceso-marca' }, 'Editor de contenidos'),
        h('h1', { id: 'acceso-titulo' }, 'Entra como profe'),
        h('p', { class: 'ayuda' }, 'Tus asignaturas, temas y artifacts se guardan en el servidor. Cada tema es una isla del archipiélago de tus alumnos.'),
        h('div', { class: 'acceso-botones' }, partes),
        error && h('p', { class: 'error-api', role: 'alert' }, error)));
    };
    pintar(inicial);
  });
}
const usuario = await acceso();

// Asignaturas del profe con sus temas y artifacts, tal y como los da el back (public/aula/datos.js).
let datos = { subjects: [] };
let errorCarga = '';
try { datos = await back.cargarDatos(); } catch (e) { errorCarga = e.message; }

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

const todosTemas = () => datos.subjects.flatMap((s) => s.topics);
const buscarArt = (id) => {
  for (const t of todosTemas()) { const a = t.artifacts.find((x) => x.id === id); if (a) return { tema: t, art: a }; }
  return {};
};

// ---------- estado del editor ----------
let artId = todosTemas()[0]?.artifacts[0]?.id ?? null;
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

function pintarArbol() {
  const raiz = $('#arbol');
  raiz.replaceChildren(
    ...(errorCarga ? [h('p', { class: 'error-carga', role: 'alert' }, `No se han podido cargar tus asignaturas. ${errorCarga}`)] : []),
    ...datos.subjects.map((s) => h('div', { class: 'asig' },
      h('div', { class: 'asig-cab' }, h('span', {}, '📚'), h('span', { class: 'nombre' }, s.title),
        h('button', { class: 'mini', title: 'Renombrar asignatura', onclick: () => renombrar(s, back.editarAsignatura) }, '✎'),
        h('button', { class: 'mini', title: 'Borrar asignatura', onclick: () => borrarAsig(s) }, '🗑')),
      h('div', { class: 'codigo-union', title: 'Los alumnos entran en /join con este código' }, 'Código de clase: ', h('b', {}, s.join_code)),
      h('a', { class: 'btn-mapa', href: `/w/${s.id}`, target: '_blank', rel: 'noopener', title: 'Abre el mapa de los alumnos (tú no tienes bloqueos)' },
        '🏝 Ver archipiélago', h('small', {}, `${s.topics.length} ${s.topics.length === 1 ? 'isla' : 'islas'} · ${s.topics.reduce((n, t) => n + t.artifacts.length, 0)} puestos`)),
      s.topics.map((t, ti) => h('div', { class: 'tema' },
        h('div', { class: 'fila fila-tema', title: `Isla ${ti + 1} del mapa` }, h('span', { class: 'nombre' }, t.title), h('span', { class: 'acc' },
          h('button', { title: 'Subir', onclick: () => mover(s.topics, ti, -1, (ids) => back.ordenarTemas(s.id, ids)) }, '↑'),
          h('button', { title: 'Renombrar', onclick: () => renombrar(t, back.editarTema) }, '✎'),
          h('button', { title: 'Borrar tema', onclick: () => borrarTema(s, t) }, '🗑'))),
        t.artifacts.map((a, ai) => h('div', { class: `fila fila-art ${a.id === artId ? 'sel' : ''}`, onclick: () => seleccionarArt(a.id) },
          h('span', { class: 'nombre', title: a.title }, a.title),
          a.prerequisite_ids.length ? h('span', { class: 'chip prerreq', title: `Exige ${a.prerequisite_ids.length} artifact(s) antes` }, `🔗${a.prerequisite_ids.length}`) : null,
          h('span', { class: `chip ${a.kind}` }, a.kind === 'theory' ? 'teoría' : 'práctica'),
          h('span', { class: 'acc' },
            h('button', { title: 'Subir', onclick: (e) => { e.stopPropagation(); mover(t.artifacts, ai, -1, (ids) => back.ordenarArtifacts(t.id, ids)); } }, '↑'),
            h('button', { title: 'Prerrequisitos y tema', onclick: (e) => { e.stopPropagation(); panelAjustes(s, t, a); } }, '🔗'),
            h('button', { title: 'Duplicar', onclick: (e) => { e.stopPropagation(); duplicarArt(t, a); } }, '⧉'),
            h('button', { title: 'Borrar', onclick: (e) => { e.stopPropagation(); borrarArt(t, a); } }, '🗑')))),
        h('div', { class: 'anadir', onclick: () => galeria(t) }, '+ Artifact'))),
      h('div', { class: 'anadir', style: 'padding-left:6px', onclick: () => nuevoTema(s) }, '+ Tema (isla nueva)'))),
    h('div', { class: 'anadir anadir-asig', onclick: nuevaAsig }, '+ Asignatura'));
}

// Prerrequisitos (otros artifacts de la misma asignatura) y tema del artifact. Los errores 422 se ven aquí.
function panelAjustes(s, t, a) {
  const marcados = new Set(a.prerequisite_ids);
  const tema = h('select', {}, s.topics.map((x, i) => h('option', { value: x.id, selected: x.id === t.id }, `Isla ${i + 1} · ${x.title}`)));
  const error = h('p', { class: 'error-api', role: 'alert' });
  const boton = h('button', { class: 'primario', onclick: async () => {
    boton.disabled = true; error.textContent = '';
    // Este PUT ya lleva el documento: si tenía cambios sin guardar, van con él.
    const pendiente = pendientes.delete(a.id);
    try {
      let r = await back.guardarArtifact(a.id, a.document, [...marcados]);
      if (tema.value !== t.id) {
        r = await back.moverArtifact(a.id, tema.value);
        t.artifacts.splice(t.artifacts.indexOf(a), 1);
        s.topics.find((x) => x.id === tema.value).artifacts.push(a);
      }
      Object.assign(a, { title: r.title, kind: r.kind, topic_id: r.topic_id, prerequisite_ids: r.prerequisite_ids });
      cerrarModal(); refrescar();
    } catch (e) { if (pendiente) guardar(a); error.textContent = e.message; boton.disabled = false; }
  } }, 'Guardar');
  abrirModal(`Ajustes de «${a.title}»`, h('div', { class: 'ajustes' },
    h('label', {}, 'Tema (isla del mapa)', tema),
    h('div', { class: 'prerreqs' },
      h('strong', {}, 'Prerrequisitos'),
      h('p', { class: 'ayuda' }, 'El alumno no podrá entrar en este puesto hasta completar los que marques. Además, cada isla se abre al completar la anterior.'),
      s.topics.map((x, i) => {
        const otros = x.artifacts.filter((o) => o.id !== a.id);
        return otros.length ? h('fieldset', {}, h('legend', {}, `Isla ${i + 1} · ${x.title}`), otros.map((o) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: marcados.has(o.id), onchange: (e) => { if (e.target.checked) marcados.add(o.id); else marcados.delete(o.id); } }), o.title))) : null;
      })),
    error,
    h('div', { class: 'botones' }, h('button', { onclick: cerrarModal }, 'Cancelar'), boton)));
}

async function nuevaAsig() {
  const n = prompt('Nombre de la asignatura')?.trim();
  if (!n) return;
  const r = await intentar(() => back.crearAsignatura(n));
  if (r) { datos.subjects.unshift({ ...r, topics: [] }); errorCarga = ''; refrescar(); }
}
async function borrarAsig(s) {
  if (!confirm(`¿Borrar la asignatura «${s.title}» con todos sus temas, artifacts y el progreso de sus alumnos?`)) return;
  try { await back.borrarAsignatura(s.id); } catch (e) { return avisar(e.message); }
  datos.subjects.splice(datos.subjects.indexOf(s), 1);
  for (const a of s.topics.flatMap((t) => t.artifacts)) pendientes.delete(a.id);
  if (!buscarArt(artId).art) artId = todosTemas().flatMap((x) => x.artifacts)[0]?.id ?? null;
  refrescar(); iniciarPlayer();
}
async function nuevoTema(s) {
  const n = prompt('Nombre del tema (será una isla nueva del mapa)')?.trim();
  if (!n) return;
  const r = await intentar(() => back.crearTema(s.id, n));
  if (r) { s.topics.push({ ...r, artifacts: [] }); refrescar(); }
}
async function borrarTema(s, t) {
  if (!confirm(`¿Borrar el tema «${t.title}» y sus artifacts?`)) return;
  try { await back.borrarTema(t.id); } catch (e) { return avisar(e.message); }
  s.topics.splice(s.topics.indexOf(t), 1);
  for (const a of t.artifacts) pendientes.delete(a.id);
  if (!buscarArt(artId).art) artId = todosTemas().flatMap((x) => x.artifacts)[0]?.id ?? null;
  refrescar(); iniciarPlayer();
}
async function renombrar(x, editar) {
  const n = prompt('Nuevo nombre', x.title)?.trim();
  if (!n || n === x.title) return;
  const r = await intentar(() => editar(x.id, { title: n }));
  if (r) { x.title = r.title; refrescar(); }
}
async function mover(lista, i, d, ordenar) {
  const j = i + d; if (j < 0 || j >= lista.length) return;
  [lista[i], lista[j]] = [lista[j], lista[i]]; refrescar();
  if (!(await intentar(() => ordenar(lista.map((x) => x.id))))) { [lista[i], lista[j]] = [lista[j], lista[i]]; refrescar(); }
}
function seleccionarArt(id) { descartarPropuesta(false); artId = id; pi = 0; paso = 0; objSel = null; if (modoLienzo !== 'editor') alternarPrueba(); refrescar(); iniciarPlayer(); }
async function duplicarArt(t, a) {
  const copia = structuredClone(a.document); copia.id = uid('art'); copia.title = `${a.title} (copia)`;
  const r = await intentar(() => back.crearArtifact(t.id, copia, a.prerequisite_ids));
  if (!r) return;
  // El back lo pone al final: se recoloca justo detrás del original.
  t.artifacts.splice(t.artifacts.indexOf(a) + 1, 0, r);
  await intentar(() => back.ordenarArtifacts(t.id, t.artifacts.map((x) => x.id)));
  seleccionarArt(r.id);
}
async function borrarArt(t, a) {
  if (!confirm(`¿Borrar «${a.title}»?`)) return;
  try { await back.borrarArtifact(a.id); } catch (e) { return avisar(e.message); }
  t.artifacts.splice(t.artifacts.indexOf(a), 1);
  pendientes.delete(a.id);
  for (const x of todosTemas().flatMap((y) => y.artifacts)) x.prerequisite_ids = x.prerequisite_ids.filter((p) => p !== a.id);
  if (a.id === artId) artId = todosTemas().flatMap((x) => x.artifacts)[0]?.id ?? null;
  refrescar(); iniciarPlayer();
}
/** Crea el artifact en el back (plantilla, lienzo en blanco o propuesta de la IA) y lo abre. */
export async function anadirArtifact(tema, documento) {
  if (!tema) return avisar('Crea antes un tema donde poner el artifact.');
  documento.id = uid('art');
  const r = await intentar(() => back.crearArtifact(tema.id, documento));
  if (!r) return;
  tema.artifacts.push(r); seleccionarArt(r.id);
}

function galeria(tema) {
  const vacio = () => ({
    format: FORMATO, id: '', title: 'Nuevo artifact', kind: 'theory', concepts: [], language: 'python', completion: 'all_screens', hints: [],
    screens: [{ id: 's1', layout: 'simple', objects: [{ id: 'h1', type: 'title', zone: 'main', content: 'Nuevo artifact' }], steps: [], rules: [] }],
  });
  const pedido = h('textarea', { rows: 2, placeholder: 'Ej.: una traza de un bucle que cuente los pares de una lista, con una pregunta a mitad' });
  const crearIA = () => { const t = pedido.value.trim(); if (!t) return pedido.focus(); cerrarModal(); ia.crear(tema, t); };
  pedido.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); crearIA(); } };
  abrirModal(`Nuevo artifact en «${tema.title}»`, h('div', { class: 'galeria' },
    h('div', { class: 'crear-ia' }, h('strong', {}, '✦ Descríbelo y la IA lo crea'), pedido,
      h('div', { class: 'botones' }, h('button', { class: 'ia', onclick: crearIA }, 'Crear con IA'), h('span', { class: 'ayuda' }, 'Verás la propuesta en el lienzo antes de añadirla.'))),
    h('div', { class: 'galeria-sep' }, 'o empieza desde una plantilla'),
    h('button', { onclick: () => { cerrarModal(); anadirArtifact(tema, vacio()); } }, h('strong', {}, 'Lienzo en blanco'), h('small', {}, 'Una pantalla simple con un título.')),
    PLANTILLAS.map((p) => h('button', { onclick: async () => { cerrarModal(); anadirArtifact(tema, await back.cargarPlantilla(p.archivo)); } }, h('strong', {}, p.nombre), h('small', {}, p.descripcion)))));
}

function pintarPantallas() {
  const c = $('#pantallas');
  if (!doc()) return c.replaceChildren(h('span', { class: 'vacio' }, 'Crea o elige un artifact en el árbol.'));
  c.replaceChildren(
    ...docVisible().screens.map((s, i) => h('button', { class: `pest mini ${i === pi ? 'activa' : ''}`, onclick: () => { pi = i; paso = 0; objSel = null; refrescar(); } }, `Pantalla ${i + 1}`, h('span', { class: 'ayuda' }, ` · ${s.layout}`))),
    h('button', { class: 'mini', title: 'Añadir pantalla', onclick: () => ejecutar('add_screen', (d) => { d.screens.splice(pi + 1, 0, { id: idLibre(d, 's'), layout: 'simple', objects: [], steps: [], rules: [] }); pi++; paso = 0; }) }, '+ Pantalla'),
    modoLienzo === 'editor'
      ? h('span', { class: 'acciones-lienzo' },
        h('button', { class: `mini btn-props ${verPropiedades ? 'activa' : ''}`, title: 'Mostrar u ocultar las propiedades', onclick: alternarPropiedades }, '☰ Propiedades'),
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
  else anadirArtifact(p.tema, p.doc);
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
function campo(prop, valor, alCambiar, { objetos = [], deshabilitado = false } = {}) {
  const etiqueta = prop.label ?? prop.name;
  const ayuda = prop.ayuda ? h('span', { class: 'ayuda' }, prop.ayuda) : null;
  switch (prop.kind) {
    case 'bool':
      return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!valor, disabled: deshabilitado, onchange: (e) => alCambiar(e.target.checked) }), etiqueta);
    case 'enum':
      return h('label', {}, etiqueta, h('select', { disabled: deshabilitado, onchange: (e) => alCambiar(e.target.value) }, prop.options.map((o) => h('option', { value: o, selected: o === valor }, o))));
    case 'ref': {
      const candidatos = objetos.filter((o) => !prop.refTipo || o.type === prop.refTipo);
      return h('label', {}, etiqueta, h('select', { disabled: deshabilitado, onchange: (e) => alCambiar(e.target.value || null) },
        h('option', { value: '' }, '(ninguno)'), candidatos.map((o) => h('option', { value: o.id, selected: o.id === valor }, `${o.id} · ${CATALOGO[o.type]?.nombre}`))));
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
  const partes = [h('button', { class: 'cerrar-cajon', title: 'Ocultar propiedades', 'aria-label': 'Ocultar propiedades', onclick: alternarPropiedades }, '✕')];
  if (paso > 0) partes.push(h('div', { class: 'grabando-aviso' }, `● Grabando el paso ${paso}. Los cambios se guardan como cambios de este paso (no en el estado inicial).`));

  if (o) {
    const actual = estado.get(o.id);
    const cambiosPaso = paso > 0 ? new Set(s.steps[paso - 1].changes.filter((x) => x.object === o.id).map((x) => x.property)) : new Set();
    const def = CATALOGO[o.type];
    partes.push(
      h('h3', { class: 'cab-obj' }, h('span', { class: 'ico' }, ICONOS[o.type]), def.nombre, h('span', { class: 'tipo' }, o.id)),
      h('div', { class: 'botones' },
        h('button', { class: 'mini', onclick: () => { objSel = null; aPlayer({ type: 'select', object: null }); pintarInspector(); ia?.actualizar(); } }, '← Pantalla'),
        h('button', { class: 'mini btn-ia', title: 'Pide a la IA cambios sobre este objeto', onclick: () => ia.enfocar() }, '✦ Pedir a la IA'),
        h('button', { class: 'mini', disabled: paso > 0, onclick: () => ejecutar('duplicate_object', (d) => { const sc = d.screens[pi]; const copia = { ...structuredClone(o), id: idLibre(d, o.id.replace(/\d+$/, '')) }; sc.objects.splice(sc.objects.indexOf(sc.objects.find((x) => x.id === o.id)) + 1, 0, copia); objSel = copia.id; }) }, 'Duplicar'),
        h('button', { class: 'mini peligro', onclick: () => ejecutar('remove_object', (d) => borrarObjeto(d.screens[pi], o.id)) }, 'Borrar')),
      o.in != null ? null : campo({ name: 'zone', kind: 'enum', options: LAYOUTS[s.layout].zonas, label: 'Zona' }, o.zone, (v) => ejecutar('set_property', (d) => { d.screens[pi].objects.find((x) => x.id === o.id).zone = v; }), { deshabilitado: paso > 0 }),
      ...camposObjeto(o, actual, cambiosPaso, s));
  } else {
    if (paso > 0) partes.push(...inspectorPaso(s));
    partes.push(...inspectorPantalla(s), ...inspectorArtifact());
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
  return [
    h('h3', {}, `Paso ${paso}`, h('span', { class: 'tipo' }, `${p.id} · ${p.origin ?? 'manual'}`)),
    campo({ name: 'narration', kind: 'texto', label: 'Narración (barra inferior)' }, p.narration, (v) => upd((st) => { if (v) st.narration = v; else delete st.narration; }, `${p.id}.narr`)),
    campo({ name: 'waitFor', kind: 'ref', label: 'Convertir en pregunta: esperar a que se resuelva', nullable: true }, p.waitFor, (v) => upd((st) => { if (v) st.waitFor = v; else delete st.waitFor; }), { objetos: s.objects.filter((o) => esInteractivo(o.type)) }),
    h('div', { class: 'ayuda' }, p.changes.length ? `Cambios: ${p.changes.map((c) => `${c.object}.${c.property} = ${JSON.stringify(c.value)}`).join(' · ')}` : 'Este paso aún no cambia nada: selecciona un objeto en el lienzo y edítalo.'),
    h('div', { class: 'botones' },
      h('button', { class: 'mini', disabled: paso === 1, onclick: () => ejecutar('move_step', (d) => { const st = d.screens[pi].steps; [st[paso - 2], st[paso - 1]] = [st[paso - 1], st[paso - 2]]; paso--; }) }, '← Mover'),
      h('button', { class: 'mini', disabled: paso === s.steps.length, onclick: () => ejecutar('move_step', (d) => { const st = d.screens[pi].steps; [st[paso], st[paso - 1]] = [st[paso - 1], st[paso]]; paso++; }) }, 'Mover →'),
      h('button', { class: 'mini peligro', onclick: () => ejecutar('remove_step', (d) => {
        const sc = d.screens[pi]; const [quitado] = sc.steps.splice(paso - 1, 1);
        sc.rules = (sc.rules ?? []).filter((r) => r.when?.if?.step !== quitado.id).map((r) => ({ ...r, do: r.do.filter((a) => a.step !== quitado.id) }));
        paso--;
      }) }, 'Borrar paso')),
  ];
}

function inspectorPantalla(s) {
  const interactivos = s.objects.filter((o) => esInteractivo(o.type));
  return [
    h('h3', {}, `Pantalla ${pi + 1}`, h('span', { class: 'tipo' }, s.id)),
    campo({ name: 'layout', kind: 'enum', options: Object.keys(LAYOUTS), label: 'Layout' }, s.layout, (v) => ejecutar('set_layout', (d) => {
      const sc = d.screens[pi]; sc.layout = v;
      const zonas = LAYOUTS[v].zonas;
      for (const o of sc.objects) if (o.zone && !zonas.includes(o.zone)) o.zone = zonas[0]; // recoloca lo que no cabe
    })),
    h('div', { class: 'ayuda' }, LAYOUTS[s.layout].uso),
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
    h('h3', {}, 'Reglas', h('span', { class: 'tipo' }, 'cuando… haz…')),
    ...(s.rules ?? []).map((r, i) => h('div', { class: 'regla' }, h('span', {}, describirRegla(r)),
      h('button', { class: 'mini', onclick: () => ejecutar('remove_rule', (d) => { d.screens[pi].rules.splice(i, 1); }) }, '✕'))),
    constructorRegla(s, interactivos),
  ];
}

function describirRegla(r) {
  const cond = r.when.if == null ? '' : typeof r.when.if === 'string' ? ` (${r.when.if})` : ` (${Object.entries(r.when.if).map(([k, v]) => `${k}=${v}`).join(', ')})`;
  return `Cuando ${r.when.event}${r.when.object ? ` en ${r.when.object}` : ''}${cond} → ${r.do.map((a) => `${a.action}${a.object ? ` ${a.object}` : ''}${a.step ? ` ${a.step}` : ''}${a.screen ? ` ${a.screen}` : ''}`).join(', ')}`;
}

function constructorRegla(s, interactivos) {
  const ev = h('select', {}, EVENTOS_REGLA.map((e) => h('option', { value: e }, e)));
  const obj = h('select', {}, h('option', { value: '' }, '(cualquiera)'), s.objects.map((o) => h('option', { value: o.id }, o.id)));
  const cond = h('select', {}, ['', 'correct', 'incorrect', 'option', 'misconception', 'step'].map((c) => h('option', { value: c }, c || '(siempre)')));
  const condValor = h('input', { placeholder: 'valor', style: 'width:90px' });
  const acc = h('select', {}, ACCIONES_REGLA.filter((a) => !['run', 'generate_trace', 'set'].includes(a)).map((a) => h('option', { value: a }, a)));
  const destino = h('select');
  const pintarDestino = () => {
    const a = acc.value;
    const opciones = ['show', 'hide', 'highlight'].includes(a) ? s.objects.map((o) => o.id) : a === 'go_to_step' ? (s.steps ?? []).map((p) => p.id) : a === 'go_to_screen' ? doc().screens.map((x) => x.id) : [];
    destino.replaceChildren(...opciones.map((x) => h('option', { value: x }, x)));
    destino.hidden = !opciones.length;
  };
  acc.onchange = pintarDestino; pintarDestino();
  if (interactivos[0]) { ev.value = 'answer'; obj.value = interactivos[0].id; }
  return h('div', { class: 'constructor' },
    h('div', { class: 'fila2' }, 'Cuando', ev, 'en', obj),
    h('div', { class: 'fila2' }, 'si', cond, condValor),
    h('div', { class: 'fila2' }, 'haz', acc, destino),
    h('button', { class: 'mini', onclick: () => {
      const regla = { when: { event: ev.value }, do: [{ action: acc.value }] };
      if (obj.value) regla.when.object = obj.value;
      if (cond.value === 'correct' || cond.value === 'incorrect') regla.when.if = cond.value;
      else if (cond.value) regla.when.if = { [cond.value]: condValor.value.trim() };
      const a = regla.do[0];
      if (['show', 'hide', 'highlight'].includes(a.action)) a.object = destino.value;
      if (a.action === 'go_to_step') a.step = destino.value;
      if (a.action === 'go_to_screen') a.screen = destino.value;
      ejecutar('add_rule', (d) => { (d.screens[pi].rules ??= []).push(regla); });
    } }, '+ Añadir regla'));
}

function inspectorArtifact() {
  const d = doc();
  const upd = (fn, grupo) => ejecutar('set_artifact', (x) => fn(x), { grupo, sinInspector: !!grupo });
  const pistas = h('textarea', { rows: 3, oninput: (e) => upd((x) => { x.hints = e.target.value.split('\n').filter((l) => l.trim()).map((text, i) => ({ level: i + 1, text })); }, 'hints') });
  pistas.value = (d.hints ?? []).map((p) => p.text).join('\n');
  return [
    h('h3', {}, 'Artifact', h('span', { class: 'tipo' }, d.id)),
    campo({ name: 'title', kind: 'texto', label: 'Título' }, d.title, (v) => upd((x) => { x.title = v; }, 'title')),
    campo({ name: 'kind', kind: 'enum', options: ['theory', 'practice'], label: 'Tipo' }, d.kind, (v) => upd((x) => { x.kind = v; })),
    campo({ name: 'completion', kind: 'enum', options: ['all_screens', 'all_interactives_solved', 'last_screen'], label: 'Se completa cuando…' }, d.completion ?? 'all_screens', (v) => upd((x) => { x.completion = v; })),
    campo({ name: 'concepts', kind: 'texto', label: 'Conceptos (separados por comas)' }, (d.concepts ?? []).join(', '), (v) => upd((x) => { x.concepts = v.split(',').map((c) => c.trim()).filter(Boolean); }, 'concepts')),
    h('label', {}, 'Pistas generales (una por línea, de más vaga a más concreta)', pistas),
  ];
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
  mostrarPropuesta,
  aceptar: (id) => aceptarPropuesta(id),
  descartar: (id) => descartarPropuesta(true, id),
  deseleccionar: () => { objSel = null; aPlayer({ type: 'select', object: null }); pintarInspector(); ia.actualizar(); },
  abrirModal,
  cerrarModal,
  h,
});
refrescar();
// El player puede haber enviado "ready" antes de que este script escuchara: le preguntamos.
lienzo.contentWindow?.postMessage({ type: 'ping' }, '*');
lienzo.addEventListener('load', () => lienzo.contentWindow.postMessage({ type: 'ping' }, '*'));
