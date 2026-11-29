// Pestaña «📊 Mi clase» del editor: cómo va la clase, qué propone la IA y el chat con cada alumno.
//
// - Datos: GET /api/subjects/:id/results, los alumnos matriculados de verdad y su progreso
//   (back/docs/ACTIVITY_AND_CHAT.md). Cuando exista la tabla `events` traerá también fallos y errores.
// - IA: POST /api/ai/class-summary (resumen) y /api/ai/feedback-draft (borrador para un alumno).
//   La IA solo propone: el profe decide qué hace y qué envía.
// - Chat: public/aula/chat.js, guardado en el back.
import { md } from '../schema/md.js';
import * as chat from '../chat.js';

const CLAVE_RESUMEN = 'aula:v1:resumen-clase';

// Misconceptions en palabras del profe (las que no estén aquí se muestran con su id).
const ERRORES = {
  'overwrites-accumulator': '= en vez de += en el acumulador',
  'variable-does-not-change': 'cree que la variable no cambia en el bucle',
  'range-over-list': 'usa range() sobre una lista',
  'range-includes-end': 'cree que range incluye el final',
  'range-starts-at-zero': 'olvida que range puede empezar en otro número',
  'range-starts-at-one': 'cree que range empieza en 1',
  'blames-access-not-bounds': 'culpa al acceso y no a los límites del bucle',
  initialization: 'duda de una inicialización correcta',
  'swaps-non-adjacent': 'intercambia elementos que no son vecinos',
  'wrong-algorithm-step': 'no sigue el orden del algoritmo',
  'returns-argument': 'cree que return devuelve el argumento',
  'print-vs-return': 'confunde print con return',
  'index-equals-length': 'confunde el último índice con la longitud',
  'index-vs-value': 'confunde índice y valor',
  'mod-is-division': 'confunde % con la división',
  'adds-instead-of-multiplies': 'suma en vez de multiplicar',
};
export const nombreError = (id) => ERRORES[id] ?? id;

const ESTADO = {
  struggling: { punto: '🔴', texto: 'Con dificultades' },
  inactive: { punto: '⚪', texto: 'Inactivo' },
  on_track: { punto: '🟢', texto: 'Al día' },
};

function hace(fecha) {
  if (!fecha) return 'nunca';
  const min = Math.round((Date.now() - new Date(fecha)) / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
}

async function pedir(url, cuerpo) {
  let r;
  try {
    r = await fetch(url, { credentials: 'same-origin', ...(cuerpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) } : {}) });
  } catch {
    throw new Error('No hay conexión con el back. Arráncalo: cd back && uv run python -m uvicorn app.main:app --reload');
  }
  if (!r.ok) {
    const d = await r.json().then((x) => x.detail, () => null);
    throw new Error(typeof d === 'string' ? d : `El back respondió ${r.status}. ¿Está arrancado?`);
  }
  return r.json();
}

/**
 * api: { h, subjectId, crearRefuerzo(texto), abrirArtifact(id) }
 * Devuelve { activar() } para cargar los datos la primera vez que se abre la pestaña.
 */
