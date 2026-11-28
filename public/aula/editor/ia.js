// Chat con la IA del editor (PROJECT_CONTEXT §6). La IA trabaja sobre el DOCUMENTO JSON
// del artifact y nunca escribe HTML. Responde { mensaje, accion, documento }:
//   - "responder": solo contesta en el chat.
//   - "editar": devuelve el artifact modificado → vista previa en el lienzo.
//   - "crear": devuelve un artifact nuevo para el tema → vista previa en el lienzo.
// Todo documento pasa por el mismo validador que las ediciones del profe; si falla,
// se le devuelven los errores para que lo corrija. El profe acepta o descarta.
//
// Para probar: llamada directa a OpenAI desde el navegador con tu clave.
// En la versión real esto vive en el back (POST /topics/:id/generate y /artifacts/:id/ai-edit).
import { CATALOGO, LAYOUTS, COMUNES, FORMATO, EVENTOS_REGLA, ACCIONES_REGLA } from '../schema/catalogo.js';
import { validar } from '../schema/validar.js';
import { md } from '../schema/md.js';

const CLAVE = 'aula-editor.ia';
const MAX_REINTENTOS = 2;
const TURNOS_DE_CONTEXTO = 6;

function leerConfig() {
  try { return { apiKey: '', modelo: 'gpt-5-mini', ...JSON.parse(localStorage.getItem(CLAVE)) }; } catch { return { apiKey: '', modelo: 'gpt-5-mini' }; }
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
  const ejemplo = await (await fetch('../examples/traza-acumulador.json')).json();
  sistemaCache = `Eres el asistente de un editor de contenido educativo de informática. Hablas con un PROFESOR en español.
Los contenidos son artifacts: DOCUMENTOS JSON (nunca HTML, CSS ni JavaScript) que un player pinta.

Responde SIEMPRE con este JSON:
{ "mensaje": texto corto para el chat (markdown limitado),
  "accion": "responder" | "editar" | "crear",
  "documento": el artifact completo si accion es "editar" o "crear"; null si es "responder" }
- "editar": modifica el artifact actual. Conserva los ids y todo lo que el profe no pidió cambiar.
- "crear": solo si el profe pide un artifact NUEVO. Será para el tema actual.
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

Ejemplo de artifact válido (traza con pregunta a mitad):
${JSON.stringify(ejemplo)}`;
  return sistemaCache;
}

async function llamarOpenAI(config, mensajes) {
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify({ model: config.modelo || 'gpt-5-mini', response_format: { type: 'json_object' }, messages: mensajes }),
  });
  if (!r.ok) {
    const msg = await r.json().then((d) => d.error?.message, () => null);
    throw new Error(`OpenAI respondió ${r.status}${msg ? `: ${msg}` : ''}`);
  }
  const datos = await r.json();
  return { texto: datos.choices?.[0]?.message?.content ?? '{}', uso: datos.usage ?? {} };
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
    const r = await llamarOpenAI(config, mensajes);
    uso.entrada += r.uso.prompt_tokens ?? 0; uso.salida += r.uso.completion_tokens ?? 0; uso.llamadas++;
    let res;
    try { res = JSON.parse(r.texto); } catch { res = null; }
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
    h('div', { class: 'chat-cab' }, h('span', { class: 'ia-chispa' }, '✦'), h('strong', {}, 'Asistente'), h('span', { class: 'sep' }),
      h('button', { class: 'mini', title: 'Configurar la IA', onclick: () => configurar() }, '⚙')),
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
    return el;
  }

  function tarjeta(m) {
    const p = m.propuesta;
    const caja = h('div', { class: `prop estado-${m.estado}` });
    const pintar = () => {
      caja.className = `prop estado-${m.estado}`;
      caja.replaceChildren(...[
        h('div', { class: 'prop-titulo' }, p.modo === 'crear' ? `Nuevo artifact · «${p.doc.title}»` : 'Cambios propuestos'),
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
      !config.apiKey ? h('button', { class: 'mini ia', onclick: () => configurar() }, 'Configurar la IA') : null);
  }

  function pintarContexto() {
    const sel = api.seleccion();
    contexto.replaceChildren(...(sel
      ? [h('span', { class: 'chip-ctx' }, `Sobre ${sel.id}`, h('button', { title: 'Hablar del artifact entero', 'aria-label': 'Quitar', onclick: () => api.deseleccionar() }, '✕'))]
      : api.documento() ? [h('span', { class: 'chip-ctx suave' }, `Sobre «${api.documento().title}»`)] : []));
    entrada.placeholder = sel ? `Pide algo sobre ${sel.id}…` : api.documento() ? 'Pide cambios o pregunta…' : 'Pide un artifact nuevo para el tema…';
    sugeridas.replaceChildren(...(api.documento() && !ocupado ? sugerencias(sel).slice(0, 3) : []).map((t) => h('button', { class: 'chip-sug', onclick: () => enviar(t) }, t)));
  }

  function configurar() {
    const clave = h('input', { type: 'password', placeholder: 'sk-…', value: config.apiKey, autocomplete: 'off' });
    const modelo = h('input', { placeholder: 'gpt-5-mini', value: config.modelo });
    api.abrirModal('Configurar la IA', h('div', { class: 'form-ia' },
      h('label', {}, 'Clave de OpenAI', clave, h('span', { class: 'ayuda' }, 'Solo para probar: se guarda en este navegador. En producción la IA se llama desde el back.')),
      h('label', {}, 'Modelo', modelo),
      h('div', { class: 'botones' }, h('button', { class: 'primario', onclick: () => {
        config = { apiKey: clave.value.trim(), modelo: modelo.value.trim() || 'gpt-5-mini' };
        try { localStorage.setItem(CLAVE, JSON.stringify(config)); } catch { /* sin almacenamiento */ }
        api.cerrarModal(); pintarLista(); entrada.focus();
      } }, 'Guardar'))));
    setTimeout(() => clave.focus());
  }

  async function enviar(texto, { forzarCrear = false, tema = null } = {}) {
    texto = texto.trim();
    if (!texto || ocupado) return;
    if (!config.apiKey) return configurar();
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
      if (r.doc && r.accion !== 'responder') {
        const modo = r.accion === 'crear' || !documento ? 'crear' : 'editar';
        m.propuesta = { modo, doc: r.doc, tema: temaUsado, errores: r.errores, uso: r.uso, resumen: resumenCambios(modo === 'editar' ? documento : null, r.doc) };
        m.estado = 'pendiente';
        m.propuesta.id = api.mostrarPropuesta(m.propuesta);
      } else if (r.errores) {
        m.texto = `${r.mensaje}\n\n⚠ No he conseguido un documento válido: ${r.errores[0]}`;
      }
      msgs.push(m);
    } catch (e) {
      msgs.splice(msgs.indexOf(pensando), 1);
      msgs.push({ rol: 'error', texto: e.message, accion: /401|clave|key/i.test(e.message) ? { texto: 'Revisar clave', fn: configurar } : null });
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

  pintarLista(); pintarContexto();
  return {
    /** El editor avisa de cambios de artifact o de selección. */
    actualizar() { pintarContexto(); pintarLista(); },
    /** El editor avisa de que una propuesta se aceptó o descartó. */
    propuestaResuelta(id, estado) { const t = tarjetas.get(id); if (t && t.msg.estado === 'pendiente') { t.msg.estado = estado; t.pintar(); } },
    enfocar() { entrada.focus(); },
    /** Crear un artifact nuevo en un tema (desde la galería). */
    crear(tema, texto) { return enviar(texto, { forzarCrear: true, tema }); },
  };
}
