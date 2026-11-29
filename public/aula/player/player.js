// Player: lee un artifact JSON y lo convierte en lo que ve el alumno (ARTIFACT_SPEC §12).
// Módulos (aquí en un fichero): bridge · state · layout · checker · rules · efectos.
import { LAYOUTS, esInteractivo } from '../schema/catalogo.js';
import { estadoPantalla } from '../schema/estado.js';
import { validar } from '../schema/validar.js';
import { h, renderizar, RENDERERS } from './renderers.js';
import './renderers-extra.js';
import { ejecutarPython, entradasDe, soloEntradas, precargar } from './runner.js';
import { reproducir, parar as pararVoz, lecturaDePantalla, textoNarrable } from './voz.js';

const app = document.getElementById('app');

let doc = null;
let modo = 'student'; // student · preview · editor
let pi = 0; // pantalla actual
let paso = 0; // 0 = estado inicial; k = tras aplicar los pasos 1..k
let extra = []; // cambios hechos por reglas en la pantalla actual
let inter = {}; // estado de interacción por objeto
let nivelPista = 0;
let intentos = 0;
let fallos = 0;
let xp = 0;
let racha = 0;
let completado = false;
let verFin = false;
let t0 = Date.now();
let seleccionado = null; // modo editor
let editando = null; // modo editor: { id, campo } en edición en el lienzo
let anterior = null; // estado pintado antes (para animar lo que cambia)
let errores = [];
let animar = null; // { id, clase } a aplicar tras el siguiente pintado
let ejecutando = 0; // ejecuciones de Python en curso
let auto = null; // temporizador de reproducción automática
let narrar = (() => { try { return localStorage.getItem('player.narrar') === '1'; } catch { return false; } })();
let hablando = false;
let avisoVoz = ''; // por qué no suena nada: sin audio y sin voces, o nada que leer todavía
let narracionEnCurso = Promise.resolve();
let silencio = (() => { try { return localStorage.getItem('player.silencio') === '1'; } catch { return false; } })();

// ---------- bridge ----------
const emitir = (type, datos = {}) => parent.postMessage({ source: 'classroom-player', type, ...datos }, '*');

addEventListener('message', (e) => {
  const m = e.data;
  if (!m || m.source === 'classroom-player') return;
  if (m.type === 'init') {
    modo = m.mode ?? 'student';
    cargar(m.artifact);
    reiniciar();
    if (modo !== 'editor' && usaPython(doc)) precargar();
    if (m.resume) irA(m.resume.screen, m.resume.step, false);
    entrarPantalla();
    pintar();
  } else if (m.type === 'update') {
    cargar(m.artifact);
    pi = Math.min(pi, doc.screens.length - 1);
    paso = Math.min(paso, pasos().length);
    pintar();
  } else if (m.type === 'go_to') {
    irA(m.screen, m.step, false);
    pintar();
  } else if (m.type === 'ping') { // quien carga después del player pregunta si está listo
    emitir('ready');
  } else if (m.type === 'select') {
    seleccionado = m.object ?? null;
    pintar();
  }
});

function usaPython(d) {
  return d.screens.some((s) => (s.rules ?? []).some((r) => r.do?.some((a) => a.action === 'run'))
    || s.objects.some((o) => o.type === 'control' || (o.type === 'blank' && o.check === 'run')));
}

