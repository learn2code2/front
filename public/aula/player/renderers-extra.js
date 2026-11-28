// Renderers de la fase 2 ampliada: pila, tabla de traza, control, simulación y mazo de repaso.
// Se registran en el mismo registro que el resto (RENDERERS).
import { md, mdLinea } from '../schema/md.js';
import { h, RENDERERS } from './renderers.js';

const fmt = (v) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'string' ? `"${v}"` : JSON.stringify(v));
const LETRAS = 'ABCDEFGH';
const feedback = (f) => (f ? h('div', { class: `feedback ${f.tipo}` }, h('span', { class: 'ico' }, { ok: '🎉', mal: '🤔', pista: '💡', info: '⏳' }[f.tipo] ?? ''), h('span', {}, f.texto)) : null);

// ---------- pila de llamadas ----------
RENDERERS.stack = (o) => {
  const marcos = [...(o.frames ?? [])].reverse();
  return h('div', { class: 'o-stack' },
    h('span', { class: 'nombre-obj' }, 'Pila de llamadas'),
    h('div', { class: 'marcos' }, marcos.length ? marcos.map((f, i) => h('div', { class: `marco ${i === 0 ? 'cima' : ''}` },
      h('div', { class: 'marco-cab' }, h('span', {}, `${f.function}()`), i === 0 ? h('small', {}, 'ejecutándose') : null),
      (f.variables ?? []).length ? h('div', { class: 'marco-vars' }, f.variables.map((v) => h('div', {}, h('code', {}, v.name), h('span', {}, '='), h('b', {}, fmt(v.value)))))
        : h('div', { class: 'vacio' }, 'sin variables'))) : h('div', { class: 'vacio' }, 'vacía')));
};

// ---------- tabla de traza ----------
RENDERERS.trace_table = (o) => {
  const filas = o.rows ?? [];
  return h('div', { class: 'o-trace' },
    h('span', { class: 'nombre-obj' }, 'Tabla de traza'),
    h('table', {},
      h('thead', {}, h('tr', {}, (o.columns ?? []).map((c) => h('th', {}, c)))),
      h('tbody', {}, filas.length ? filas.map((f, i) => h('tr', { class: i === filas.length - 1 ? 'ultima' : '' }, (o.columns ?? []).map((_, j) => h('td', {}, fmt(f[j])))))
        : h('tr', {}, h('td', { colspan: (o.columns ?? []).length || 1, class: 'vacio' }, 'Se rellena al avanzar')))));
};

// ---------- control (explicaciones explorables) ----------
RENDERERS.control = (o, ctx) => {
  const objetivo = ctx.objetos().find((x) => x.id === o.target);
  const etiqueta = h('span', { class: 'ctl-etiqueta' }, o.label ?? 'Cambia el valor');
  if (o.variant === 'button') {
    return h('div', { class: 'o-control' }, h('button', { class: 'siempre', onclick: () => ctx.pulsar(o) }, o.label ?? '▶ Ejecutar'));
  }
  let temporizador;
  const enviar = (v, ya = false) => { clearTimeout(temporizador); temporizador = setTimeout(() => ctx.controlar(o, v), ya ? 0 : 350); };
  let entrada;
  if (o.variant === 'number_list') {
    const actual = (objetivo?.values ?? []).join(', ');
    entrada = h('input', { class: 'ctl-entrada mono', value: actual, 'aria-label': o.label ?? 'Valores',
      oninput: (e) => { const v = e.target.value.split(',').map((x) => x.trim()).filter(Boolean).map(Number); if (v.every((n) => !Number.isNaN(n))) enviar(v); },
      onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } });
  } else if (o.variant === 'slider') {
    const v = Number(objetivo?.value ?? o.min ?? 0);
    const lectura = h('b', { class: 'ctl-valor' }, v);
    entrada = h('span', { class: 'ctl-slider' },
      h('input', { type: 'range', min: o.min ?? 0, max: o.max ?? 10, value: v, 'aria-label': o.label ?? 'Valor',
        oninput: (e) => { lectura.textContent = e.target.value; enviar(Number(e.target.value)); } }), lectura);
  } else {
    entrada = h('input', { class: 'ctl-entrada', type: o.variant === 'number' ? 'number' : 'text', min: o.min, max: o.max, value: objetivo?.value ?? '',
      oninput: (e) => enviar(o.variant === 'number' ? Number(e.target.value) : e.target.value) });
  }
  return h('div', { class: 'o-control' }, h('span', { class: 'ctl-ico', 'aria-hidden': 'true' }, '🎛'), etiqueta, entrada,
    ctx.ejecutando() ? h('span', { class: 'ctl-estado' }, 'ejecutando…') : null);
};

