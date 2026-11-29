// Chat con la IA del editor (PROJECT_CONTEXT §6). La IA trabaja sobre el DOCUMENTO JSON
// del artifact y nunca escribe HTML. Responde { mensaje, accion, documento }:
//   - "responder": solo contesta en el chat.
//   - "editar": devuelve el artifact modificado → vista previa en el lienzo.
//   - "crear": devuelve un artifact nuevo para el tema → vista previa en el lienzo.
//   - "tema": varios artifacts (un tema entero, existente o nuevo) → el back propone un plan, que sale
//     como tarjeta en el chat; se cambia pidiéndolo en el chat y, al aceptarlo, el back genera los
//     niveles en segundo plano (chatTools.js).
// Todo documento pasa por el mismo validador que las ediciones del profe; si falla,
// se le devuelven los errores para que lo corrija. El profe acepta o descarta.
//
// La llamada a OpenAI la hace el back (POST /ai/chat): la clave solo vive en su .env.
// En desarrollo, Vite redirige /api/* al back (vite.config.ts).
import { CATALOGO, LAYOUTS, COMUNES, FORMATO, EVENTOS_REGLA, ACCIONES_REGLA } from '../schema/catalogo.js';
import { validar } from '../schema/validar.js';
import { md } from '../schema/md.js';
import { MAX_ARTIFACTS, POLL_MS } from './chatTools.js';

const CLAVE = 'aula-editor.ia';
const MAX_REINTENTOS = 2;
const TURNOS_DE_CONTEXTO = 6;

// Solo preferencias (el modelo); nunca claves. Si quedó alguna clave guardada de antes, se borra.
function leerConfig() {
  let c = {};
  try { c = JSON.parse(localStorage.getItem(CLAVE)) ?? {}; } catch { /* sin almacenamiento */ }
  if ('apiKey' in c) { delete c.apiKey; try { localStorage.setItem(CLAVE, JSON.stringify(c)); } catch { /* */ } }
  return { modelo: '', ...c };
}

const ARRANCAR_BACK = 'Arranca el back: cd back && uv run python -m uvicorn app.main:app --reload';
/** Qué servicios tiene configurados el back (GET /ai/status). */
export async function estadoBack() {
  try {
    const r = await fetch('/api/ai/status');
    if (!r.ok) throw new Error();
    return { conectado: true, ...(await r.json()) };
  } catch {
    return { conectado: false, openai: false, elevenlabs: false };
  }
}

// Descripción del formato generada desde el catálogo (fuente única).
function describirFormato() {
  const tipos = Object.entries(CATALOGO).map(([tipo, d]) => {
    const props = d.props.map((p) => `${p.name}: ${p.kind === 'enum' ? p.options.join('|') : p.kind}${p.ayuda ? ` ${p.ayuda}` : ''}`).join('; ');
    return `- ${tipo}${d.fase === 3 ? ' (aún no se pinta: evítalo)' : ''}: ${props}`;
  }).join('\n');
  const layouts = Object.entries(LAYOUTS).map(([k, v]) => `- ${k}: zonas ${v.zonas.join(', ')} (${v.uso})`).join('\n');
  return `Formato "${FORMATO}". Raíz:
{ "format": "${FORMATO}", "id", "title", "kind": "theory"|"practice", "concepts": [ids], "language": "python",
  "completion": "all_screens"|"all_interactives_solved"|"last_screen", "hints": [{ "level", "text" }], "screens": [Screen] }
Screen: { "id", "layout", "objects": [Objeto], "steps": [Paso], "rules": [Regla] }
Layouts:
${layouts}
Objeto: { "id" (único en todo el artifact), "type", "zone" (una zona del layout; los "blank" y "find_bug" con "in" no llevan zona), ...propiedades del tipo }
Propiedades comunes: ${COMUNES.map((p) => `${p.name}: ${p.kind === 'enum' ? p.options.join('|') : p.kind}`).join('; ')}
Tipos:
${tipos}
Paso: { "id", "narration"?, "waitFor"?: id de un interactivo (el alumno no avanza hasta resolverlo), "origin": "manual"|"trace",
  "changes": [{ "object", "property", "value" }] }  (estado en el paso k = inicial + cambios de los pasos 1..k)
Regla: { "when": { "event": ${EVENTOS_REGLA.join('|')}, "object"?, "if"?: "correct"|"incorrect"|{ "option": id }|{ "misconception": id } },
  "do": [{ "action": ${ACCIONES_REGLA.join('|')}, "object"?, "step"?, "screen"? }] }`;
}