// Ejecuta un objeto code con los valores actuales de sus enlaces y vuelca el resultado
// en las variables, arrays y consola enlazados (acción "run").
async function ejecutarCodigo(id) {
  const s = pantalla();
  const estado = estadoPantalla(s, paso, extra);
  const code = estado.get(id);
  if (code?.type !== 'code') return;
  ejecutando++; pintar();
  const nombres = (code.bindings ?? []).map((b) => b.name);
  const r = await ejecutarPython(code.source, { entradas: soloEntradas(code, entradasDe(code, estado)), nombres });
  ejecutando--;
  if (s !== pantalla()) return pintar();
  if (!r.ok) {
    if (code.output) extra.push({ object: code.output, property: 'lines', value: [`⚠ ${r.error}`] });
    return pintar();
  }
  for (const b of code.bindings ?? []) {
    const o = estado.get(b.object);
    if (!(b.name in r.final) || !o) continue;
    if (o.type === 'variable') extra.push({ object: o.id, property: 'value', value: r.final[b.name] });
    if (o.type === 'array' && Array.isArray(r.final[b.name])) extra.push({ object: o.id, property: 'values', value: r.final[b.name] });
  }
  if (code.output) {
    const lineas = r.salida.replace(/\n$/, '').split('\n').filter((l, i, a) => l || i < a.length - 1);
    extra.push({ object: code.output, property: 'lines', value: r.error ? [...lineas, `⚠ ${r.error}`] : lineas });
  }
  pintar();
}

function cargar(artifact) {
  doc = artifact;
  errores = validar(doc);
  if (!Array.isArray(doc?.screens) || !doc.screens.length) throw new Error('documento sin pantallas');
}

function reiniciar() {
  pi = 0; paso = 0; extra = []; inter = {}; nivelPista = 0; intentos = 0; fallos = 0; xp = 0; racha = 0;
  completado = false; verFin = false; t0 = Date.now(); anterior = null; editando = null; pararAuto(); pararVoz(); hablando = false;
}

const pantalla = () => doc.screens[pi];
const pasos = () => pantalla().steps ?? [];

function irA(screen, step, avisar = true) {
  const i = doc.screens.findIndex((s) => s.id === screen);
  if (i >= 0 && i !== pi) { pi = i; extra = []; }
  if (step == null) paso = 0;
  else if (typeof step === 'number') paso = Math.max(0, Math.min(step, pasos().length));
  else { const k = pasos().findIndex((p) => p.id === step); if (k >= 0) paso = k + 1; }
  if (avisar) avisarPaso('jump');
}

// ---------- navegación ----------
function bloqueado() {
  const p = pasos()[paso - 1];
  return !!(p?.waitFor && !inter[p.waitFor]?.resuelto);
}
const alFinal = () => paso >= pasos().length && pi >= doc.screens.length - 1;

function siguiente() {
  avisoVoz = '';
  if (bloqueado()) return;
  if (paso < pasos().length) {
    paso++;
    avisarPaso('forward');
    eventoRegla('enter_step', { step: pasos()[paso - 1].id });
    sonar('paso');
  } else if (pi < doc.screens.length - 1) {
    pi++; paso = 0; extra = [];
    avisarPaso('forward');
    entrarPantalla();
  } else {
    finalizar('end');
    return pintar();
  }
  pintar();
  narrarSiToca();
}

function atras() {
  avisoVoz = '';
  pararAuto();
  if (paso > 0) paso--;
  else if (pi > 0) { pi--; extra = []; paso = pasos().length; }
  else return;
  avisarPaso('back');
  pintar();
  narrarSiToca();
}

// Reproduce los pasos solos. Con la narración activada, espera a que termine cada audio.
async function alternarAuto() {
  if (auto) { pararAuto(); return pintar(); }
  const yo = {};
  auto = yo;
  while (auto === yo && !bloqueado() && paso < pasos().length) {
    siguiente();
    // Si el paso tiene narración, se espera a que acabe; si no, el ritmo normal.
    await (narrar && textoNarracion() ? narracionEnCurso.then(() => esperar(350)) : esperar(1400));
  }
  if (auto === yo) { auto = null; pintar(); }
}
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
function pararAuto() { auto = null; }