// ---------- simulación: el alumno ejecuta el algoritmo a mano ----------
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const NOMBRE_ALG = { bubble_sort: 'la burbuja', selection_sort: 'la selección', insertion_sort: 'la inserción', expected_states: 'el algoritmo' };
export function estadosEsperados(verificador, inicial, estados = []) {
  const a = [...inicial];
  const out = [];
  const swap = (i, j) => { [a[i], a[j]] = [a[j], a[i]]; out.push([...a]); };
  if (verificador === 'bubble_sort') {
    for (let i = 0; i < a.length; i++) for (let j = 0; j < a.length - 1 - i; j++) if (a[j] > a[j + 1]) swap(j, j + 1);
  } else if (verificador === 'selection_sort') {
    for (let i = 0; i < a.length - 1; i++) { let m = i; for (let j = i + 1; j < a.length; j++) if (a[j] < a[m]) m = j; if (m !== i) swap(i, m); }
  } else if (verificador === 'insertion_sort') {
    for (let i = 1; i < a.length; i++) for (let j = i; j > 0 && a[j - 1] > a[j]; j--) swap(j - 1, j);
  } else {
    const lista = estados.map((x) => [...x]);
    return lista.length && JSON.stringify(lista[0]) === JSON.stringify(inicial) ? lista.slice(1) : lista;
  }
  return out;
}

RENDERERS.simulation = (o, ctx) => {
  const st = ctx.inter(o.id);
  const arr = ctx.objetos().find((x) => x.id === o.on);
  if (!arr) return h('div', { class: 'placeholder' }, 'La simulación necesita un array');
  if (!st.valores) { st.inicial = [...(arr.values ?? [])]; st.valores = [...st.inicial]; st.k = 0; st.esperados = estadosEsperados(o.verifier, st.valores, o.states); st.ultimo = []; }
  const total = st.esperados.length;
  const tocar = (i) => {
    if (st.resuelto || ctx.modo === 'editor') return;
    if (st.sel == null) { st.sel = i; st.feedback = null; return ctx.rerender(); }
    if (st.sel === i) { st.sel = null; return ctx.rerender(); }
    const [x, y] = [Math.min(st.sel, i), Math.max(st.sel, i)];
    st.sel = null;
    const candidato = [...st.valores];
    [candidato[x], candidato[y]] = [candidato[y], candidato[x]];
    if (JSON.stringify(candidato) === JSON.stringify(st.esperados[st.k])) {
      st.valores = candidato; st.k++; st.ultimo = [x, y]; st.feedback = null;
      ctx.aplicar([{ object: o.on, property: 'values', value: candidato }, { object: o.on, property: 'highlighted', value: [x, y] }]);
      if (st.k >= total) ctx.intento(o, { correct: true, answer: { swaps: st.k } });
      else ctx.rerender();
    } else {
      const lejos = y - x > 1 && o.verifier !== 'selection_sort';
      const k = (o.knownErrors ?? [])[0];
      ctx.intento(o, {
        correct: false, answer: { swap: [x, y], paso: st.k },
        misconception: lejos ? 'swaps-non-adjacent' : k?.misconception ?? 'wrong-algorithm-step',
        feedback: lejos ? `${mayus(NOMBRE_ALG[o.verifier])} solo intercambia vecinos.` : `Ese intercambio no es el que haría ${NOMBRE_ALG[o.verifier]} ahora. ¿Qué pareja compara a continuación?`,
      });
    }
  };
  return h('div', { class: `interactivo o-simulation ${st.resuelto ? 'resuelta' : ''}`, 'data-etiqueta': `Simula ${NOMBRE_ALG[o.verifier]}` },
    o.prompt ? h('div', { class: 'enunciado', 'data-editable': 'prompt', html: md(o.prompt) }) : null,
    h('div', { class: 'sim-celdas' }, st.valores.map((v, i) => h('button', {
      class: `sim-celda ${st.sel === i ? 'elegida' : ''} ${st.ultimo.includes(i) ? 'movida' : ''} ${st.resuelto ? 'ok' : ''}`,
      'aria-label': `Posición ${i}: ${v}`, onclick: () => tocar(i),
    }, h('span', { class: 'v' }, String(v)), h('span', { class: 'i' }, i)))),
    h('div', { class: 'sim-progreso' }, h('div', { class: 'progreso' }, h('div', { style: { width: `${total ? (st.k / total) * 100 : 100}%` } })),
      h('span', {}, `${st.k}/${total} intercambios`)),
    !st.resuelto ? h('div', { class: 'acciones' },
      h('span', { class: 'atajo' }, st.sel == null ? 'Elige la primera celda' : `Celda ${st.sel} elegida: elige con cuál intercambiarla`),
      st.k ? h('button', { class: 'sec mini siempre', onclick: () => {
        st.valores = [...st.inicial]; st.k = 0; st.ultimo = []; st.sel = null; st.feedback = null;
        ctx.aplicar([{ object: o.on, property: 'values', value: st.inicial }, { object: o.on, property: 'highlighted', value: [] }]);
      } }, '↺ Empezar de nuevo') : null) : null,
    feedback(st.feedback));
};

