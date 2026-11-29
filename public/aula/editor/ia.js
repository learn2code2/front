// Chat con la IA del editor (PROJECT_CONTEXT §6). La IA trabaja sobre el DOCUMENTO JSON
// del artifact y nunca escribe HTML. Responde { mensaje, accion, documento }:
//   - "responder": solo contesta en el chat.
//   - "editar": devuelve el artifact modificado → vista previa en el lienzo.
//   - "crear": devuelve un artifact nuevo para el tema → vista previa en el lienzo.
// Todo documento pasa por el mismo validador que las ediciones del profe; si falla,
// se le devuelven los errores para que lo corrija. El profe acepta o descarta.
//
// La llamada a OpenAI la hace el back (POST /ai/chat): la clave solo vive en su .env.
// En desarrollo, Vite redirige /api/* al back (vite.config.ts).
import { CATALOGO, LAYOUTS, COMUNES, FORMATO, EVENTOS_REGLA, ACCIONES_REGLA } from '../schema/catalogo.js';
import { validar } from '../schema/validar.js';
import { md } from '../schema/md.js';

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
- "tema": si el profe pide VARIOS artifacts, todos los niveles de un tema o un tema entero (p. ej. «hazme todos
  los artifacts del tema», «crea el tema de bucles con teoría y prácticas»). NO metas varios contenidos en un
  solo artifact ni modifiques el actual: responde "tema" con documento null; el editor preparará un plan con un
  artifact por parte. En "mensaje" di en una frase qué artifacts tendría el tema.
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

// The teacher's material ticked «Usar en el chat» (topicGen.js): the back adds its text to the prompt.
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
async function conversar({ historial, prompt, documento, seleccion, tema, forzarCrear }, config, progreso) {
  const contexto = {
    peticion_del_profesor: prompt,
    tema: tema?.title ?? null,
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
    if (res?.accion === 'tema') return { mensaje: String(res.mensaje ?? ''), accion: 'tema', uso };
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
  if (api.material) chatMaterials = api.material;
  let config = leerConfig();
  let ocupado = false;
  const conversaciones = new Map(); // artId → [{ rol, texto, propuesta?, estado? }]
  const tarjetas = new Map(); // id de propuesta → { msg, repintar }

  const lista = h('div', { class: 'chat-mensajes', 'aria-live': 'polite' });
  const sugeridas = h('div', { class: 'chat-sugeridas' });
  const contexto = h('div', { class: 'chat-contexto' });
  const entrada = h('textarea', { rows: 1, placeholder: 'Escribe a la IA…', 'aria-label': 'Mensaje para la IA' });
  const enviarBtn = h('button', { class: 'chat-enviar', title: 'Enviar (Enter)', 'aria-label': 'Enviar' }, '↑');
  contenedor.replaceChildren(
    h('div', { class: 'chat-cab' }, h('span', { class: 'ia-chispa' }, '✦'), h('strong', {}, 'Asistente')),
    lista,
    h('div', { class: 'chat-pie' }, sugeridas, h('div', { class: 'chat-caja' }, contexto, h('div', { class: 'chat-fila' }, entrada, enviarBtn))));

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
    if (m.planTema) el.append(h('div', { class: 'prop' },
      h('div', { class: 'prop-titulo' }, `Tema «${m.planTema.tema?.title ?? ''}»: varios niveles`),
      h('div', { class: 'prop-botones' },
        h('button', { class: 'mini ia', onclick: () => api.generarTema?.(m.planTema.tema, m.planTema.pedido) }, '✦ Preparar el plan del tema'),
        h('span', { class: 'prop-vista' }, 'Un nivel por parte; el actual no se toca'))));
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
      h('strong', {}, api.documento() ? 'Pídeme cambios en este artifact' : 'Elige un artifact o pídeme uno nuevo'),
      h('p', {}, 'Las propuestas se ven en el lienzo antes de aplicarlas. Selecciona un objeto para hablar solo de él.'),
      avisoBack);
  }

  function pintarContexto() {
    const sel = api.seleccion();
    contexto.replaceChildren(...(sel
      ? [h('span', { class: 'chip-ctx' }, `Sobre ${sel.id}`, h('button', { title: 'Hablar del artifact entero', 'aria-label': 'Quitar', onclick: () => api.deseleccionar() }, '✕'))]
      : api.documento() ? [h('span', { class: 'chip-ctx suave' }, `Sobre «${api.documento().title}»`)] : []));
    entrada.placeholder = sel ? `Pide algo sobre ${sel.id}…` : api.documento() ? 'Pide cambios o pregunta…' : 'Pide un artifact nuevo para el tema…';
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
    msgs.push(pensando);
    entrada.value = ''; autoAlto();
    ocupado = true; enviarBtn.disabled = true; pintarContexto(); pintarLista();
    const documento = api.documento();
    const temaUsado = tema ?? api.temaActual();
    try {
      const r = await conversar({ historial: previos, prompt: texto, documento, seleccion: api.seleccion()?.id, tema: temaUsado, forzarCrear }, config,
        (t) => { pensando.texto = t; pintarLista(); });
      msgs.splice(msgs.indexOf(pensando), 1);
      const m = { rol: 'ia', texto: r.mensaje };
      if (r.accion === 'tema' && api.generarTema && temaUsado) {
        m.planTema = { tema: temaUsado, pedido: texto };
        api.generarTema(temaUsado, texto);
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
      msgs.splice(msgs.indexOf(pensando), 1);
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