// ---------- narración ----------
/** Lo que se lee aquí: la narración del paso o, en el estado inicial, el texto de la pantalla. */
function textoNarracion() {
  if (paso > 0) return textoNarrable(pasos()[paso - 1]?.narration);
  return lecturaDePantalla(estadoPantalla(pantalla(), 0, extra).values());
}
function narrarAhora() {
  const texto = textoNarracion();
  if (!texto) { pararVoz(); return (narracionEnCurso = Promise.resolve()); }
  hablando = true; avisoVoz = ''; pintar();
  narracionEnCurso = reproducir(texto).then((r) => {
    hablando = false;
    if (r === 'sin-voz') avisoVoz = '🔇 Este texto aún no tiene audio. Tu profe tiene que generarlo.';
    pintar();
  });
  return narracionEnCurso;
}
function narrarSiToca() {
  if (narrar && modo !== 'editor') narrarAhora();
  else narracionEnCurso = Promise.resolve();
}
function alternarNarracion() {
  narrar = !narrar;
  try { localStorage.setItem('player.narrar', narrar ? '1' : '0'); } catch { /* sin almacenamiento */ }
  if (narrar) {
    narrarAhora();
    // Al empezar un nivel a veces no hay nada que leer: la narración llega con cada paso.
    if (!textoNarracion()) avisoVoz = pasos().length ? '🗣 Narración activada: te leeré cada paso al pulsar «Siguiente».' : '🗣 Narración activada.';
  } else { pararVoz(); hablando = false; avisoVoz = ''; }
  pintar();
}

function avisarPaso(direction) {
  if (modo === 'editor') return;
  emitir('step', { screen: pantalla().id, step: pasos()[paso - 1]?.id ?? null, direction });
}

function entrarPantalla(conReglas = true) {
  if (conReglas) eventoRegla('enter_screen', {});
  if (doc.completion === 'last_screen' && pi === doc.screens.length - 1) finalizar();
}

function finalizar(motivo) {
  const modoFin = doc.completion ?? 'all_screens';
  if (completado || modo === 'editor') return;
  if (modoFin === 'all_screens' && motivo !== 'end' && !alFinal()) return;
  if (modoFin === 'all_interactives_solved' && !todosResueltos()) return;
  completado = true;
  verFin = true;
  pararAuto();
  emitir('complete', { attempts: intentos, time_ms: Date.now() - t0 });
  setTimeout(() => { sonar('fin'); confeti(innerWidth / 2, innerHeight / 3, 90); }, 150);
}

function todosResueltos() {
  return doc.screens.every((s) => s.objects.every((o) => !esInteractivo(o.type) || !RENDERERS[o.type] || inter[o.id]?.resuelto));
}

// ---------- recompensas y efectos ----------
function premio(id, cuanto = 'mucho') {
  const st = (inter[id] ??= {});
  if (st.premiado === cuanto) return;
  st.premiado = cuanto;
  const puntos = cuanto === 'poco' ? 3 : cuanto === 'medio' ? 5 : st.fallos ? 5 : 10;
  xp += puntos;
  racha++;
  toast(racha >= 3 ? `🔥 Racha de ${racha} · +${puntos} XP` : `+${puntos} XP`);
  sonar('ok');
  animar = { id, clase: 'celebrar' };
  requestAnimationFrame(() => {
    const el = app.querySelector(`[data-id="${CSS.escape(id)}"]`) ?? app.querySelector(`.zona-interaccion`);
    const r = el?.getBoundingClientRect();
    confeti(r ? r.left + r.width / 2 : innerWidth / 2, r ? r.top + 20 : innerHeight / 2, cuanto === 'mucho' ? 40 : 18);
  });
}

function toast(texto) {
  if (modo === 'editor') return;
  const t = h('div', { class: 'toast' }, texto);
  document.body.append(t);
  setTimeout(() => t.remove(), 1400);
}

const COLORES = ['#2f6fde', '#23955c', '#f2a516', '#e5484d', '#9b5de5', '#00bbf9'];
function confeti(x, y, n) {
  if (modo === 'editor' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2; const v = 80 + Math.random() * 220;
    const c = h('div', { class: 'confeti', style: {
      left: `${x}px`, top: `${y}px`, background: COLORES[i % COLORES.length],
      '--x': `${Math.cos(a) * v}px`, '--y': `${Math.sin(a) * v + 160}px`, '--r': `${Math.random() * 720 - 360}deg`, '--d': `${0.8 + Math.random() * 0.6}s`,
    } });
    c.style.setProperty('--x', `${Math.cos(a) * v}px`); c.style.setProperty('--y', `${Math.sin(a) * v + 160}px`);
    c.style.setProperty('--r', `${Math.random() * 720 - 360}deg`); c.style.setProperty('--d', `${0.8 + Math.random() * 0.6}s`);
    document.body.append(c);
    setTimeout(() => c.remove(), 1500);
  }
}