let sistemaCache = null;
async function sistema() {
  if (sistemaCache) return sistemaCache;
  const ejemplo = await (await fetch(new URL('../examples/traza-acumulador.json', import.meta.url))).json();
  sistemaCache = `Eres el asistente de un editor de contenido educativo de informática. Hablas con un PROFESOR en español.
Los contenidos son artifacts: DOCUMENTOS JSON (nunca HTML, CSS ni JavaScript) que un player pinta.

Responde SIEMPRE con este JSON:
{ "mensaje": texto corto para el chat (markdown limitado),
  "accion": "responder" | "editar" | "crear" | "tema",
  "documento": el artifact completo si accion es "editar" o "crear"; null si es "responder" o "tema" }
- "editar": modifica el artifact actual. Conserva los ids y todo lo que el profe no pidió cambiar.
- "crear": solo si el profe pide UN artifact NUEVO. Será para el tema actual.
- Si el profe ha subido material (te llega como mensaje de sistema), básate en él.
- "tema": si el profe pide VARIOS artifacts, todos los niveles de un tema, un tema nuevo, o quiere cambiar el
  plan_pendiente (p. ej. «hazme todo el tema», «crea el tema de funciones con teoría y prácticas», «quita el 3»,
  «añade uno de huecos»). NO metas varios contenidos en un solo artifact ni modifiques el actual. Responde
  documento null y además:
  "tema": { "topic_id": id de temas_de_la_asignatura si es para un tema que ya existe (el del artifact abierto si
              no nombra otro), o null,
            "titulo_nuevo": título corto si pide un tema que no existe; si no, null,
            "descripcion": una frase sobre el tema nuevo, o "",
            "pedido": lo que quiere el profe para ese tema, en una petición completa y autosuficiente (si cambia
              el plan_pendiente, solo el cambio),
            "revisa_plan": true si pide cambiar el plan_pendiente; si no, false,
            "idioma": "ca" | "es" | "en" (el idioma en que escribe el profe, salvo que pida otro),
            "lenguaje": lenguaje de programación ("python" si no dice otro),
            "max_niveles": cuántos niveles pide (6 si no lo dice; como mucho ${MAX_ARTIFACTS}) }
  En "mensaje", una frase con lo que vas a preparar: el editor enseñará el plan para que lo revise.
- "responder": preguntas, opiniones o dudas, sin cambiar nada.
- En "mensaje" explica en 1-3 frases qué has hecho o qué propones. No repitas el JSON.
- Si te indican un objeto seleccionado, céntrate en él salvo que la petición diga otra cosa.

${describirFormato()}

Reglas de contenido:
- Cada respuesta incorrecta esperada lleva "misconception" (id en kebab-case, p. ej. "overwrites-accumulator") y su "feedback".
- El alumno no escribe código desde cero: lee (trazas, predicciones), ordena (parsons), completa (blank) o encuentra el fallo (find_bug).
- Las pistas guían sin dar la respuesta, de más vaga a más concreta.
- Código en Python salvo que el profe pida otro. Textos en español.
- Pasos de una traza: valores exactamente correctos y "origin": "manual".
- En teoría, pon "narration" en cada paso: una o dos frases claras, pensadas para leerse en voz alta (sin símbolos raros).

Ejemplo de artifact válido (traza con pregunta a mitad):
${JSON.stringify(ejemplo)}`;
  return sistemaCache;
}

// The active material of the subject (chatTools.js, chips above the chat box): the back adds its text to the prompt.
let chatMaterials = () => null;

