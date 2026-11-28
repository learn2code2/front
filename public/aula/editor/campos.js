// Formularios del inspector para las propiedades que son listas, para que el profe
// no tenga que tocar JSON (ARTIFACT_SPEC §11: "the teacher never sees the JSON").
// campoEspecial devuelve: un elemento · null (usar el campo genérico) · false (no mostrar).
import { h } from './editor.js';

// Propiedades que solo se ven en "Avanzado" (JSON).
export const AVANZADAS = new Set(['tests', 'frames', 'rows', 'operations', 'states']);

// Lista de filas editables: [{ key, label, kind: text|number|check|select, options, ancho }]
function filas({ valor, columnas, nueva, alCambiar, textoAnadir = '+ Añadir', unicoCheck = null }) {
  let lista = structuredClone(valor ?? []);
  const cont = h('div', { class: 'filas' });
  const emitir = () => alCambiar(structuredClone(lista));
  const control = (col, fila) => {
    const poner = (v) => { if (v === '' || v == null) delete fila[col.key]; else fila[col.key] = v; emitir(); };
    if (col.kind === 'check') {
      return h('label', { class: 'check-fila', title: col.label }, h('input', { type: 'checkbox', checked: !!fila[col.key], onchange: (e) => {
        if (unicoCheck === col.key && e.target.checked) lista.forEach((x) => { delete x[col.key]; });
        if (e.target.checked) fila[col.key] = true; else delete fila[col.key];
        emitir(); pintar();
      } }), col.icono ?? '');
    }
    if (col.kind === 'select') {
      return h('select', { title: col.label, style: col.ancho ? `width:${col.ancho}` : null, onchange: (e) => poner(e.target.value || undefined) },
        h('option', { value: '' }, col.label), col.options.map((o) => h('option', { value: o, selected: o === fila[col.key] }, o)));
    }
    return h('input', {
      type: col.kind === 'number' ? 'number' : 'text', placeholder: col.label, value: fila[col.key] ?? '', title: col.label,
      style: col.ancho ? `width:${col.ancho};flex:none` : null, class: col.mono ? 'mono' : null,
      disabled: col.desactivar?.(fila) ?? false,
      oninput: (e) => poner(col.kind === 'number' ? (e.target.value === '' ? undefined : Number(e.target.value)) : e.target.value),
    });
  };
  function pintar() {
    cont.replaceChildren(
      ...lista.map((fila, i) => h('div', { class: `fila-ed ${fila.correct ? 'correcta' : ''}` },
        columnas.map((col) => control(col, fila)),
        h('button', { class: 'mini quitar', title: 'Quitar', onclick: (e) => { e.preventDefault(); lista.splice(i, 1); emitir(); pintar(); } }, '✕'))),
      h('button', { class: 'mini anadir-fila', onclick: (e) => { e.preventDefault(); lista.push(nueva(lista)); emitir(); pintar(); } }, textoAnadir));
  }
  pintar();
  return cont;
}

// Editor de las tarjetas de un mazo: pregunta, respuesta y (opcional) opciones.
function editorTarjetas(valor, alCambiar) {
  let cartas = structuredClone(valor ?? []);
  const cont = h('div', { class: 'tarjetas-ed' });
  const emitir = () => alCambiar(structuredClone(cartas));
  const area = (texto, ph, al) => { const t = h('textarea', { rows: 2, placeholder: ph, oninput: () => al(t.value) }); t.value = texto ?? ''; return t; };
  function pintar() {
    cont.replaceChildren(...cartas.map((c, i) => h('div', { class: 'tarjeta-ed' },
      h('div', { class: 'tarjeta-ed-cab' }, h('b', {}, `Tarjeta ${i + 1}`), h('span', { class: 'sep' }),
        h('button', { class: 'mini', title: 'Subir', disabled: i === 0, onclick: (e) => { e.preventDefault(); [cartas[i - 1], cartas[i]] = [cartas[i], cartas[i - 1]]; emitir(); pintar(); } }, '↑'),
        h('button', { class: 'mini quitar', title: 'Quitar tarjeta', onclick: (e) => { e.preventDefault(); cartas.splice(i, 1); emitir(); pintar(); } }, '✕')),
      area(c.front, 'Pregunta', (v) => { c.front = v; emitir(); }),
      area(c.back, c.options?.length ? 'Explicación (se ve al responder)' : 'Respuesta', (v) => { if (v) c.back = v; else delete c.back; emitir(); }),
      c.options?.length
        ? h('div', {}, filas({ valor: c.options, unicoCheck: 'correct', textoAnadir: '+ Opción',
          columnas: [{ key: 'correct', kind: 'check', label: 'Correcta', icono: '✓' }, { key: 'text', label: 'Opción' }, { ...MISC, ancho: '40%', desactivar: (f) => !!f.correct }],
          nueva: (l) => ({ id: letraLibre(l), text: '' }), alCambiar: (ops) => { c.options = ops; emitir(); } }),
        h('button', { class: 'mini enlace', onclick: (e) => { e.preventDefault(); delete c.options; emitir(); pintar(); } }, 'Quitar opciones (girar y autoevaluar)'))
        : h('div', { class: 'botones' },
          h('button', { class: 'mini', onclick: (e) => { e.preventDefault(); c.options = [{ id: 'a', text: '', correct: true }, { id: 'b', text: '' }, { id: 'c', text: '' }]; emitir(); pintar(); } }, '+ Con opciones'),
          h('button', { class: 'mini', onclick: (e) => { e.preventDefault(); c.options = [{ id: 'v', text: 'Verdadero', correct: true }, { id: 'f', text: 'Falso' }]; emitir(); pintar(); } }, '+ Verdadero / falso')))),
    h('button', { class: 'mini anadir-fila', onclick: (e) => { e.preventDefault(); cartas.push({ id: siguienteId(cartas, 'c'), front: '', back: '' }); emitir(); pintar(); } }, '+ Tarjeta'));
  }
  pintar();
  return cont;
}