let audio;
function sonar(tipo) {
  if (silencio || modo === 'editor') return;
  try {
    audio ??= new AudioContext();
    const notas = { ok: [660, 880], mal: [220, 180], paso: [520], fin: [523, 659, 784, 1046] }[tipo] ?? [];
    notas.forEach((f, i) => {
      const o = audio.createOscillator(); const g = audio.createGain();
      o.type = tipo === 'mal' ? 'sawtooth' : 'triangle'; o.frequency.value = f;
      const t = audio.currentTime + i * 0.09;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(tipo === 'paso' ? 0.04 : 0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.18);
    });
  } catch { /* sin audio */ }
}

// ---------- checker ----------
const ctxBase = {
  python: ejecutarPython,
  ejecutando: () => ejecutando > 0,
  sonar,
  aplicar(cambios) { extra.push(...cambios); pintar(); },
  controlar(o, valor) {
    const objetivo = estadoPantalla(pantalla(), paso, extra).get(o.target);
    if (objetivo) extra.push({ object: o.target, property: objetivo.type === 'array' ? 'values' : 'value', value: valor });
    emitir('attempt', { object: o.id, correct: true, answer: valor, misconception: null });
    eventoRegla('change', { object: o.id });
    pintar();
  },
  pulsar(o) { eventoRegla('press', { object: o.id }); pintar(); },
  inter: (id) => (inter[id] ??= {}),
  rerender: () => pintar(),
  emitir,
  premio,
  doc: () => doc,
  resolver(id) {
    (inter[id] ??= {}).resuelto = true;
    finalizar();
  },
  intento(o, r) {
    const st = (inter[o.id] ??= {});
    intentos++;
    if (r.correct) {
      st.feedback = { tipo: 'ok', texto: o.correctFeedback || '¡Correcto!' };
      st.resuelto = true;
      premio(o.id);
    } else {
      fallos++; racha = 0; st.fallos = (st.fallos ?? 0) + 1;
      st.feedback = { tipo: 'mal', texto: r.feedback || 'Todavía no. Revísalo o pide una pista.' };
      animar = { id: o.id, clase: 'sacudir' };
      sonar('mal');
    }
    emitir('attempt', { object: o.id, correct: r.correct, answer: r.answer, misconception: r.misconception ?? null });
    eventoRegla('answer', { object: o.id, correct: r.correct, option: r.option, misconception: r.misconception });
    if (r.correct) finalizar();
    pintar();
  },
};

// ---------- rules ----------
function cumple(cond, d) {
  if (cond == null) return true;
  if (cond === 'correct') return d.correct === true;
  if (cond === 'incorrect') return d.correct === false;
  if (cond.option != null) return d.option === cond.option;
  if (cond.misconception != null) return d.misconception === cond.misconception;
  if (cond.step != null) return d.step === cond.step;
  if (cond.level != null) return d.level === cond.level;
  return false;
}

function eventoRegla(evento, d) {
  if (modo === 'editor') return;
  for (const r of pantalla().rules ?? []) {
    if (r.when?.event !== evento) continue;
    if (r.when.object != null && r.when.object !== d.object) continue;
    if (!cumple(r.when.if, d)) continue;
    for (const a of r.do ?? []) accion(a);
  }
}

function accion(a) {
  const id = String(a.object ?? '').split('#')[0];
  switch (a.action) {
    case 'show': extra.push({ object: id, property: 'visible', value: true }); break;
    case 'hide': extra.push({ object: id, property: 'visible', value: false }); break;
    case 'set': extra.push({ object: id, property: a.property, value: a.value }); break;
    case 'highlight': extra.push({ object: id, property: 'emphasis', value: a.emphasis ?? 'highlighted' }); break;
    case 'go_to_step': irA(pantalla().id, a.step); break;
    case 'go_to_screen': irA(a.screen, null); entrarPantalla(); break;
    case 'next': setTimeout(siguiente); break;
    case 'give_hint': darPista(); break;
    case 'complete': completado = false; finalizar('end'); break;
    case 'run': ejecutarCodigo(id); break;
    default: console.warn(`[player] la acción "${a.action}" aún no está implementada`);
  }
}