async function llamarIA(config, mensajes) {
  let r;
  try {
    r = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: mensajes, ...(chatMaterials() ?? {}) }),
    });
  } catch {
    throw new Error(`No hay conexión con el back. ${ARRANCAR_BACK}`);
  }
  if (!r.ok) {
    const detalle = await r.json().then((d) => (typeof d.detail === 'string' ? d.detail : JSON.stringify(d.detail)), () => null);
    throw new Error(detalle ?? (r.status >= 500 ? `El back no responde (${r.status}). ${ARRANCAR_BACK}` : `Error ${r.status}`));
  }
  const datos = await r.json();
  return { texto: datos.text ?? '{}', uso: { prompt_tokens: datos.input_tokens, completion_tokens: datos.output_tokens } };
}

/** Un turno de chat: llamada + validación + reintento con los errores. */
async function conversar({ historial, prompt, documento, seleccion, tema, forzarCrear, temas = [], planPendiente = null }, config, progreso) {
  const contexto = {
    peticion_del_profesor: prompt,
    tema: tema?.title ?? null,
    tema_id: tema?.id ?? null,
    temas_de_la_asignatura: temas.map((t) => ({ id: t.id, titulo: t.title, niveles: t.artifacts.map((a) => a.title) })),
    plan_pendiente: planPendiente,
    otros_artifacts_del_tema: tema?.artifacts.map((a) => a.title) ?? [],
    objeto_seleccionado: seleccion ?? null,
    documento_actual: forzarCrear ? null : documento ?? null,
    ...(forzarCrear ? { nota: 'El profe quiere un artifact NUEVO: usa accion "crear".' } : {}),
  };
  const mensajes = [
    { role: 'system', content: await sistema() },
    ...historial.slice(-TURNOS_DE_CONTEXTO).map((m) => ({ role: m.rol === 'profe' ? 'user' : 'assistant', content: m.texto })),
    { role: 'user', content: JSON.stringify(contexto) },
  ];
  const uso = { entrada: 0, salida: 0, llamadas: 0 };
  for (let intento = 0; intento <= MAX_REINTENTOS; intento++) {
    progreso(intento ? `Corrigiendo errores (intento ${intento + 1})…` : 'Pensando…');
    const r = await llamarIA(config, mensajes);
    uso.entrada += r.uso.prompt_tokens ?? 0; uso.salida += r.uso.completion_tokens ?? 0; uso.llamadas++;
    let res;
    try { res = JSON.parse(r.texto); } catch { res = null; }
    if (res?.accion === 'tema' && !forzarCrear) return { mensaje: String(res.mensaje ?? ''), accion: 'tema', tema: res.tema ?? {}, uso };
    const accion = ['editar', 'crear'].includes(res?.accion) ? res.accion : 'responder';
    if (res && accion === 'responder') return { mensaje: String(res.mensaje ?? ''), accion, uso };
    const errores = !res ? ['la respuesta no es JSON válido'] : !res.documento ? ['falta "documento"'] : validar(res.documento);
    if (!errores.length) return { mensaje: String(res.mensaje ?? ''), accion, doc: res.documento, uso };
    if (intento === MAX_REINTENTOS) return { mensaje: String(res?.mensaje ?? ''), accion, doc: res?.documento ?? null, uso, errores };
    mensajes.push({ role: 'assistant', content: r.texto });
    mensajes.push({ role: 'user', content: `El documento no pasa la validación. Corrige estos errores y responde con el mismo formato:\n- ${errores.join('\n- ')}` });
  }
}

export function resumenCambios(antes, despues) {
  const objs = (d) => new Map((d?.screens ?? []).flatMap((s) => s.objects.map((o) => [o.id, JSON.stringify(o)])));
  const a = objs(antes); const b = objs(despues);
  const pasos = (d) => (d?.screens ?? []).reduce((n, s) => n + (s.steps?.length ?? 0), 0);
  if (!antes) return [`${despues.screens.length} pantalla(s) · ${b.size} objetos · ${pasos(despues)} pasos`];
  const anadidos = [...b.keys()].filter((k) => !a.has(k));
  const quitados = [...a.keys()].filter((k) => !b.has(k));
  const cambiados = [...b.keys()].filter((k) => a.has(k) && a.get(k) !== b.get(k));
  const out = [
    antes.title !== despues.title ? `Título: «${despues.title}»` : null,
    anadidos.length ? `Añade ${anadidos.join(', ')}` : null,
    cambiados.length ? `Cambia ${cambiados.join(', ')}` : null,
    quitados.length ? `Quita ${quitados.join(', ')}` : null,
    pasos(antes) !== pasos(despues) ? `Pasos: ${pasos(antes)} → ${pasos(despues)}` : null,
  ].filter(Boolean);
  return out.length ? out : ['Sin cambios visibles'];
}

