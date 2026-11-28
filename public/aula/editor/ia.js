// IA del editor (PROJECT_CONTEXT §6): genera o modifica el DOCUMENTO JSON del artifact.
// Nunca escribe HTML. Lo que devuelve pasa por el mismo validador que las ediciones
// del profe; si falla, se le devuelven los errores para que lo corrija. La propuesta
// se enseña en el lienzo como vista previa y el profe la acepta o la descarta.
//
// Para probar: llamada directa a OpenAI desde el navegador con tu clave.
// En la versión real esto vive en el back (POST /topics/:id/generate y /artifacts/:id/ai-edit).
import { CATALOGO, LAYOUTS, COMUNES, FORMATO, EVENTOS_REGLA, ACCIONES_REGLA } from '../schema/catalogo.js';
import { validar } from '../schema/validar.js';

const CLAVE = 'aula-editor.ia';
const MAX_REINTENTOS = 2;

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

async function sistema() {
  const ejemplo = await (await fetch('../examples/traza-acumulador.json')).json();
  return `Eres el asistente de un editor de contenido educativo de informática. Ayudas a un PROFESOR.
Produces artifacts como DOCUMENTOS JSON (nunca HTML, CSS ni JavaScript). Un player los pinta.

${describirFormato()}

Reglas:
- Responde SOLO con el documento JSON completo del artifact.
- Cada respuesta incorrecta esperada lleva "misconception" (id en kebab-case, p. ej. "overwrites-accumulator") y su "feedback".
- El alumno no escribe código desde cero: lee (trazas, predicciones), ordena (parsons), completa (blank) o encuentra el fallo (find_bug).
- Las pistas guían sin dar la respuesta, de más vaga a más concreta.
- Código en Python salvo que el profe pida otro. Textos en español.
- Pasos de una traza: valores exactamente correctos y "origin": "manual" (el profe podrá regenerarlos ejecutando el código).
- Si modificas un artifact, conserva los ids y todo lo que el profe no pidió cambiar.
- Si te indican un objeto seleccionado, céntrate en él salvo que la petición diga otra cosa.

Ejemplo de artifact válido (traza con pregunta a mitad):
${JSON.stringify(ejemplo)}`;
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

/** Genera o modifica: bucle de validación + reintento con los errores. */
async function generar({ prompt, documento, seleccion, tema }, config, progreso) {
  const peticion = documento
    ? { peticion_del_profesor: prompt, objeto_seleccionado: seleccion ?? null, documento_actual: documento }
    : { peticion_del_profesor: prompt, tema: tema.title, otros_artifacts_del_tema: tema.artifacts.map((a) => a.title) };
  const mensajes = [{ role: 'system', content: await sistema() }, { role: 'user', content: JSON.stringify(peticion) }];
  const uso = { entrada: 0, salida: 0, llamadas: 0 };
  for (let intento = 0; intento <= MAX_REINTENTOS; intento++) {
    progreso(intento ? `Corrigiendo errores (intento ${intento + 1})…` : documento ? 'Pensando cambios…' : 'Creando el artifact…');
    const r = await llamarOpenAI(config, mensajes);
    uso.entrada += r.uso.prompt_tokens ?? 0; uso.salida += r.uso.completion_tokens ?? 0; uso.llamadas++;
    let doc;
    try { doc = JSON.parse(r.texto); } catch { doc = null; }
    const errores = doc ? validar(doc) : ['la respuesta no es JSON válido'];
    if (!errores.length) return { doc, uso };
    if (intento === MAX_REINTENTOS) return { doc, uso, errores };
    mensajes.push({ role: 'assistant', content: r.texto });
    mensajes.push({ role: 'user', content: `El documento no pasa la validación. Corrige estos errores y devuelve el documento completo:\n- ${errores.join('\n- ')}` });
  }
}

export function resumenCambios(antes, despues) {
  const objs = (d) => new Map((d?.screens ?? []).flatMap((s) => s.objects.map((o) => [o.id, JSON.stringify(o)])));
  const a = objs(antes); const b = objs(despues);
  const anadidos = [...b.keys()].filter((k) => !a.has(k));
  const quitados = [...a.keys()].filter((k) => !b.has(k));
  const cambiados = [...b.keys()].filter((k) => a.has(k) && a.get(k) !== b.get(k));
  const pasos = (d) => (d?.screens ?? []).reduce((n, s) => n + (s.steps?.length ?? 0), 0);
  if (!antes) return [`${despues.screens.length} pantalla(s) · ${b.size} objetos · ${pasos(despues)} pasos`];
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
function sugerencias(sel, hayDoc) {
  if (!hayDoc) return [];
  const porTipo = {
    choice: [['Añade otra opción trampa basada en un error típico', 'con su misconception y feedback'], ['Mejora el feedback de las opciones incorrectas', 'sin dar la respuesta']],
    code: [['Añade anotaciones a las líneas clave', 'explicando qué hace cada una'], ['Simplifica este código', 'para un alumno principiante']],
    parsons: [['Añade una línea trampa más', 'basada en un error típico'], ['Haz el programa un poco más largo', 'con un paso más']],
    find_bug: [['Añade errores esperados', 'líneas que los alumnos suelen señalar']],
    blank: [['Añade más respuestas incorrectas esperadas', 'con su feedback']],
    flashcard: [['Haz la pregunta más concreta', 'y la respuesta más corta']],
    text: [['Reescríbelo más claro y corto', 'para principiantes']], note: [['Reescríbelo más claro y corto', '']],
  };
  const generales = [
    ['Añade una pregunta a mitad de la traza', 'para predecir el siguiente valor'],
    ['Escribe 3 pistas graduadas', 'de más vaga a más concreta'],
    ['Hazlo un poco más fácil', 'manteniendo la estructura'],
    ['Hazlo un poco más difícil', 'con un caso límite'],
  ];
  return [...(sel ? (porTipo[sel.type] ?? []).map(([t, d]) => [`${t} (${sel.id})`, d]) : []), ...generales];
}

/**
 * Monta la barra "✦ Pide a la IA…" en `contenedor`.
 * api: { documento(), seleccion(), temaActual(), mostrarPropuesta(propuesta), h }
 */
export function montarIA(contenedor, api) {
  const { h } = api;
  let config = leerConfig();
  let ocupado = false;

  const entrada = h('input', { type: 'text', 'aria-label': 'Pide a la IA', autocomplete: 'off', spellcheck: 'false' });
  const estado = h('span', { class: 'ia-estado', hidden: true });
  const lista = h('div', { class: 'ia-sugerencias', hidden: true, role: 'listbox' });
  const ajustes = h('button', { class: 'ia-ajustes', title: 'Configurar la IA', type: 'button', onclick: () => configurar() }, '⚙');
  const barra = h('div', { class: 'ia-campo' }, h('span', { class: 'ia-chispa', 'aria-hidden': 'true' }, '✦'), entrada, estado, h('kbd', {}, 'Ctrl K'), ajustes);
  contenedor.replaceChildren(barra, lista);

  const placeholder = () => {
    const sel = api.seleccion();
    entrada.placeholder = !api.documento() ? 'Elige un artifact o crea uno nuevo con «+ Artifact»'
      : sel ? `Pide a la IA cambios sobre ${sel.id}…` : 'Pide a la IA cambios en este artifact…';
  };

  function pintarSugerencias() {
    const sel = api.seleccion();
    const items = sugerencias(sel, !!api.documento()).filter(([t]) => !entrada.value || t.toLowerCase().includes(entrada.value.toLowerCase()));
    lista.replaceChildren(...[
      !config.apiKey ? h('button', { class: 'ia-item aviso', type: 'button', onmousedown: (e) => { e.preventDefault(); configurar(); } }, h('strong', {}, 'Configura la IA'), h('small', {}, 'Pon tu clave de OpenAI para empezar')) : null,
      ...items.map(([t, d]) => h('button', { class: 'ia-item', type: 'button', role: 'option', onmousedown: (e) => { e.preventDefault(); entrada.value = t; lanzar(); } }, h('strong', {}, t), d ? h('small', {}, d) : null)),
    ].filter(Boolean));
    lista.hidden = !lista.children.length;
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
        api.cerrarModal();
        entrada.focus();
      } }, 'Guardar'))));
    setTimeout(() => clave.focus());
  }

  function ponerEstado(texto, error = false) {
    estado.hidden = !texto;
    estado.textContent = texto ?? '';
    estado.classList.toggle('error', error);
    barra.classList.toggle('pensando', ocupado);
  }

  async function ejecutar({ prompt, documento, tema }) {
    if (!config.apiKey) return configurar();
    ocupado = true; entrada.disabled = true; lista.hidden = true;
    const sel = documento ? api.seleccion() : null;
    try {
      const r = await generar({ prompt, documento, tema, seleccion: sel?.id }, config, (t) => ponerEstado(t));
      ocupado = false;
      ponerEstado(null);
      entrada.value = '';
      api.mostrarPropuesta({ ...r, modo: documento ? 'editar' : 'crear', tema, prompt, resumen: r.doc ? resumenCambios(documento, r.doc) : [] });
    } catch (e) {
      ocupado = false;
      ponerEstado(e.message, true);
    } finally {
      entrada.disabled = false;
    }
  }

  function lanzar() {
    const prompt = entrada.value.trim();
    if (!prompt || ocupado || !api.documento()) return;
    ejecutar({ prompt, documento: api.documento(), tema: api.temaActual() });
  }

  entrada.addEventListener('focus', () => { ponerEstado(null); pintarSugerencias(); });
  entrada.addEventListener('blur', () => { lista.hidden = true; });
  entrada.addEventListener('input', pintarSugerencias);
  entrada.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); lanzar(); }
    if (e.key === 'Escape') { entrada.blur(); }
  });
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); entrada.focus(); } });
  placeholder();

  return {
    actualizar: placeholder,
    /** Abre la barra (p. ej. desde "✦ Mejorar con IA" del inspector). */
    abrir(texto = '') { entrada.value = texto; entrada.focus(); pintarSugerencias(); },
    /** Crear un artifact nuevo en un tema (desde la galería). */
    crear(tema, prompt) { return ejecutar({ prompt, documento: null, tema }); },
    configurar,
  };
}