function darPista() {
  const pistas = doc.hints ?? [];
  if (nivelPista < pistas.length) nivelPista++;
  emitir('hint_request', { level: nivelPista });
  eventoRegla('hint_requested', { level: nivelPista });
  pintar();
}

// ---------- edición en el lienzo (modo editor) ----------
function valorCampo(o, campo) {
  if (campo.startsWith('option:')) return o.options?.find((x) => x.id === campo.slice(7))?.text ?? '';
  return o[campo] ?? '';
}
function confirmarEdicion(o, campo, valor) {
  editando = null;
  if (valor === valorCampo(o, campo)) return pintar();
  if (campo.startsWith('option:')) {
    const id = campo.slice(7);
    emitir('set', { object: o.id, property: 'options', value: o.options.map((x) => (x.id === id ? { ...x, text: valor } : x)) });
  } else {
    emitir('set', { object: o.id, property: campo, value: valor });
  }
  pintar();
}
function cajaEdicion(o, campo) {
  const unaLinea = campo.startsWith('option:') || o.type === 'title';
  const ta = h('textarea', { class: `edicion-inline ${campo === 'source' ? 'mono' : ''}`, rows: unaLinea ? 1 : Math.max(2, String(valorCampo(o, campo)).split('\n').length + 1), spellcheck: campo !== 'source' });
  ta.value = valorCampo(o, campo);
  let hecho = false;
  const fin = (guardar) => { if (hecho) return; hecho = true; if (guardar) confirmarEdicion(o, campo, ta.value); else { editando = null; pintar(); } };
  ta.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') fin(false);
    else if (e.key === 'Enter' && ((unaLinea && !e.shiftKey) || e.ctrlKey || e.metaKey)) { e.preventDefault(); fin(true); }
    else if (e.key === 'Tab' && campo === 'source') { e.preventDefault(); ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end'); }
  });
  ta.addEventListener('blur', () => fin(true));
  setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); });
  return h('div', {}, ta, h('div', { class: 'edicion-ayuda' }, unaLinea ? 'Enter para guardar · Esc para cancelar' : 'Ctrl+Enter o clic fuera para guardar · Esc para cancelar'));
}