const lineasTexto = (valor, alCambiar, { rows = 4, placeholder = '', mono = false } = {}) => {
  const ta = h('textarea', { rows, placeholder, class: mono ? 'mono' : null, oninput: () => alCambiar(ta.value.split('\n').filter((l) => l.trim() !== '')) });
  ta.value = (valor ?? []).join('\n');
  return ta;
};

const etiqueta = (texto, control, ayuda) => h('label', {}, texto, control, ayuda ? h('span', { class: 'ayuda' }, ayuda) : null);
const siguienteId = (lista, prefijo) => { let i = 1; while (lista.some((x) => x.id === `${prefijo}${i}`)) i++; return `${prefijo}${i}`; };
const letraLibre = (lista) => 'abcdefgh'.split('').find((l) => !lista.some((x) => x.id === l)) ?? siguienteId(lista, 'o');
const MISC = { key: 'misconception', label: 'misconception-id', mono: true, ancho: '34%' };

// Texto con valores separados por comas → lista (números si lo parecen).
const deComas = (t) => t.split(',').map((x) => x.trim()).filter((x) => x !== '').map((x) => (x !== '' && !Number.isNaN(Number(x)) ? Number(x) : x.replace(/^["']|["']$/g, '')));
const aComas = (l) => (l ?? []).map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(', ');
// Un valor escrito a mano: 5 → número, [1,2] → lista, hola → texto.
const valorLibre = (t) => { if (t.trim() === '') return null; try { return JSON.parse(t); } catch { return t; } };
const mostrarLibre = (v) => (v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v));

export function campoEspecial(o, p, valor, alCambiar, { objetos, cambiarVarias }) {
  const clave = `${o.type}.${p.name}`;
  switch (clave) {
    case 'choice.options':
      return etiqueta('Opciones (marca la correcta)', filas({
        valor, alCambiar, textoAnadir: '+ Opción', unicoCheck: o.multiple ? null : 'correct',
        columnas: [
          { key: 'correct', kind: 'check', label: 'Correcta', icono: '✓' },
          { key: 'text', label: 'Texto de la opción' },
          { ...MISC, desactivar: (f) => !!f.correct },
          { key: 'feedback', label: 'Por qué está mal', desactivar: (f) => !!f.correct },
        ],
        nueva: (l) => ({ id: letraLibre(l), text: '' }),
      }), 'En las incorrectas, la misconception y el feedback que verá el alumno.');
    case 'parsons.lines': {
      const ta = h('textarea', { rows: Math.max(4, (valor ?? []).length + 1), class: 'mono', spellcheck: 'false' });
      ta.value = (valor ?? []).map((l) => '    '.repeat(l.indent ?? 0) + l.text).join('\n');
      ta.onkeydown = (e) => { if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); } };
      ta.oninput = () => {
        const lineas = ta.value.split('\n').filter((l) => l.trim()).map((l, i) => {
          const espacios = l.replace(/\t/g, '    ').match(/^ */)[0].length;
          return { id: `l${i + 1}`, text: l.trim(), indent: Math.floor(espacios / 4) };
        });
        cambiarVarias({ lines: lineas, solutions: [lineas.map((l) => l.id)] });
      };
      return etiqueta('Programa correcto (una línea por fila)', ta, 'Escríbelo en orden y con su sangría (Tab = 4 espacios). Al alumno le saldrá desordenado.');
    }
    case 'parsons.solutions': return false; // se calcula solo a partir de las líneas
    case 'parsons.distractors':
      return etiqueta('Líneas trampa (distractores)', filas({
        valor, alCambiar, textoAnadir: '+ Línea trampa',
        columnas: [{ key: 'text', label: 'Línea que sobra', mono: true }, MISC],
        nueva: (l) => ({ id: siguienteId(l, 'd'), text: '', misconception: '' }),
      }));
    case 'blank.accepted':
      return etiqueta('Respuestas correctas (una por línea)', lineasTexto(valor, alCambiar, { rows: 2, mono: true }));
    case 'blank.knownErrors':
      return etiqueta('Errores esperados', filas({
        valor, alCambiar, textoAnadir: '+ Error esperado',
        columnas: [{ key: 'answer', label: 'Respuesta', mono: true, ancho: '22%' }, MISC, { key: 'feedback', label: 'Qué se le dice' }],
        nueva: () => ({ answer: '', misconception: '', feedback: '' }),
      }));
    case 'find_bug.knownErrors':
      return etiqueta('Líneas que suelen señalar por error', filas({
        valor, alCambiar, textoAnadir: '+ Error esperado',
        columnas: [{ key: 'line', label: 'Línea', kind: 'number', ancho: '64px' }, MISC, { key: 'feedback', label: 'Qué se le dice' }],
        nueva: () => ({ line: 1, misconception: '', feedback: '' }),
      }));
    case 'find_bug.fix': {
      const inp = h('input', { class: 'mono', placeholder: '(opcional) cómo queda la línea arreglada', value: valor?.accepted?.[0] ?? '',
        oninput: (e) => alCambiar(e.target.value.trim() ? { accepted: [e.target.value], check: 'text' } : null) });
      return etiqueta('Línea corregida', inp, 'Si la pones, tras encontrar el bug el alumno tendrá que arreglarlo.');
    }
    case 'array.values': {
      const inp = h('input', { class: 'mono', value: aComas(valor), oninput: (e) => alCambiar(deComas(e.target.value)) });
      return etiqueta('Valores (separados por comas)', inp);
    }
    case 'array.highlighted': {
      const inp = h('input', { class: 'mono', value: aComas(valor), placeholder: 'p. ej. 0, 2', oninput: (e) => alCambiar(deComas(e.target.value).filter(Number.isInteger)) });
      return etiqueta('Celdas resaltadas (índices)', inp);
    }
    case 'array.pointers':
      return etiqueta('Punteros', filas({
        valor, alCambiar, textoAnadir: '+ Puntero',
        columnas: [{ key: 'name', label: 'Nombre', mono: true }, { key: 'index', label: 'Índice', kind: 'number', ancho: '80px' }],
        nueva: () => ({ name: 'i', index: 0 }),
      }));
    case 'console.lines':
      return etiqueta('Líneas de salida', lineasTexto(valor, alCambiar, { rows: 3, mono: true }));
    case 'code.annotations':
      return etiqueta('Anotaciones', filas({
        valor, alCambiar, textoAnadir: '+ Anotación',
        columnas: [{ key: 'line', label: 'Línea', kind: 'number', ancho: '64px' }, { key: 'text', label: 'Texto' }],
        nueva: () => ({ line: 1, text: '' }),
      }));
    case 'code.bindings':
      return etiqueta('Enlaces con el estado', filas({
        valor, alCambiar, textoAnadir: '+ Enlace',
        columnas: [{ key: 'name', label: 'Variable en el código', mono: true }, { key: 'object', label: 'Objeto', kind: 'select', options: objetos.filter((x) => ['variable', 'array', 'stack'].includes(x.type)).map((x) => x.id) }],
        nueva: () => ({ name: '', object: '' }),
      }), 'Al ejecutar o generar pasos, estos objetos se actualizan solos.');
    case 'trace_table.columns': {
      const inp = h('input', { class: 'mono', value: (valor ?? []).join(', '), oninput: (e) => alCambiar(e.target.value.split(',').map((x) => x.trim()).filter(Boolean)) });
      return etiqueta('Columnas (variables, separadas por comas)', inp, 'Al «Generar pasos desde el código» la tabla se rellena sola.');
    }
    case 'deck.cards':
      return etiqueta('Tarjetas', editorTarjetas(valor, alCambiar), 'Con opciones, el alumno elige; sin opciones, gira la tarjeta y se autoevalúa.');
    case 'variable.value': {
      const inp = h('input', { class: 'mono', value: mostrarLibre(valor), placeholder: 'vacío', oninput: (e) => alCambiar(valorLibre(e.target.value)) });
      return etiqueta('Valor', inp, 'Números y listas tal cual (5, [1, 2]); cualquier otra cosa se guarda como texto.');
    }
    default: break;
  }
  if (p.name === 'hints') {
    return etiqueta('Pistas de este reto (una por línea, de vaga a concreta)', (() => {
      const ta = h('textarea', { rows: 3, oninput: () => alCambiar(ta.value.split('\n').filter((l) => l.trim()).map((text, i) => ({ level: i + 1, text }))) });
      ta.value = (valor ?? []).map((x) => x.text).join('\n');
      return ta;
    })());
  }
  if (p.name === 'knownErrors' && ['choice', 'parsons', 'flashcard'].includes(o.type)) return false; // ya van en opciones/distractores
  return null;
}