// ---------- mazo de repaso (estilo Vaia) ----------
function barajar(lista) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

RENDERERS.deck = (o, ctx) => {
  const st = ctx.inter(o.id);
  const cartas = o.cards ?? [];
  const porId = new Map(cartas.map((c) => [c.id, c]));
  if (ctx.modo === 'editor') {
    return h('div', { class: 'o-deck editor' }, h('div', { class: 'deck-cab' }, h('span', {}, `🗂 Mazo · ${cartas.length} tarjetas`)),
      h('div', { class: 'deck-lista' }, cartas.map((c, i) => h('div', { class: 'deck-mini' }, h('b', {}, i + 1), h('span', { html: mdLinea(c.front) }),
        h('small', {}, c.options?.length ? `${c.options.length} opciones` : 'girar y autoevaluar')))));
  }
  const empezar = (ids) => { st.cola = o.shuffle === false ? [...ids] : barajar(ids); st.fase = 'pregunta'; st.elegida = null; st.fin = false; };
  if (!st.cola) { st.dominadas = new Set(); st.falladas = new Map(); empezar(cartas.map((c) => c.id)); }
  const total = cartas.length;

  if (st.fin || !st.cola.length) {
    const dificiles = [...st.falladas.keys()].map((id) => porId.get(id)).filter(Boolean);
    const aLaPrimera = total - st.falladas.size;
    return h('div', { class: 'o-deck' }, h('div', { class: 'deck-fin' },
      h('div', { class: 'deck-fin-ico' }, aLaPrimera === total ? '🏆' : '💪'),
      h('h3', {}, aLaPrimera === total ? '¡Todas a la primera!' : '¡Mazo completado!'),
      h('p', {}, `${aLaPrimera} de ${total} a la primera`),
      dificiles.length ? h('div', { class: 'deck-dificiles' }, h('strong', {}, 'Te costaron:'), h('ul', {}, dificiles.map((c) => h('li', { html: mdLinea(c.front) })))) : null,
      h('div', { class: 'acciones', style: { justifyContent: 'center' } },
        dificiles.length ? h('button', { class: 'siempre', onclick: () => { empezar(dificiles.map((c) => c.id)); ctx.rerender(); } }, '↻ Repasar las difíciles') : null,
        h('button', { class: 'sec siempre', onclick: () => { st.dominadas = new Set(); st.falladas = new Map(); empezar(cartas.map((c) => c.id)); ctx.rerender(); } }, 'Empezar de cero'))));
  }

  const carta = porId.get(st.cola[0]);
  const siguiente = () => {
    const id = st.cola.shift();
    if (st.ultimoFallo && o.repeatFailed !== false) st.cola.push(id);
    st.fase = 'pregunta'; st.elegida = null; st.girada = false; st.ultimoFallo = false;
    if (!st.cola.length) {
      st.fin = true;
      if (!ctx.inter(o.id).resuelto) ctx.resolver(o.id);
    }
    ctx.rerender();
  };
  const fallar = () => { st.ultimoFallo = true; st.falladas.set(carta.id, (st.falladas.get(carta.id) ?? 0) + 1); };
  const acertar = () => { st.ultimoFallo = false; if (!st.falladas.has(carta.id)) st.dominadas.add(carta.id); };
  const elegir = (op) => {
    if (st.fase !== 'pregunta') return;
    st.elegida = op.id; st.fase = 'respondida';
    if (op.correct) { acertar(); ctx.premio(`${o.id}:${carta.id}`, st.falladas.has(carta.id) ? 'poco' : 'medio'); } else { fallar(); ctx.sonar('mal'); }
    ctx.emitir('attempt', { object: o.id, correct: !!op.correct, answer: { card: carta.id, option: op.id }, misconception: op.correct ? null : op.misconception ?? null });
    ctx.rerender();
  };
  const autoevaluar = (sabia) => {
    if (sabia) { acertar(); ctx.premio(`${o.id}:${carta.id}`, 'poco'); } else fallar();
    ctx.emitir('self_assessment', { object: o.id, card: carta.id, knewIt: sabia, concepts: carta.concept ? [carta.concept] : ctx.doc().concepts ?? [] });
    siguiente();
  };
  const hechas = st.dominadas.size + [...st.falladas.keys()].filter((id) => !st.cola.includes(id)).length;
  const conOpciones = carta.options?.length > 0;
  const correcta = carta.options?.find((x) => x.correct);
  const elegida = carta.options?.find((x) => x.id === st.elegida);

  return h('div', { class: 'o-deck' },
    h('div', { class: 'deck-cab' },
      h('span', {}, `Tarjeta ${Math.min(hechas + 1, total)} de ${total}`),
      h('div', { class: 'progreso' }, h('div', { style: { width: `${(hechas / total) * 100}%` } })),
      st.falladas.size ? h('span', { class: 'deck-repaso', title: 'Tarjetas que volverán al final' }, `↻ ${st.cola.filter((id) => st.falladas.has(id)).length}`) : null),
    h('div', { class: `carta-deck ${st.fase} ${st.girada ? 'girada' : ''}` },
      h('div', { class: 'deck-frente' },
        st.falladas.has(carta.id) ? h('span', { class: 'deck-otra-vez' }, 'Otra vez') : null,
        h('div', { class: 'deck-pregunta', html: md(carta.front) })),
      conOpciones ? h('div', { class: `opciones deck-opciones ${st.fase === 'respondida' ? 'respondida' : ''}` }, carta.options.map((op, i) => {
        const clase = st.fase !== 'respondida' ? '' : op.correct ? 'ok' : op.id === st.elegida ? 'fallada' : 'apagada';
        return h('button', { class: `opcion ${clase}`, disabled: st.fase === 'respondida', onclick: () => elegir(op) },
          h('span', { class: 'letra' }, LETRAS[i]), h('span', { html: mdLinea(op.text) }));
      })) : null,
      (st.fase === 'respondida' || st.girada) ? h('div', { class: `deck-respuesta ${conOpciones ? (elegida?.correct ? 'ok' : 'mal') : ''}` },
        conOpciones ? h('strong', {}, elegida?.correct ? '¡Correcto!' : `Era: ${correcta?.text ?? ''}`) : null,
        elegida && !elegida.correct && elegida.feedback ? h('div', { html: md(elegida.feedback) }) : null,
        carta.back ? h('div', { html: md(carta.back) }) : null) : null),
    h('div', { class: 'acciones deck-acciones' },
      conOpciones
        ? (st.fase === 'respondida' ? h('button', { class: 'siempre deck-siguiente', onclick: siguiente }, 'Siguiente →') : h('span', { class: 'atajo' }, h('kbd', {}, '1'), '–', h('kbd', {}, String(carta.options.length)), ' para responder'))
        : !st.girada
          ? h('button', { class: 'siempre girar', onclick: () => { st.girada = true; ctx.rerender(); } }, 'Mostrar respuesta')
          : [h('button', { class: 'sec siempre', onclick: () => autoevaluar(false) }, '😅 No la sabía'), h('button', { class: 'ok siempre', onclick: () => autoevaluar(true) }, '😎 La sabía')]));
};