// ---------- layout + pintado ----------
function pintar() {
  if (!doc) return;
  const s = pantalla();
  const estado = estadoPantalla(s, paso, extra);
  const layout = LAYOUTS[s.layout] ?? LAYOUTS.simple;
  const ROTULO = { main: 'principal', left: 'izquierda', right: 'derecha', bottom: 'abajo', center: 'centro' };
  const zonas = Object.fromEntries(layout.zonas.map((z) => [z, h('div', { class: `zona zona-${z}`, 'data-zona': z, 'data-rotulo': ROTULO[z] ?? z })]));
  const ctx = { ...ctxBase, modo, objetos: () => [...estado.values()] };

  for (const base of s.objects) {
    const o = estado.get(base.id);
    if (o.in) continue; // los huecos y find_bug se pintan dentro de su código
    const oculto = o.visible === false;
    if (oculto && modo !== 'editor') continue;
    const zona = zonas[o.zone] ?? Object.values(zonas)[0];
    let contenido;
    try {
      contenido = renderizar(o, ctx);
    } catch (e) {
      contenido = h('div', { class: 'placeholder' }, `Error pintando ${o.id}: ${e.message}`);
    }
    if (!contenido) continue;
    if (editando?.id === o.id) {
      const sel = `[data-editable="${CSS.escape(editando.campo)}"]`;
      const objetivo = contenido.matches(sel) ? contenido : contenido.querySelector(sel);
      const caja = cajaEdicion(o, editando.campo);
      if (objetivo === contenido) contenido = caja; else objetivo?.replaceWith(caja);
    }
    const antes = anterior?.pi === pi ? anterior.estado.get(o.id) : null;
    const cambiado = antes && JSON.stringify(antes) !== JSON.stringify(o);
    const clases = ['obj', `e-${o.emphasis ?? 'normal'}`];
    if (cambiado && modo !== 'editor') clases.push('cambiado');
    if (modo === 'editor' && oculto) clases.push('oculto');
    if (modo === 'editor' && seleccionado === o.id) clases.push('seleccionado');
    const el = h('div', { class: clases.join(' '), 'data-id': o.id }, contenido);
    if (animar?.id === o.id) el.firstChild?.classList?.add(animar.clase);
    if (modo === 'editor') prepararEdicion(el, o);
    zona.append(el);
  }
  animar = null;
  anterior = { pi, estado };
  if (modo === 'editor') Object.entries(zonas).forEach(([nombre, z]) => zonaSoltable(nombre, z));

  const partes = [];
  if (modo !== 'editor') partes.push(hud());
  if (errores.length && modo !== 'student') {
    partes.push(h('div', { class: 'feedback mal', style: { margin: '12px 20px 0' } }, `⚠ El documento tiene ${errores.length} error(es) de validación: ${errores[0]}${errores.length > 1 ? '…' : ''}`));
  }
  partes.push(h('div', { class: `pantalla layout-${s.layout}` }, Object.values(zonas)));
  if (modo !== 'editor') {
    if (nivelPista) partes.push(h('div', { class: 'pistas-art' }, (doc.hints ?? []).slice(0, nivelPista).map((p, i) => h('div', { class: 'feedback pista' }, h('span', { class: 'ico' }, '💡'), h('span', {}, `Pista ${i + 1}: ${p.text}`)))));
    partes.push(barra());
    if (verFin) partes.push(pantallaFin());
  }
  app.className = `modo-${modo}`;
  app.replaceChildren(...partes);
}