// Sugerencias según lo que esté seleccionado.
function sugerencias(sel) {
  const porTipo = {
    choice: ['Añade otra opción trampa basada en un error típico', 'Mejora el feedback de las opciones incorrectas'],
    code: ['Añade anotaciones a las líneas clave', 'Simplifica este código para principiantes'],
    parsons: ['Añade una línea trampa más', 'Haz el programa un paso más largo'],
    find_bug: ['Añade las líneas que los alumnos suelen señalar por error'],
    blank: ['Añade más respuestas incorrectas esperadas con su feedback'],
    flashcard: ['Haz la pregunta más concreta y la respuesta más corta'],
    text: ['Reescríbelo más claro y corto'], note: ['Reescríbelo más claro y corto'],
  };
  if (sel) return porTipo[sel.type] ?? ['Mejora este objeto'];
  return ['¿Qué le falta a este ejercicio?', 'Añade una pregunta a mitad de la traza', 'Escribe 3 pistas graduadas', 'Hazlo un poco más fácil'];
}

/**
 * Monta el chat en `contenedor`.
 * api: { documento(), artId(), seleccion(), temaActual(), mostrarPropuesta(p) → id,
 *        aceptar(id), descartar(id), deseleccionar(), abrirModal, cerrarModal, h }
 */
