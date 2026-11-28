// Validador del formato (ARTIFACT_SPEC.md §8). Devuelve una lista de errores
// legibles (vacía = válido). Lo usan el editor, el player y el bucle de la IA.
import { FORMATO, LAYOUTS, CATALOGO, EMPHASIS, propsDe, esInteractivo, EVENTOS_REGLA, ACCIONES_REGLA } from './catalogo.js';

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const tipoDe = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);

function comprobarValor(p, v, ruta, err) {
  if (v === null || v === undefined) {
    if (v === null && !p.nullable && !['json'].includes(p.kind)) err.push(`${ruta}: no puede ser null`);
    return;
  }
  const t = tipoDe(v);
  const esperado = {
    texto: 'string', markdown: 'string', codigo: 'string', ref: 'string',
    numero: 'number', entero: 'number', bool: 'boolean', lista: 'array', enum: null, json: null,
  }[p.kind];
  if (esperado && t !== esperado) err.push(`${ruta}: debería ser ${esperado} y es ${t}`);
  else if (p.kind === 'entero' && !Number.isInteger(v)) err.push(`${ruta}: debería ser un entero`);
  else if (p.kind === 'enum' && !p.options.includes(v)) err.push(`${ruta}: debe ser uno de ${p.options.join(', ')}`);
}