function hud() {
  // Progreso = pasos recorridos + retos resueltos + pantallas superadas.
  const retos = (s) => s.objects.filter((o) => esInteractivo(o.type) && RENDERERS[o.type]);
  const unidades = doc.screens.reduce((n, s) => n + (s.steps?.length ?? 0) + retos(s).length + 1, 0);
  const hechas = doc.screens.slice(0, pi).reduce((n, s) => n + (s.steps?.length ?? 0) + 1, 0) + paso
    + doc.screens.reduce((n, s) => n + retos(s).filter((o) => inter[o.id]?.resuelto).length, 0);
  const pct = completado ? 100 : Math.min(99, Math.round((hechas / unidades) * 100));
  return h('header', { class: 'hud' },
    h('span', { class: 'titulo', title: doc.title }, doc.title),
    h('div', { class: 'progreso', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('div', { style: { width: `${pct}%` } })),
    racha >= 2 ? h('span', { class: 'chip racha', title: 'Aciertos seguidos' }, `🔥 ${racha}`) : null,
    h('span', { class: 'chip', title: 'Experiencia' }, `⭐ ${xp} XP`),
    h('button', { class: `mini sec siempre btn-escuchar ${narrar ? 'activo' : ''}`, 'aria-pressed': narrar, title: narrar ? 'Dejar de leer en voz alta' : 'Leer la teoría en voz alta', onclick: alternarNarracion },
      narrar ? '🗣 Escuchando' : '🗣 Escuchar'),
    h('button', { class: 'mini sec siempre', title: silencio ? 'Activar efectos de sonido' : 'Silenciar efectos', onclick: () => { silencio = !silencio; try { localStorage.setItem('player.silencio', silencio ? '1' : '0'); } catch { /* */ } pintar(); } }, silencio ? '🔇' : '🔊'));
}

function barra() {
  const p = pasos()[paso - 1];
  const total = pasos().length;
  const espera = bloqueado();
  const texto = espera ? '¡Tu turno! Responde para continuar.'
    : p?.narration ?? (paso === 0 && total ? '¡Hola! Pulsa «Siguiente» y vamos paso a paso.' : completado ? '¡Lo has conseguido! 🎉' : total && paso === total ? 'Fin de la animación. ¿Seguimos?' : alFinal() ? 'Cuando acabes, pulsa «Terminar».' : '¿Listo? Cuando termines, pulsa «Siguiente».');
  return h('nav', { class: 'barra' },
    h('button', { class: 'sec siempre', title: 'Anterior (←)', disabled: paso === 0 && pi === 0, onclick: atras }, '◀'),
    h('div', { class: 'guia-loro' }, h('span', { class: `loro ${hablando ? 'hablando' : ''}`, 'aria-hidden': 'true' }, '🦜'),
      h('div', { class: `bocadillo ${espera ? 'espera' : ''}`, key: `${pi}-${paso}` }, texto,
        textoNarracion() ? h('button', { class: 'mini sec siempre btn-oir', title: hablando ? 'Parar' : 'Escuchar esto', 'aria-label': hablando ? 'Parar' : 'Escuchar esto',
          onclick: () => (hablando ? (pararVoz(), hablando = false, pintar()) : narrarAhora()) }, hablando ? '■' : '▶') : null,
        avisoVoz ? h('small', { class: 'sin-voz', role: 'status' }, avisoVoz) : null)),
    h('span', { class: 'cuenta' }, `${doc.screens.length > 1 ? `${pi + 1}/${doc.screens.length}` : ''}${doc.screens.length > 1 && total ? ' · ' : ''}${total ? `paso ${paso}/${total}` : ''}`),
    total ? h('button', { class: 'sec siempre', title: 'Reproducir los pasos solos', disabled: espera || paso >= total, onclick: alternarAuto }, auto ? '⏸' : '⏵ Auto') : null,
    (doc.hints ?? []).length ? h('button', { class: 'sec siempre', disabled: nivelPista >= doc.hints.length, onclick: darPista }, `💡 Pista${nivelPista ? ` ${nivelPista}/${doc.hints.length}` : ''}`) : null,
    h('button', { class: 'siempre', title: 'Siguiente (→)', disabled: espera || (alFinal() && completado), onclick: () => { pararAuto(); siguiente(); } }, alFinal() ? 'Terminar ✓' : 'Siguiente ▶'));
}

function pantallaFin() {
  const estrellas = fallos === 0 && nivelPista === 0 ? 3 : fallos <= 2 && nivelPista <= 1 ? 2 : 1;
  const seg = Math.round((Date.now() - t0) / 1000);
  const frase = ['', '¡Conseguido! A la próxima, menos fallos 💪', '¡Muy bien hecho!', '¡Perfecto! Sin fallos ni pistas 🏆'][estrellas];
  return h('div', { class: 'fin', onclick: (e) => { if (e.target.classList.contains('fin')) { verFin = false; pintar(); } } },
    h('div', { class: 'tarjeta' },
      h('div', { class: 'estrellas' }, [1, 2, 3].map((i) => h('span', { class: i <= estrellas ? '' : 'apagada' }, '⭐'))),
      h('h2', {}, frase),
      h('div', { class: 'datos' }, `⭐ ${xp} XP · ${intentos} intento${intentos === 1 ? '' : 's'} · ${nivelPista} pista${nivelPista === 1 ? '' : 's'} · ${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`),
      h('div', { class: 'acciones', style: { justifyContent: 'center' } },
        h('button', { class: 'sec siempre', onclick: () => { reiniciar(); entrarPantalla(); pintar(); } }, '↻ Repetir'),
        h('button', { class: 'siempre', onclick: () => { verFin = false; pintar(); } }, 'Cerrar'))));
}

// ---------- modo editor: seleccionar, editar en el lienzo, arrastrar ----------
function prepararEdicion(el, o) {
  el.addEventListener('click', (e) => {
    if (e.target.closest('.edicion-inline')) return;
    e.preventDefault(); e.stopPropagation();
    if (seleccionado === o.id) return;
    seleccionado = o.id;
    emitir('select', { object: o.id });
    pintar();
  }, true);
  el.addEventListener('dblclick', (e) => {
    const t = e.target.closest('[data-editable]');
    if (!t || !el.contains(t)) return;
    e.preventDefault();
    editando = { id: o.id, campo: t.dataset.editable };
    seleccionado = o.id;
    pintar();
  });
  // Arrastrar para cambiar de zona u orden. Solo en el estado inicial (la zona no cambia en un paso).
  if (paso === 0 && editando?.id !== o.id) {
    el.draggable = true;
    el.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', `obj:${o.id}`);
      e.dataTransfer.effectAllowed = 'move';
      requestAnimationFrame(() => el.classList.add('arrastrando'));
    });
    el.addEventListener('dragend', () => el.classList.remove('arrastrando'));
  }
}