export function montarClase(raiz, api) {
  const { h } = api;
  // Markdown limitado → elemento (la h() del editor no tiene atributo html).
  const mdEl = (texto, clase = '') => { const el = h('div', { class: clase }); el.innerHTML = md(texto); return el; };
  let resultados = null;
  const claveResumen = `${CLAVE_RESUMEN}:${api.subjectId}`;
  let resumen = (() => { try { return JSON.parse(localStorage.getItem(claveResumen)); } catch { return null; } })();
  let filtro = 'revisar';
  let salaFiltro = null;
  let grupo = new Set(); // alumnos señalados por una acción de la IA
  let alumnoSel = null;
  let resumiendo = false;
  let error = '';

  const izquierda = h('div', { class: 'clase-izq' });
  const derecha = h('div', { class: 'clase-der' });
  raiz.replaceChildren(izquierda, derecha);

  const alumno = (id) => resultados?.students.find((s) => s.id === id);
  const artifact = (id) => resultados?.artifacts.find((a) => a.id === id);
  const sala = (artifactId) => artifact(artifactId)?.room_id ?? '';

  async function cargar() {
    error = '';
    pintar();
    try {
      if (!api.subjectId) throw new Error('Abre el editor desde el menú del profe para ver tu clase.');
      resultados = await pedir(`/api/subjects/${encodeURIComponent(api.subjectId)}/results`);
      if (!alumnoSel) {
        const primero = resultados.students.find((s) => chat.noLeidos(s.id)) ?? resultados.students.find((s) => s.stuck_on.length) ?? resultados.students[0];
        if (primero) abrirAlumno(primero.id);
      }
    } catch (e) { error = e.message; }
    pintar();
  }

  // ---------- izquierda: mapa de la clase y alumnos ----------
  function colorSala(a) {
    if (!a?.started) return 'vacia';
    const atascados = resultados.students.filter((s) => s.stuck_on.includes(a.id)).length;
    if (atascados || a.completion_rate < 0.6) return 'rojo';
    if (a.completion_rate < 0.9 || (a.misconceptions[0]?.students ?? 0) >= 3) return 'ambar';
    return 'verde';
  }

  function pintarMapa() {
    // Islas a partir de las salas de los resultados («1-2» → isla 1, puesto 2).
    const islas = new Map();
    for (const a of resultados.artifacts) {
      const [isla] = String(a.room_id ?? '').split('-');
      if (!islas.has(isla)) islas.set(isla, { name: `Tema ${isla}`, rooms: [] });
      islas.get(isla).rooms.push({ id: a.room_id });
    }
    const mundo = [...islas.values()];
    const porSala = new Map(resultados.artifacts.map((a) => [a.room_id, a]));
    return h('section', { class: 'clase-bloque' },
      h('h3', {}, '🗺 Mapa de la clase', h('span', { class: 'ayuda' }, `${resultados.students.length} alumnos`)),
      h('div', { class: 'mapa-clase' }, mundo.map((isla) => h('div', { class: 'isla-clase' },
        h('span', { class: 'isla-nombre' }, isla.name),
        isla.rooms.map((r) => {
          const a = porSala.get(r.id);
          const color = colorSala(a);
          const atascados = a ? resultados.students.filter((s) => s.stuck_on.includes(a.id)).length : 0;
          const top = a?.misconceptions[0];
          return h('button', {
            class: `estacion-clase ${color} ${salaFiltro === a?.id ? 'activa' : ''}`, disabled: !a,
            title: a ? `${a.title}\n${a.completed}/${a.started} la han superado` : 'Sin datos',
            onclick: () => { salaFiltro = salaFiltro === a.id ? null : a.id; pintar(); },
          },
          h('span', { class: 'est-id' }, r.id),
          h('b', {}, a?.started ? `${Math.round(a.completion_rate * 100)}%` : '—'),
          h('small', {}, a ? (atascados ? `⚠ ${atascados} atascado${atascados > 1 ? 's' : ''}` : top && top.students >= 2 ? nombreError(top.id) : `${a.completed}/${a.started}`) : ''));
        })))),
      h('div', { class: 'leyenda' }, '🟩 bien · 🟨 a vigilar · 🟥 atascados o menos del 60 %', salaFiltro ? h('button', { class: 'mini', onclick: () => { salaFiltro = null; pintar(); } }, '✕ Quitar filtro de nivel') : null));
  }

  function motivo(s) {
    if (s.stuck_on.length) return `Atascado en ${s.stuck_on.map(sala).join(', ')}`;
    if (s.status === 'inactive') return `Inactivo · última vez ${hace(s.last_activity)}`;
    const top = s.misconceptions[0];
    if (s.status === 'struggling' && top) return `${nombreError(top.id)} (${top.count} veces)`;
    return `${s.completed}/${resultados.artifacts.length} completados`;
  }

  function pintarAlumnos() {
    const FILTROS = [['revisar', 'A revisar'], ['todos', 'Todos'], ['struggling', 'Con dificultades'], ['inactive', 'Inactivos'], ['on_track', 'Al día']];
    const orden = { struggling: 0, inactive: 1, on_track: 2 };
    let lista = [...resultados.students];
    if (filtro === 'revisar') lista = lista.filter((s) => s.status !== 'on_track' || grupo.has(s.id) || chat.noLeidos(s.id));
    else if (filtro !== 'todos') lista = lista.filter((s) => s.status === filtro);
    if (salaFiltro) {
      // Atascados en esa sala o con alguno de los errores que aparecen en ella.
      const erroresSala = new Set(artifact(salaFiltro)?.misconceptions.map((m) => m.id));
      lista = lista.filter((s) => s.stuck_on.includes(salaFiltro) || s.misconceptions.some((m) => erroresSala.has(m.id)));
    }
    lista.sort((a, b) => (chat.noLeidos(b.id) - chat.noLeidos(a.id)) || (grupo.has(b.id) - grupo.has(a.id)) || (orden[a.status] - orden[b.status]) || b.wrong - a.wrong);
    const sel = h('select', { onchange: (e) => { filtro = e.target.value; pintar(); } }, FILTROS.map(([v, t]) => h('option', { value: v, selected: v === filtro }, t)));
    return h('section', { class: 'clase-bloque alumnos' },
      h('h3', {}, '👩‍🎓 Alumnos', sel),
      salaFiltro ? h('p', { class: 'ayuda' }, `Nivel ${sala(salaFiltro)}: ${artifact(salaFiltro)?.title}`) : null,
      lista.length ? h('ul', { class: 'lista-alumnos' }, lista.map((s) => {
        const pendientes = chat.noLeidos(s.id);
        return h('li', {
          class: `${alumnoSel === s.id ? 'sel' : ''} ${grupo.has(s.id) ? 'grupo' : ''}`,
          onclick: () => abrirAlumno(s.id),
        },
        h('span', { class: 'punto', title: ESTADO[s.status].texto }, ESTADO[s.status].punto),
        h('span', { class: 'nombre' }, s.name),
        h('small', {}, motivo(s)),
        pendientes ? h('span', { class: 'no-leidos', title: 'Mensajes sin leer' }, `💬 ${pendientes}`) : null);
      })) : h('p', { class: 'ayuda' }, resultados.students.length ? 'Nadie en este filtro. 🎉' : 'Todavía no hay alumnos. Pásales el código de clase para que se unan desde la portada.'));
  }

  // ---------- derecha: resumen de la IA y ficha del alumno ----------
  async function resumir() {
    if (resumiendo || !resultados) return;
    resumiendo = true; error = ''; pintar();
    try {
      const r = await pedir('/api/ai/class-summary', { results: resultados });
      resumen = { ...r, generado: new Date().toISOString() };
      try { localStorage.setItem(claveResumen, JSON.stringify(resumen)); } catch { /* */ }
    } catch (e) { error = e.message; }
    resumiendo = false; pintar();
  }

  const nombres = (ids) => ids.map((id) => alumno(id)?.name ?? id);
  const chipsAlumnos = (ids) => h('span', { class: 'chips-alumnos' }, ids.map((id) => h('button', { class: 'chip-alumno', onclick: () => abrirAlumno(id) }, alumno(id)?.name ?? id)));

  function accion(a) {
    if (a.kind === 'reinforcement') {
      return h('button', { class: 'mini ia', onclick: () => api.crearRefuerzo(`Crea un artifact de refuerzo: ${a.description}${a.student_ids.length ? ` (es para ${a.student_ids.length} alumnos que tienen este problema)` : ''}. Que sea corto, con una pregunta a mitad y feedback para cada error.`) }, '✦ Crear refuerzo');
    }
    if (a.kind === 'message') {
      return h('button', { class: 'mini', disabled: !a.student_ids.length, onclick: () => { grupo = new Set(a.student_ids); filtro = 'revisar'; abrirAlumno(a.student_ids[0]); } }, `💬 Escribir a ${a.student_ids.length} alumno${a.student_ids.length === 1 ? '' : 's'}`);
    }
    const art = resultados.artifacts.find((x) => a.description.includes(x.title) || a.description.includes(x.room_id) || a.description.includes(x.id));
    return h('button', { class: 'mini', onclick: () => api.abrirArtifact(art?.id) }, art ? `✏️ Revisar «${art.title}»` : '✏️ Ir al contenido');
  }

  function pintarResumen() {
    const s = resumen?.summary;
    return h('section', { class: 'clase-bloque resumen-ia' },
      h('h3', {}, '✦ Resumen de la IA',
        h('button', { class: `mini ${s ? '' : 'ia'}`, disabled: resumiendo || !resultados, onclick: resumir }, resumiendo ? 'Analizando…' : s ? '↻ Actualizar' : '✦ Resumir la clase')),
      !s ? h('p', { class: 'ayuda' }, 'La IA analiza los resultados (sin nombres: solo seudónimos) y te propone qué hacer. Tú decides.')
        : [
          h('p', { class: 'titular' }, s.headline),
          s.patterns.length ? h('div', { class: 'patrones' }, s.patterns.map((p) => h('div', { class: 'patron' },
            h('strong', {}, p.title), mdEl(p.detail),
            p.misconception ? h('small', {}, `Error: ${nombreError(p.misconception)}`) : null,
            p.student_ids.length ? chipsAlumnos(p.student_ids) : null))) : null,
          s.students_to_review.length ? h('details', { class: 'seccion', open: true }, h('summary', {}, `Alumnos a revisar (${s.students_to_review.length})`),
            h('ul', { class: 'revisar' }, s.students_to_review.map((r) => h('li', {},
              h('button', { class: 'chip-alumno', onclick: () => abrirAlumno(r.student_id) }, alumno(r.student_id)?.name ?? r.student_id),
              h('span', {}, ` ${r.reason}`), h('small', {}, `→ ${r.suggestion}`))))) : null,
          s.actions.length ? h('div', { class: 'acciones-ia' }, h('strong', {}, 'Acciones sugeridas'), s.actions.map((a) => h('div', { class: 'accion-ia' },
            h('span', {}, a.description, a.student_ids.length ? h('small', {}, ` · ${nombres(a.student_ids).join(', ')}`) : null), accion(a)))) : null,
          h('div', { class: 'uso' }, `Generado ${hace(resumen.generado)} · ${resumen.input_tokens + resumen.output_tokens} tokens`),
        ]);
  }

  function abrirAlumno(id) {
    alumnoSel = id;
    pintar();
    chat.abrir(id).catch((e) => { error = e.message; pintar(); }).then(() => {
      requestAnimationFrame(() => { const hilo = raiz.querySelector('.hilo'); if (hilo) hilo.scrollTop = hilo.scrollHeight; });
    });
  }

  // Borrador en curso por alumno (no se pierde al cambiar de alumno).
  const borradores = new Map();
  function pintarAlumno() {
    const s = alumno(alumnoSel);
    if (!s) return h('section', { class: 'clase-bloque' }, h('p', { class: 'ayuda' }, 'Elige un alumno para ver su progreso y escribirle.'));
    const b = borradores.get(s.id) ?? { texto: '', origen: 'teacher', nota: '' };
    borradores.set(s.id, b);
    const caja = h('textarea', { rows: 4, placeholder: `Escribe a ${s.name.split(' ')[0]}…`, oninput: (e) => { b.texto = e.target.value; } });
    caja.value = b.texto;
    const nota = h('input', { placeholder: 'Indicación para la IA (opcional): «anímale, está cerca»', value: b.nota, oninput: (e) => { b.nota = e.target.value; } });
    const estado = h('span', { class: 'ayuda' });
    const redactar = h('button', { class: 'mini ia', onclick: async () => {
      redactar.disabled = true; estado.textContent = 'Redactando…';
      try {
        const r = await pedir('/api/ai/feedback-draft', { student: s, artifacts: resultados.artifacts.map((a) => ({ id: a.id, title: a.title })), note: b.nota || null });
        b.texto = r.message; b.origen = 'ai_draft'; caja.value = r.message;
        estado.textContent = 'Borrador de la IA: revísalo antes de enviarlo.';
        caja.focus();
      } catch (e) { estado.textContent = `⚠ ${e.message}`; }
      redactar.disabled = false;
    } }, '✦ Redactar con IA');
    const enviar = async () => {
      if (!b.texto.trim()) return caja.focus();
      estado.textContent = 'Enviando…';
      try { await chat.enviar(s.id, { texto: b.texto, origen: b.origen }); }
      catch (e) { estado.textContent = `⚠ ${e.message}`; return; }
      borradores.delete(s.id);
      grupo.delete(s.id);
      pintar();
      requestAnimationFrame(() => { const hilo = raiz.querySelector('.hilo'); if (hilo) hilo.scrollTop = hilo.scrollHeight; });
    };
    caja.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviar(); } };
    const mensajes = chat.mensajes(s.id);
    return h('section', { class: 'clase-bloque ficha' },
      h('h3', {}, `${ESTADO[s.status].punto} ${s.name}`, h('span', { class: 'ayuda' }, ESTADO[s.status].texto)),
      h('div', { class: 'datos-alumno' },
        h('span', {}, h('b', {}, `${s.completed}/${resultados.artifacts.length}`), ' completados'),
        s.wrong ? h('span', {}, h('b', {}, `${s.wrong}/${s.attempts}`), ' fallos') : h('span', {}, h('b', {}, s.attempts), ' intentos'),
        s.hints ? h('span', {}, h('b', {}, s.hints), ' pistas') : null,
        h('span', {}, 'última vez ', h('b', {}, hace(s.last_activity)))),
      s.stuck_on.length ? h('p', { class: 'atasco' }, `⚠ Atascado en ${s.stuck_on.map((id) => `${sala(id)} · ${artifact(id)?.title}`).join(', ')}`) : null,
      s.misconceptions.length ? h('div', { class: 'errores-alumno' }, s.misconceptions.slice(0, 3).map((m) => h('span', { class: 'chip-error', title: m.id }, `${nombreError(m.id)} ×${m.count}`))) : null,
      h('div', { class: 'hilo' }, mensajes.length ? mensajes.map((m) => h('div', { class: `burbuja ${m.author === 'teacher' ? 'profe' : 'alumno'}` },
        m.context ? h('small', { class: 'contexto' }, `📍 ${m.context.title ?? artifact(m.context.artifact_id)?.title ?? 'Sobre un nivel'}${artifact(m.context.artifact_id) ? ` · ${sala(m.context.artifact_id)}` : ''}`) : null,
        mdEl(m.body),
        h('small', { class: 'meta' }, `${m.author === 'teacher' ? (m.origin === 'ai_draft' ? 'Tú (con ayuda de la IA)' : 'Tú') : s.name.split(' ')[0]} · ${hace(m.created_at)}${m.author === 'teacher' ? (chat.leidoPorAlumno(s.id, m) ? ' · ✓✓ leído' : ' · ✓ enviado') : ''}`)))
        : h('p', { class: 'ayuda' }, 'Aún no os habéis escrito. El alumno verá tus mensajes en el mapa (📬).')),
      h('div', { class: 'redactor' }, caja,
        h('details', { class: 'nota-ia' }, h('summary', {}, 'Indicación para la IA'), nota),
        h('div', { class: 'botones' }, redactar, h('button', { class: 'mini primario', onclick: enviar }, 'Enviar'), h('span', { class: 'ayuda' }, 'Ctrl+Enter')),
        estado));
  }

  function pintar() {
    if (error && !resultados) {
      izquierda.replaceChildren(h('section', { class: 'clase-bloque' }, h('p', { class: 'aviso-back' }, `⚠ ${error}`), h('button', { class: 'mini', onclick: cargar }, '↻ Reintentar')));
      derecha.replaceChildren();
      return;
    }
    if (!resultados) { izquierda.replaceChildren(h('p', { class: 'ayuda' }, 'Cargando la clase…')); derecha.replaceChildren(); return; }
    izquierda.replaceChildren(
      h('div', { class: 'aviso-demo' }, `${resultados.students.length} ${resultados.students.length === 1 ? 'alumno matriculado' : 'alumnos matriculados'} · progreso de ${hace(resultados.generated_at)}`, h('button', { class: 'mini', title: 'Actualizar', onclick: cargar }, '↻')),
      pintarMapa(), pintarAlumnos());
    derecha.replaceChildren(...[error ? h('p', { class: 'aviso-back' }, `⚠ ${error}`) : null, pintarResumen(), pintarAlumno()].filter(Boolean));
  }

  // Mensajes nuevos de un alumno: repintar la lista y el hilo, sin perder lo que se escribe.
  chat.alCambiar(() => {
    if (!resultados || raiz.hidden) return;
    const foco = document.activeElement;
    if (foco?.tagName === 'TEXTAREA' || foco?.tagName === 'INPUT') {
      izquierda.replaceChildren(izquierda.firstChild, pintarMapa(), pintarAlumnos());
      const hilo = raiz.querySelector('.hilo');
      const nuevo = pintarAlumno().querySelector('.hilo');
      if (hilo && nuevo) { hilo.replaceWith(nuevo); nuevo.scrollTop = nuevo.scrollHeight; }
      return;
    }
    pintar();
  });

  let cargado = false;
  return {
    activar() { if (!cargado) { cargado = true; cargar(); } else pintar(); },
  };
}