export function montarChat(contenedor, api) {
  const { h } = api;
  const tools = api.herramientas ?? null; // chatTools.js: material y planes de varios niveles
  if (tools) chatMaterials = () => tools.chatMaterials();
  let config = leerConfig();
  let ocupado = false;
  const conversaciones = new Map(); // artId → [{ rol, texto, propuesta?, estado? }]
  const tarjetas = new Map(); // id de propuesta → { msg, repintar }

  const lista = h('div', { class: 'chat-mensajes', 'aria-live': 'polite' });
  const sugeridas = h('div', { class: 'chat-sugeridas' });
  const contexto = h('div', { class: 'chat-contexto' });
  const entrada = h('textarea', { rows: 1, placeholder: 'Escribe a la IA…', 'aria-label': 'Mensaje para la IA' });
  const enviarBtn = h('button', { class: 'chat-enviar', title: 'Enviar (Enter)', 'aria-label': 'Enviar' }, '↑');
  // Material del profe: 📎 sube ficheros a la asignatura; los chips activos van con cada petición.
  const chipsMaterial = h('div', { class: 'chat-material' });
  const ficheros = h('input', { type: 'file', multiple: true, hidden: true, accept: '.pdf,.docx,.txt,.md,.csv,.py,.java,.js,.ts,.c,.cpp,.html,.sql,.tex' });
  const clip = h('button', { class: 'chat-clip', title: 'Subir material (PDF, Word, apuntes, código): la IA se basará en él', 'aria-label': 'Subir material', onclick: () => ficheros.click() }, '📎');
  contenedor.replaceChildren(
    h('div', { class: 'chat-cab' }, h('span', { class: 'ia-chispa' }, '✦'), h('strong', {}, 'Asistente')),
    lista,
    h('div', { class: 'chat-pie' }, sugeridas, h('div', { class: 'chat-caja' }, chipsMaterial, contexto,
      h('div', { class: 'chat-fila' }, ...(tools ? [clip, ficheros] : []), entrada, enviarBtn))));

  async function pintarMaterial() {
    if (!tools) return;
    chipsMaterial.replaceChildren(...tools.list().map((m) => h('span', {
      class: `chip-mat ${m.active ? '' : 'apagado'} ${m.subiendo ? 'subiendo' : ''}`,
      title: m.subiendo ? 'Subiendo…' : `${m.filename} · ${m.chars?.toLocaleString() ?? ''} caracteres · ${m.active ? 'la IA lo usa (clic para no usarlo)' : 'la IA no lo usa (clic para usarlo)'}`,
    },
    h('button', { class: 'chip-mat-nombre', disabled: m.subiendo, onclick: () => { tools.toggle(m.id); pintarMaterial(); } }, `📄 ${m.filename}`),
    m.subiendo ? null : h('button', { class: 'chip-mat-borrar', title: 'Borrar de la asignatura', 'aria-label': `Borrar ${m.filename}`, onclick: async () => {
      if (!confirm(`¿Borrar «${m.filename}» de la asignatura? La IA dejará de usarlo.`)) return;
      try { await tools.remove(m.id); } catch (e) { historial().push({ rol: 'error', texto: e.message }); pintarLista(); }
      pintarMaterial();
    } }, '✕'))));
  }
  ficheros.onchange = async () => {
    for (const file of [...ficheros.files]) {
      const marca = h('span', { class: 'chip-mat subiendo' }, `⏳ ${file.name}`);
      chipsMaterial.append(marca);
      try { await tools.upload(file); }
      catch (e) { historial().push({ rol: 'error', texto: `${file.name}: ${e.message}` }); pintarLista(); }
      marca.remove(); pintarMaterial();
    }
    ficheros.value = '';
  };
  if (tools) tools.load().then(pintarMaterial, () => {});

  // ---------- planes de varios niveles (acción "tema") ----------
  const ESTADO_NIVEL = { pending: 'en cola', generating: 'escribiendo…', ready: 'guardando…', saved: '✓', failed: '✗ no se pudo' };
  const todosLosMensajes = () => [...conversaciones.values()].flat();
  /** El último plan sin aceptar ni descartar: lo que el profe cambia con «quita el 3». */
  function planPendiente() {
    return todosLosMensajes().filter((m) => m.plan && m.estado === 'pendiente').at(-1) ?? null;
  }
  async function proponerPlan(m, t = {}, pedidoProfe, temaActual) {
    const pendiente = planPendiente();
    const revisa = Boolean(t.revisa_plan && pendiente);
    let destino;
    if (revisa) destino = pendiente.plan.destino;
    else {
      const existente = (api.temas?.() ?? []).find((x) => x.id === t.topic_id);
      const nuevo = typeof t.titulo_nuevo === 'string' ? t.titulo_nuevo.trim().slice(0, 120) : '';
      if (existente) destino = { topic_id: existente.id, titulo: existente.title };
      else if (nuevo) destino = { new_topic: { title: nuevo, description: String(t.descripcion ?? '').slice(0, 1000) }, titulo: nuevo, nuevo: true };
      else if (temaActual) destino = { topic_id: temaActual.id, titulo: temaActual.title };
      else destino = { new_topic: { title: 'Nuevo tema', description: '' }, titulo: 'Nuevo tema', nuevo: true };
    }
    const anterior = revisa ? pendiente.plan.peticion : null;
    const peticion = {
      prompt: String(t.pedido || pedidoProfe).slice(0, 4000),
      material_ids: tools.activeIds(),
      locale: ['ca', 'es', 'en'].includes(t.idioma) ? t.idioma : anterior?.locale ?? api.locale ?? 'es',
      language: String(t.lenguaje || anterior?.language || 'python').slice(0, 40),
      ...(destino.topic_id ? { topic_id: destino.topic_id } : { new_topic: destino.new_topic }),
    };
    const maximo = Math.min(MAX_ARTIFACTS, Math.max(1, Number(t.max_niveles) || 6));
    const plan = await tools.plan({
      ...peticion, max_artifacts: maximo,
      ...(revisa ? { previous_plan: { summary: pendiente.plan.summary, artifacts: pendiente.plan.items } } : {}),
    });
    if (!plan.artifacts.length) throw new Error('la IA no ha propuesto ningún nivel');
    if (revisa) pendiente.estado = 'sustituido';
    m.plan = { destino, peticion: revisa ? { ...anterior, prompt: `${anterior.prompt}\n${peticion.prompt}`, material_ids: peticion.material_ids } : peticion, summary: plan.summary, items: plan.artifacts };
    m.estado = 'pendiente';
  }
  async function generarPlan(m) {
    m.estado = 'generando'; m.error = null; pintarLista();
    try {
      m.trabajo = await tools.generate({ ...m.plan.peticion, artifacts: m.plan.items });
      setTimeout(() => seguirTrabajo(m), POLL_MS);
    } catch (e) { m.estado = 'pendiente'; m.error = e.message; }
    pintarLista();
  }
  async function seguirTrabajo(m) {
    try { m.trabajo = await tools.job(m.trabajo.id); }
    catch (e) { m.estado = 'fallido'; m.error = e.message; pintarLista(); return; }
    if (m.trabajo.status === 'running') { pintarLista(); setTimeout(() => seguirTrabajo(m), POLL_MS); return; }
    m.creados = m.trabajo.items.filter((x) => x.status === 'saved').map((x) => x.artifact_id);
    m.estado = m.creados.length ? 'hecho' : 'fallido';
    pintarLista();
    if (m.creados.length) await api.recargar?.();
  }
  function tarjetaPlan(m) {
    const p = m.plan;
    const items = m.trabajo?.items;
    const n = p.items.length;
    const pie = {
      pendiente: () => [
        h('button', { class: 'mini ia', onclick: () => generarPlan(m) }, `✦ Generar ${n} ${n === 1 ? 'nivel' : 'niveles'}`),
        h('button', { class: 'mini', onclick: () => { m.estado = 'descartado'; pintarLista(); } }, 'Descartar'),
        h('span', { class: 'prop-vista' }, 'Para cambiarlo, pídelo aquí'),
      ],
      generando: () => [h('span', { class: 'prop-vista' }, 'Generando y validando cada nivel (alrededor de un minuto)…')],
      hecho: () => [
        h('span', {}, `✓ ${m.creados.length} de ${n} ${n === 1 ? 'nivel creado' : 'niveles creados'} en «${m.trabajo.topic_title}»`),
        h('button', { class: 'mini ia', onclick: () => api.abrir?.(m.creados[0]) }, 'Abrir el primero'),
      ],
      fallido: () => [h('span', { class: 'prop-error' }, 'No se ha podido crear ningún nivel.')],
      descartado: () => [h('span', { class: 'prop-vista' }, 'Descartado')],
      sustituido: () => [h('span', { class: 'prop-vista' }, 'Sustituido por el plan nuevo')],
    }[m.estado] ?? (() => []);
    return h('div', { class: `prop plan estado-${m.estado}` },
      h('div', { class: 'prop-titulo' }, `${p.destino.nuevo ? 'Tema nuevo' : 'Tema'} «${p.destino.titulo}» · ${n} ${n === 1 ? 'nivel' : 'niveles'}`),
      p.summary ? h('div', { class: 'plan-resumen' }, p.summary) : null,
      h('ol', { class: 'plan-niveles' }, p.items.map((it, i) => {
        const st = items?.[i];
        return h('li', { title: it.goal },
          h('span', { class: `chip-kind ${it.kind}` }, it.kind === 'theory' ? 'teoría' : 'práctica'), ` ${it.title}`,
          it.prerequisites.length ? h('small', { class: 'plan-req', title: 'Requiere antes' }, ` ← ${it.prerequisites.map((x) => x + 1).join(', ')}`) : null,
          st ? h('span', { class: `nivel-estado ${st.status}` }, ` ${ESTADO_NIVEL[st.status] ?? st.status}`) : null,
          st?.errors?.length ? h('details', {}, h('summary', {}, 'Por qué'), st.errors.slice(0, 5).map((e) => h('div', {}, e))) : null);
      })),
      m.error ? h('div', { class: 'prop-error' }, `⚠ ${m.error}`) : null,
      h('div', { class: 'prop-botones' }, pie()));
  }

  const historial = () => {
    const id = api.artId() ?? '_';
    if (!conversaciones.has(id)) conversaciones.set(id, []);
    return conversaciones.get(id);
  };

  function burbuja(m) {
    if (m.rol === 'profe') return h('div', { class: 'msg profe' }, m.texto);
    if (m.rol === 'pensando') return h('div', { class: 'msg ia pensando' }, h('span', { class: 'puntos' }, h('i'), h('i'), h('i')), h('span', {}, m.texto));
    if (m.rol === 'error') return h('div', { class: 'msg error' }, m.texto, m.accion ? h('button', { class: 'mini', onclick: m.accion.fn }, m.accion.texto) : null);
    const el = h('div', { class: 'msg ia' }, h('div', { class: 'msg-texto' }));
    el.firstChild.innerHTML = md(m.texto || (m.propuesta ? 'Aquí tienes mi propuesta.' : '…'));
    if (m.propuesta) el.append(tarjeta(m));
    if (m.plan) el.append(tarjetaPlan(m));
    return el;
  }

  function tarjeta(m) {
    const p = m.propuesta;
    const caja = h('div', { class: `prop estado-${m.estado}` });
    const pintar = () => {
      caja.className = `prop estado-${m.estado}`;
      caja.replaceChildren(...[
        h('div', { class: 'prop-titulo' }, p.modo === 'crear' ? `Nuevo artifact · «${p.doc.title}»` : 'Cambios propuestos'),
        p.extra?.refuerzo ? h('div', { class: 'prop-refuerzo' }, `Refuerzo: irá justo después de la sala ${p.extra.sala} (opcional, no bloquea a nadie). Al añadirlo podrás avisar a ${p.extra.alumnos.length} alumno${p.extra.alumnos.length === 1 ? '' : 's'} que fallaron.`) : null,
        p.errores ? h('div', { class: 'prop-error' }, `⚠ Sigue con ${p.errores.length} error(es): ${p.errores[0]}`) : null,
        h('ul', {}, p.resumen.map((x) => h('li', {}, x))),
        m.estado === 'pendiente'
          ? h('div', { class: 'prop-botones' },
            h('button', { class: 'mini ia', onclick: () => api.aceptar(p.id) }, p.modo === 'crear' ? 'Añadir al tema' : 'Aceptar'),
            h('button', { class: 'mini', onclick: () => api.descartar(p.id) }, 'Descartar'),
            h('button', { class: 'mini enlace', onclick: () => api.abrirModal('JSON propuesto', h('pre', {}, JSON.stringify(p.doc, null, 2))) }, 'JSON'),
            h('span', { class: 'prop-vista' }, '👁 en el lienzo'))
          : h('div', { class: 'prop-estado' }, m.estado === 'aceptada' ? '✓ Aplicado · Ctrl+Z para deshacer' : 'Descartado'),
      ].filter(Boolean));
    };
    tarjetas.set(p.id, { msg: m, pintar });
    pintar();
    return caja;
  }

  function pintarLista() {
    const msgs = historial();
    lista.replaceChildren(...(msgs.length ? msgs.map(burbuja) : [bienvenida()]));
    lista.scrollTop = lista.scrollHeight;
  }

  function bienvenida() {
    return h('div', { class: 'chat-vacio' },
      h('div', { class: 'chat-vacio-ico' }, '✦'),
      h('strong', {}, 'Pídeme cambios, un nivel nuevo o un tema entero'),
      h('p', {}, 'Los cambios se ven en el lienzo antes de aplicarlos; los temas, como un plan que puedes ajustar. Con 📎 subes apuntes o PDFs para que me base en ellos.'),
      avisoBack);
  }

  function pintarContexto() {
    const sel = api.seleccion();
    contexto.replaceChildren(...(sel
      ? [h('span', { class: 'chip-ctx' }, `Sobre ${sel.id}`, h('button', { title: 'Hablar del artifact entero', 'aria-label': 'Quitar', onclick: () => api.deseleccionar() }, '✕'))]
      : api.documento() ? [h('span', { class: 'chip-ctx suave' }, `Sobre «${api.documento().title}»`)] : []));
    entrada.placeholder = sel ? `Pide algo sobre ${sel.id}…` : 'Pide cambios, un nivel nuevo o un tema entero…';
    sugeridas.replaceChildren(...(api.documento() && !ocupado ? sugerencias(sel).slice(0, 3) : []).map((t) => h('button', { class: 'chip-sug', onclick: () => enviar(t) }, t)));
  }

  // Aviso en la bienvenida si el back no está arrancado o le falta la clave.
  const avisoBack = h('div', { class: 'aviso-back' });
  async function comprobarBack() {
    const e = await estadoBack();
    avisoBack.textContent = !e.conectado ? `⚠ No hay conexión con el back. ${ARRANCAR_BACK}` : !e.openai ? '⚠ Al back le falta OPENAI_API_KEY en su .env.' : '';
    return e;
  }

  async function enviar(texto, { forzarCrear = false, tema = null, extra = null } = {}) {
    texto = texto.trim();
    if (!texto || ocupado) return;
    const msgs = historial();
    const previos = msgs.filter((m) => m.rol === 'profe' || m.rol === 'ia');
    msgs.push({ rol: 'profe', texto });
    const pensando = { rol: 'pensando', texto: 'Pensando…' };
    const quitarPensando = () => { const i = msgs.indexOf(pensando); if (i >= 0) msgs.splice(i, 1); };
    msgs.push(pensando);
    entrada.value = ''; autoAlto();
    ocupado = true; enviarBtn.disabled = true; pintarContexto(); pintarLista();
    const documento = api.documento();
    const temaUsado = tema ?? api.temaActual();
    try {
      const pendiente = planPendiente();
      const r = await conversar({
        historial: previos, prompt: texto, documento, seleccion: api.seleccion()?.id, tema: temaUsado, forzarCrear,
        temas: api.temas?.() ?? [],
        planPendiente: pendiente ? { tema: pendiente.plan.destino.titulo, niveles: pendiente.plan.items.map((x, i) => `${i + 1}. [${x.kind}] ${x.title}`) } : null,
      }, config,
        (t) => { pensando.texto = t; pintarLista(); });
      quitarPensando();
      const m = { rol: 'ia', texto: r.mensaje };
      if (r.accion === 'tema' && tools) {
        pensando.texto = 'Preparando el plan…'; msgs.push(pensando); pintarLista();
        try { await proponerPlan(m, r.tema, texto, temaUsado); }
        catch (e) { m.texto = `${r.mensaje}\n\n⚠ No he podido preparar el plan: ${e.message}`; }
        quitarPensando();
      } else if (r.doc && r.accion !== 'responder') {
        const modo = r.accion === 'crear' || !documento ? 'crear' : 'editar';
        m.propuesta = { modo, doc: r.doc, tema: temaUsado, extra, errores: r.errores, uso: r.uso, resumen: resumenCambios(modo === 'editar' ? documento : null, r.doc) };
        m.estado = 'pendiente';
        m.propuesta.id = api.mostrarPropuesta(m.propuesta);
      } else if (r.errores) {
        m.texto = `${r.mensaje}\n\n⚠ No he conseguido un documento válido: ${r.errores[0]}`;
      }
      msgs.push(m);
    } catch (e) {
      quitarPensando();
      msgs.push({ rol: 'error', texto: e.message });
    } finally {
      ocupado = false; enviarBtn.disabled = false;
      pintarContexto(); pintarLista();
    }
  }

  function autoAlto() {
    entrada.style.height = 'auto';
    entrada.style.height = `${Math.min(140, entrada.scrollHeight)}px`;
    entrada.style.overflowY = entrada.scrollHeight > 140 ? 'auto' : 'hidden';
  }
  entrada.addEventListener('input', autoAlto);
  entrada.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(entrada.value); }
  });
  enviarBtn.onclick = () => enviar(entrada.value);
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); entrada.focus(); } });

  pintarLista(); pintarContexto(); void comprobarBack();
  return {
    /** El editor avisa de cambios de artifact o de selección. */
    actualizar() { pintarContexto(); pintarLista(); },
    /** El editor avisa de que una propuesta se aceptó o descartó. */
    propuestaResuelta(id, estado) { const t = tarjetas.get(id); if (t && t.msg.estado === 'pendiente') { t.msg.estado = estado; t.pintar(); } },
    enfocar() { entrada.focus(); },
    /** Deja escrita una petición (p. ej. «Crear refuerzo» desde Mi clase) para que el profe la revise y la envíe. */
    escribir(texto) { entrada.value = texto; autoAlto(); entrada.focus(); entrada.setSelectionRange(texto.length, texto.length); },
    /** Crear un artifact nuevo en un tema (desde la galería). */
    crear(tema, texto, extra = null) { return enviar(texto, { forzarCrear: true, tema, extra }); },
  };
}