// Se suelta en una ZONA y en una POSICIÓN dentro de ella (nada de píxeles).
// El player solo informa ('move' / 'add'); el editor ejecuta el comando.
const indicador = h('div', { class: 'indicador' });
function zonaSoltable(nombre, zona) {
  const destino = (y) => [...zona.querySelectorAll(':scope > .obj:not(.arrastrando)')]
    .find((x) => y < x.getBoundingClientRect().top + x.offsetHeight / 2) ?? null;
  zona.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    zona.classList.add('sobre');
    const antes = destino(e.clientY);
    if (antes) zona.insertBefore(indicador, antes); else zona.append(indicador);
  });
  zona.addEventListener('dragleave', (e) => {
    if (zona.contains(e.relatedTarget)) return;
    zona.classList.remove('sobre');
    indicador.remove();
  });
  zona.addEventListener('drop', (e) => {
    e.preventDefault();
    zona.classList.remove('sobre');
    const antes = destino(e.clientY)?.dataset.id ?? null;
    indicador.remove();
    const dato = e.dataTransfer.getData('text/plain');
    if (dato.startsWith('obj:')) {
      const object = dato.slice(4);
      if (object !== antes) emitir('move', { object, zone: nombre, before: antes });
    } else if (dato.startsWith('tipo:')) {
      emitir('add', { objectType: dato.slice(5), zone: nombre, before: antes });
    }
  });
}

// ---------- teclado (alumno) ----------
addEventListener('keydown', (e) => {
  if (modo === 'editor') {
    if (editando || !doc) return;
    const util = ['Delete', 'Backspace', 'Escape', 'ArrowLeft', 'ArrowRight', '+'].includes(e.key) || ((e.ctrlKey || e.metaKey) && /^[zyd]$/i.test(e.key));
    if (util) { e.preventDefault(); emitir('key', { key: e.key, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }); }
    return;
  }
  if (!doc || e.ctrlKey || e.metaKey || e.altKey) return;
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  if (verFin) { if (e.key === 'Enter' || e.key === 'Escape') { verFin = false; pintar(); } return; }
  const choice = app.querySelector('.o-choice:not(.resuelta), .deck-opciones:not(.respondida)');
  const k = e.key.toLowerCase();
  if (choice) {
    const opciones = [...choice.querySelectorAll('.opcion')];
    const i = /^[a-h]$/.test(k) ? k.charCodeAt(0) - 97 : /^[1-8]$/.test(k) ? Number(k) - 1 : -1;
    if (i >= 0 && opciones[i]) { e.preventDefault(); opciones[i].click(); return; }
    const boton = choice.querySelector('button.comprobar');
    if (e.key === 'Enter' && boton && !boton.disabled) { e.preventDefault(); boton.click(); return; }
  }
  if (e.key === ' ') { const g = app.querySelector('button.girar'); if (g) { e.preventDefault(); g.click(); return; } }
  if (e.key === 'Enter') { const sig = app.querySelector('.deck-siguiente'); if (sig) { e.preventDefault(); sig.click(); return; } }
  if (e.key === 'ArrowRight' || (e.key === 'Enter' && !choice)) { e.preventDefault(); pararAuto(); siguiente(); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); atras(); }
});

emitir('ready');