export function validar(doc) {
  const err = [];
  if (tipoDe(doc) !== 'object') return ['el documento no es un objeto JSON'];
  if (doc.format !== FORMATO) err.push(`format: debe ser "${FORMATO}"`);
  if (typeof doc.title !== 'string' || !doc.title.trim()) err.push('title: falta');
  if (!['theory', 'practice'].includes(doc.kind)) err.push('kind: debe ser theory o practice');
  if (doc.completion != null && !['all_screens', 'all_interactives_solved', 'last_screen'].includes(doc.completion)) err.push('completion: valor no válido');
  if (doc.concepts != null && !(Array.isArray(doc.concepts) && doc.concepts.every((c) => typeof c === 'string'))) err.push('concepts: debe ser una lista de textos');
  if (doc.hints != null && !Array.isArray(doc.hints)) err.push('hints: debe ser una lista');
  if (!Array.isArray(doc.screens) || !doc.screens.length) return [...err, 'screens: necesita al menos una pantalla'];

  const idsPantalla = new Set();
  const idsObjeto = new Set();
  doc.screens.forEach((s, si) => {
    const rs = `screens[${si}]${s?.id ? ` (${s.id})` : ''}`;
    if (!s?.id) err.push(`${rs}: falta id`);
    else if (idsPantalla.has(s.id)) err.push(`${rs}: id de pantalla repetido`);
    idsPantalla.add(s?.id);
    const layout = LAYOUTS[s?.layout];
    if (!layout) err.push(`${rs}.layout: debe ser uno de ${Object.keys(LAYOUTS).join(', ')}`);
    const objetos = Array.isArray(s?.objects) ? s.objects : (err.push(`${rs}.objects: debe ser una lista`), []);
    const porId = new Map();

    objetos.forEach((o, oi) => {
      const ro = `${rs}.objects[${oi}]${o?.id ? ` (${o.id})` : ''}`;
      if (!o?.id) return err.push(`${ro}: falta id`);
      if (idsObjeto.has(o.id)) err.push(`${ro}: id repetido en el artifact`);
      idsObjeto.add(o.id);
      porId.set(o.id, o);
      const def = CATALOGO[o.type];
      if (!def) return err.push(`${ro}: tipo "${o.type}" no está en el catálogo`);
      if (o.in == null && !(layout?.zonas.includes(o.zone))) err.push(`${ro}.zone: "${o.zone}" no es una zona de "${s.layout}" (${layout?.zonas.join(', ')})`);
      const validas = new Map(propsDe(o.type).map((p) => [p.name, p]));
      for (const [k, v] of Object.entries(o)) {
        if (['id', 'type', 'zone'].includes(k)) continue;
        const p = validas.get(k);
        if (!p) err.push(`${ro}: propiedad desconocida "${k}" para ${o.type}`);
        else comprobarValor(p, v, `${ro}.${k}`, err);
      }
    });

    // referencias y soluciones
    const ref = (id, tipo) => porId.get(id) && (!tipo || porId.get(id).type === tipo);
    const misc = (m, r) => { if (m != null && !KEBAB.test(m)) err.push(`${r}: misconception "${m}" debe ser kebab-case`); };
    for (const o of objetos) {
      if (!o?.id || !CATALOGO[o.type]) continue;
      const ro = `${rs} objeto ${o.id}`;
      (o.knownErrors ?? []).forEach((k, i) => misc(k?.misconception, `${ro}.knownErrors[${i}]`));
      if (o.type === 'code') {
        (o.bindings ?? []).forEach((b, i) => { if (!ref(b?.object)) err.push(`${ro}.bindings[${i}]: el objeto "${b?.object}" no existe en la pantalla`); });
        if (o.output != null && !ref(o.output, 'console')) err.push(`${ro}.output: "${o.output}" no es una consola de la pantalla`);
        for (const [, id] of String(o.source).matchAll(/\{\{(\w+)\}\}/g)) if (!ref(id, 'blank')) err.push(`${ro}.source: el hueco {{${id}}} no tiene objeto blank`);
      }
      if (o.type === 'choice') {
        const ops = o.options ?? [];
        const correctas = ops.filter((x) => x?.correct).length;
        if (ops.length < 2) err.push(`${ro}: necesita al menos 2 opciones`);
        if (!correctas) err.push(`${ro}: ninguna opción es correcta`);
        if (!o.multiple && correctas > 1) err.push(`${ro}: tiene ${correctas} correctas pero multiple es false`);
        const ids = ops.map((x) => x?.id);
        if (ids.some((x) => !x) || new Set(ids).size !== ids.length) err.push(`${ro}: cada opción necesita un id único`);
        ops.forEach((x, i) => misc(x?.misconception, `${ro}.options[${i}]`));
      }
      if (o.type === 'blank') {
        if (!o.accepted?.length) err.push(`${ro}: sin respuestas aceptadas`);
        if (o.in != null) {
          if (!ref(o.in, 'code')) err.push(`${ro}.in: "${o.in}" no es un objeto code`);
          else if (!porId.get(o.in).source.includes(`{{${o.id}}}`)) err.push(`${ro}: el código ${o.in} no contiene {{${o.id}}}`);
        }
      }
      if (o.type === 'parsons') {
        const lineas = new Set((o.lines ?? []).map((l) => l?.id));
        const todas = new Set([...lineas, ...(o.distractors ?? []).map((d) => d?.id)]);
        if (!o.solutions?.length) err.push(`${ro}: sin soluciones`);
        (o.solutions ?? []).forEach((sol, i) => {
          if (!Array.isArray(sol)) return err.push(`${ro}.solutions[${i}]: debe ser una lista de ids`);
          sol.forEach((id) => { if (!todas.has(id)) err.push(`${ro}.solutions[${i}]: la línea "${id}" no existe`); });
        });
        (o.distractors ?? []).forEach((d, i) => misc(d?.misconception, `${ro}.distractors[${i}]`));
      }
      if (o.type === 'find_bug') {
        if (!ref(o.in, 'code')) err.push(`${ro}.in: "${o.in}" no es un objeto code`);
        else if (o.bugLine < 1 || o.bugLine > porId.get(o.in).source.split('\n').length) err.push(`${ro}.bugLine: ${o.bugLine} está fuera del código`);
      }
      if (o.type === 'flashcard' && (!o.front || !o.back)) err.push(`${ro}: necesita anverso y reverso`);
      if (o.type === 'deck') {
        const cartas = o.cards ?? [];
        if (!cartas.length) err.push(`${ro}: el mazo no tiene tarjetas`);
        const ids = cartas.map((c) => c?.id);
        if (ids.some((x) => !x) || new Set(ids).size !== ids.length) err.push(`${ro}: cada tarjeta necesita un id único`);
        cartas.forEach((c, i) => {
          if (!c?.front) err.push(`${ro}.cards[${i}]: falta la pregunta (front)`);
          if (c?.options?.length) {
            if (c.options.length < 2) err.push(`${ro}.cards[${i}]: con opciones, al menos 2`);
            if (!c.options.some((x) => x?.correct)) err.push(`${ro}.cards[${i}]: ninguna opción es correcta`);
            c.options.forEach((x, j) => misc(x?.misconception, `${ro}.cards[${i}].options[${j}]`));
          } else if (!c?.back) err.push(`${ro}.cards[${i}]: sin opciones necesita respuesta (back)`);
        });
      }
      if (o.type === 'control' && o.target != null) {
        const t = porId.get(o.target);
        if (!t) err.push(`${ro}.target: "${o.target}" no existe`);
        else if (o.variant === 'number_list' && t.type !== 'array') err.push(`${ro}: number_list necesita un array como objetivo`);
        else if (['slider', 'number', 'text'].includes(o.variant) && t.type !== 'variable') err.push(`${ro}: ${o.variant} necesita una variable como objetivo`);
      }
      if (o.type === 'simulation') {
        if (!ref(o.on, 'array')) err.push(`${ro}.on: "${o.on}" no es un array de la pantalla`);
        if (o.verifier === 'expected_states' && !(o.states ?? []).length) err.push(`${ro}: expected_states necesita la lista de estados`);
      }
      if (o.type === 'trace_table' && (o.rows ?? []).some((f) => !Array.isArray(f))) err.push(`${ro}.rows: cada fila es una lista`);
    }

    // pasos
    const idsPaso = new Set();
    (s?.steps ?? []).forEach((p, pi) => {
      const rp = `${rs}.steps[${pi}]${p?.id ? ` (${p.id})` : ''}`;
      if (!p?.id) err.push(`${rp}: falta id`);
      else if (idsPaso.has(p.id)) err.push(`${rp}: id de paso repetido`);
      idsPaso.add(p?.id);
      if (!Array.isArray(p?.changes)) return err.push(`${rp}.changes: debe ser una lista`);
      p.changes.forEach((c, ci) => {
        const o = porId.get(c?.object);
        if (!o) return err.push(`${rp}.changes[${ci}]: el objeto "${c?.object}" no existe`);
        const prop = propsDe(o.type).find((x) => x.name === c.property);
        if (!prop) err.push(`${rp}.changes[${ci}]: "${c.property}" no es una propiedad de ${o.type}`);
        else comprobarValor(prop, c.value, `${rp}.changes[${ci}].value`, err);
      });
      if (p.waitFor != null && !(porId.get(p.waitFor) && esInteractivo(porId.get(p.waitFor).type))) err.push(`${rp}.waitFor: "${p.waitFor}" no es un objeto interactivo de la pantalla`);
      if (p.origin != null && !['manual', 'trace'].includes(p.origin)) err.push(`${rp}.origin: debe ser manual o trace`);
    });

    // reglas
    (s?.rules ?? []).forEach((r, ri) => {
      const rr = `${rs}.rules[${ri}]`;
      if (!EVENTOS_REGLA.includes(r?.when?.event)) err.push(`${rr}.when.event: debe ser uno de ${EVENTOS_REGLA.join(', ')}`);
      if (r?.when?.object != null && !porId.has(r.when.object)) err.push(`${rr}.when.object: "${r.when.object}" no existe`);
      (r?.do ?? []).forEach((a, ai) => {
        if (!ACCIONES_REGLA.includes(a?.action)) err.push(`${rr}.do[${ai}]: acción "${a?.action}" desconocida`);
        if (a?.object != null && !porId.has(String(a.object).split('#')[0])) err.push(`${rr}.do[${ai}].object: "${a.object}" no existe`);
        if (a?.step != null && !idsPaso.has(a.step)) err.push(`${rr}.do[${ai}].step: "${a.step}" no existe`);
        if (a?.action === 'highlight' && a.emphasis != null && !EMPHASIS.includes(a.emphasis)) err.push(`${rr}.do[${ai}].emphasis: no válido`);
      });
    });
  });
  // go_to_screen apunta a pantallas que existan
  doc.screens.forEach((s) => (s?.rules ?? []).forEach((r) => (r?.do ?? []).forEach((a) => {
    if (a?.screen != null && !idsPantalla.has(a.screen)) err.push(`${s.id}: regla con go_to_screen a "${a.screen}", que no existe`);
  })));
  return err;
}
