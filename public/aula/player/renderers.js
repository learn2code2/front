// Registro de renderers: uno por tipo de objeto (ARTIFACT_SPEC §12).
// render(objeto, ctx) → HTMLElement. Los interactivos informan con ctx.intento(...).
// Lo que el profe puede editar con doble clic en el lienzo lleva data-editable="propiedad".
import { md, mdLinea, esc } from '../schema/md.js';
import { CATALOGO } from '../schema/catalogo.js';

export function h(tag, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const x of hijos.flat(Infinity)) if (x != null && x !== false) el.append(x);
  return el;
}

// ---------- utilidades ----------
const valorTexto = (v) => (v === null || v === undefined ? h('span', { class: 'vacio' }, '?') : typeof v === 'string' ? `"${v}"` : JSON.stringify(v));
const ICONO = { ok: '🎉', mal: '🤔', pista: '💡' };
const feedback = (f) => (f ? h('div', { class: `feedback ${f.tipo}` }, h('span', { class: 'ico' }, ICONO[f.tipo] ?? ''), h('span', {}, f.texto)) : null);
const enunciado = (o) => (o.prompt ? h('div', { class: 'enunciado', 'data-editable': 'prompt', html: md(o.prompt) }) : null);
const LETRAS = 'ABCDEFGH';

// Resaltado de Python (suficiente para fragmentos de clase).
const PY = /(#.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|\b(\d+(?:\.\d+)?)\b|\b(def|return|if|elif|else|for|while|in|not|and|or|import|from|as|class|try|except|finally|with|lambda|pass|break|continue|True|False|None|is|global|yield|raise)\b|\b(print|range|len|sum|int|str|float|list|dict|set|input|min|max|abs|sorted|enumerate|zip|append)\b(?=\s*\()/g;
export function resaltar(texto) {
  let out = ''; let ult = 0;
  for (const m of texto.matchAll(PY)) {
    out += esc(texto.slice(ult, m.index));
    const clase = m[1] ? 't-com' : m[2] ? 't-str' : m[3] ? 't-num' : m[4] ? 't-kw' : 't-fn';
    out += `<span class="${clase}">${esc(m[0])}</span>`;
    ult = m.index + m[0].length;
  }
  return out + esc(texto.slice(ult));
}

function tarjetaReto(o, etiqueta, ctx, ...hijos) {
  const st = ctx.inter(o.id);
  return h('div', { class: `interactivo o-${o.type} ${st.resuelto ? 'resuelta' : ''}`, 'data-etiqueta': etiqueta }, ...hijos);
}

export const RENDERERS = {
  title: (o) => h('div', { class: 'o-title', 'data-editable': 'content' }, o.content),
  text: (o) => h('div', { class: 'o-text', 'data-editable': 'content', html: md(o.content) }),
  note: (o) => h('div', { class: `o-note v-${o.variant ?? 'info'}`, 'data-editable': 'content', html: md(o.content) }),

  variable: (o) => h('div', { class: 'o-variable' }, h('span', { class: 'nombre' }, o.name), h('span', { class: 'valor' }, valorTexto(o.value))),

  array(o) {
    const apuntadas = new Set((o.pointers ?? []).map((p) => p.index));
    const valores = o.values ?? [];
    return h('div', { class: 'o-array' },
      h('span', { class: 'nombre' }, o.name),
      h('div', { class: 'celdas' }, valores.map((v, i) => h('div', { class: `celda ${(o.highlighted ?? []).includes(i) ? 'resaltada' : ''} ${apuntadas.has(i) ? 'apuntada' : ''}` },
        h('span', { class: 'v' }, valorTexto(v)), h('span', { class: 'i' }, i)))),
      (o.pointers ?? []).length ? h('div', { class: 'punteros' }, valores.map((_, i) => h('span', {},
        (o.pointers ?? []).filter((p) => p.index === i).map((p) => h('b', {}, `▲ ${p.name}`))))) : null);
  },

  console: (o) => h('div', { class: 'o-console' }, h('div', { class: 'cab' }, 'Salida'), (o.lines ?? []).map((l) => h('div', {}, l))),

  // ---------- código (con huecos y find_bug dentro) ----------
  code(o, ctx) {
    const huecos = ctx.objetos().filter((x) => x.type === 'blank' && x.in === o.id);
    const bug = ctx.objetos().find((x) => x.type === 'find_bug' && x.in === o.id);
    const ib = bug ? ctx.inter(bug.id) : null;
    const anot = new Map((o.annotations ?? []).map((a) => [a.line, a.text]));
    const lineas = String(o.source ?? '').split('\n').map((texto, i) => {
      const n = i + 1;
      const src = h('span', { class: 'src' });
      for (const trozo of texto.split(/(\{\{\w+\}\})/)) {
        const m = trozo.match(/^\{\{(\w+)\}\}$/);
        if (!m) { src.append(h('span', { html: resaltar(trozo) })); continue; }
        const b = huecos.find((x) => x.id === m[1]);
        const ib2 = b ? ctx.inter(b.id) : {};
        src.append(h('input', {
          class: `hueco ${ib2.resuelto ? 'ok' : ib2.feedback?.tipo === 'mal' ? 'mal' : ''}`, value: ib2.valor ?? '', disabled: ib2.resuelto,
          'aria-label': `Hueco ${m[1]}`, size: Math.max(3, (ib2.valor ?? '').length + 1), placeholder: '?',
          oninput: (e) => { ib2.valor = e.target.value; e.target.size = Math.max(3, e.target.value.length + 1); },
          onkeydown: (e) => { if (e.key === 'Enter' && b) { e.preventDefault(); huecos.filter((x) => !ctx.inter(x.id).resuelto).forEach((x) => comprobarHueco(x, ctx)); } },
        }));
      }
      const clases = ['linea'];
      if (o.activeLine === n) clases.push('activa');
      if (bug && !ib.lineaOk && ctx.modo !== 'editor') clases.push('clicable');
      if (bug && ib.linea === n) clases.push(ib.lineaOk ? 'bug-ok' : 'elegida');
      return h('div', {
        class: clases.join(' '),
        onclick: bug && !ib.lineaOk ? () => { ib.linea = n; ib.feedback = null; ctx.rerender(); } : null,
      }, h('span', { class: 'num' }, n), src, anot.has(n) ? h('span', { class: 'anot' }, anot.get(n)) : null);
    });

    const extra = [];
    if (huecos.length) {
      const pendientes = huecos.filter((b) => !ctx.inter(b.id).resuelto);
      extra.push(h('div', { class: 'zona-interaccion' },
        huecos.map((b) => enunciado(b)),
        pendientes.length ? h('div', { class: 'acciones' },
          h('button', { onclick: () => pendientes.forEach((b) => comprobarHueco(b, ctx)) }, 'Comprobar'),
          h('span', { class: 'atajo' }, 'o pulsa ', h('kbd', {}, 'Enter'), ' en el hueco')) : null,
        huecos.map((b) => feedback(ctx.inter(b.id).feedback))));
    }
    if (bug) {
      const fixPendiente = ib.lineaOk && bug.fix && !ib.resuelto;
      extra.push(h('div', { class: 'zona-interaccion' },
        enunciado(bug),
        !ib.lineaOk ? h('div', { class: 'acciones' }, h('button', { disabled: !ib.linea, onclick: () => comprobarBug(bug, ctx) }, ib.linea ? `🐞 Es la línea ${ib.linea}` : 'Haz clic en una línea')) : null,
        fixPendiente ? h('div', { class: 'acciones' },
          h('span', { style: { fontWeight: 800 } }, '🔧 Ahora escribe la línea corregida:'),
          h('input', { class: 'hueco', style: { width: '100%', background: '#fff', color: '#1d2433' }, value: ib.fix ?? '', oninput: (e) => { ib.fix = e.target.value; },
            onkeydown: (e) => { if (e.key === 'Enter') comprobarFix(bug, ctx); } }),
          h('button', { onclick: () => comprobarFix(bug, ctx) }, 'Comprobar arreglo')) : null,
        feedback(ib.feedback)));
    }
    return h('div', { class: 'o-code' },
      h('div', { class: 'cab-codigo' }, h('i'), h('i'), h('i'), h('span', {}, ctx.doc().language ?? 'python')),
      h('div', { class: 'codigo', 'data-editable': 'source' }, lineas), extra);
  },

  // ---------- interactivos ----------
  choice(o, ctx) {
    const st = ctx.inter(o.id);
    st.sel ??= [];
    st.falladas ??= [];
    const marcar = (id) => {
      if (st.resuelto) return;
      st.sel = o.multiple ? (st.sel.includes(id) ? st.sel.filter((x) => x !== id) : [...st.sel, id]) : [id];
      st.feedback = null;
      ctx.rerender();
    };
    return tarjetaReto(o, o.multiple ? 'Pregunta · varias correctas' : 'Pregunta', ctx,
      enunciado(o),
      h('div', { class: 'opciones' }, (o.options ?? []).map((op, i) => {
        const clase = st.sel.includes(op.id) ? (st.resuelto ? 'ok' : 'marcada') : st.falladas.includes(op.id) ? 'fallada' : '';
        return h('label', { class: `opcion ${clase}`, 'data-opcion': op.id, onclick: (e) => { e.preventDefault(); marcar(op.id); } },
          h('input', { type: o.multiple ? 'checkbox' : 'radio', name: o.id, checked: st.sel.includes(op.id), disabled: st.resuelto }),
          h('span', { class: 'letra' }, LETRAS[i] ?? i + 1),
          h('span', { 'data-editable': `option:${op.id}`, html: mdLinea(op.text) }));
      })),
      st.resuelto ? null : h('div', { class: 'acciones' },
        h('button', { class: 'comprobar', disabled: !st.sel.length, onclick: () => comprobarChoice(o, ctx) }, 'Comprobar'),
        h('span', { class: 'atajo' }, h('kbd', {}, 'A'), '–', h('kbd', {}, LETRAS[(o.options ?? []).length - 1] ?? 'D'), ' para elegir · ', h('kbd', {}, 'Enter'), ' para comprobar')),
      feedback(st.feedback));
  },

  blank(o, ctx) { // hueco suelto (sin "in")
    if (o.in) return null;
    const st = ctx.inter(o.id);
    return tarjetaReto(o, 'Completa', ctx,
      enunciado(o),
      h('div', { class: 'acciones' },
        h('input', { class: `hueco ${st.resuelto ? 'ok' : ''}`, style: { width: '18ch', background: '#fff', color: '#1d2433' }, value: st.valor ?? '', disabled: st.resuelto,
          oninput: (e) => { st.valor = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') comprobarHueco(o, ctx); } }),
        st.resuelto ? null : h('button', { onclick: () => comprobarHueco(o, ctx) }, 'Comprobar')),
      feedback(st.feedback));
  },

  parsons(o, ctx) {
    const st = ctx.inter(o.id);
    if (!st.pool) {
      st.pool = barajar([...(o.lines ?? []), ...(o.distractors ?? [])].map((l) => l.id), o.id);
      st.prog = [];
    }
    const todas = [...(o.lines ?? []), ...(o.distractors ?? [])];
    const texto = (id) => todas.find((l) => l.id === id)?.text ?? id;
    const editor = ctx.modo === 'editor';
    const cambiar = (fn) => { if (st.resuelto) return; fn(); st.feedback = null; ctx.rerender(); };
    const sacar = (id) => { st.pool = st.pool.filter((x) => x !== id); st.prog = st.prog.filter((x) => x.id !== id); };
    const mini = (t, title, fn) => h('button', { class: 'mini', title, onclick: (e) => { e.stopPropagation(); cambiar(fn); } }, t);
    const arrastrable = (id) => (editor || st.resuelto ? {} : {
      draggable: 'true',
      ondragstart: (e) => { e.stopPropagation(); e.dataTransfer.setData('text/plain', `parsons:${id}`); requestAnimationFrame(() => e.target.classList.add('arrastrando')); },
      ondragend: (e) => e.target.classList.remove('arrastrando'),
    });

    // Soltar en el programa: la altura decide la posición y la distancia a la izquierda, la sangría.
    const guia = h('div', { class: 'guia' });
    const destino = (caja, e) => {
      const bloques = [...caja.querySelectorAll('.bloque:not(.arrastrando)')];
      const i = bloques.findIndex((b) => e.clientY < b.getBoundingClientRect().top + b.offsetHeight / 2);
      const indent = Math.max(0, Math.min(4, Math.round((e.clientX - caja.getBoundingClientRect().left - 40) / 30)));
      return { i: i < 0 ? bloques.length : i, antes: bloques[i] ?? null, indent };
    };
    const soltable = (caja, esPrograma) => (editor ? caja : Object.assign(caja, {
      ondragover: (e) => {
        if (!e.dataTransfer.types.includes('text/plain')) return;
        e.preventDefault(); caja.classList.add('sobre');
        if (esPrograma) { const d = destino(caja, e); guia.style.marginLeft = `${d.indent * 30}px`; caja.insertBefore(guia, d.antes); }
      },
      ondragleave: (e) => { if (!caja.contains(e.relatedTarget)) { caja.classList.remove('sobre'); guia.remove(); } },
      ondrop: (e) => {
        e.preventDefault(); caja.classList.remove('sobre'); guia.remove();
        const dato = e.dataTransfer.getData('text/plain');
        if (!dato.startsWith('parsons:')) return;
        const id = dato.slice(8);
        const d = esPrograma ? destino(caja, e) : null;
        cambiar(() => {
          // posición contando solo los bloques que se quedan
          const resto = st.prog.filter((x) => x.id !== id);
          const idxAntes = d?.antes ? resto.findIndex((x) => x.id === d.antes.dataset.id) : -1;
          sacar(id);
          if (esPrograma) st.prog.splice(idxAntes < 0 ? st.prog.length : idxAntes, 0, { id, indent: d.indent });
          else st.pool.push(id);
        });
      },
    }));

    const pool = soltable(h('div', { class: 'caja' }, st.pool.map((id) => h('div', {
      class: 'bloque', 'data-id': id, title: 'Arrástralo al programa (o haz clic)', ...arrastrable(id),
      onclick: () => cambiar(() => { sacar(id); st.prog.push({ id, indent: 0 }); }),
    }, h('span', { class: 't' }, texto(id))))), false);
    const prog = soltable(h('div', { class: 'caja programa' }, st.prog.map((l, i) => h('div', {
      class: 'bloque', 'data-id': l.id, style: { marginLeft: `${l.indent * 30}px` }, ...arrastrable(l.id),
    },
    h('span', { class: 't' }, texto(l.id)),
    mini('⇤', 'Menos sangría', () => { l.indent = Math.max(0, l.indent - 1); }),
    mini('⇥', 'Más sangría', () => { l.indent = Math.min(4, l.indent + 1); }),
    mini('✕', 'Devolver', () => { st.prog.splice(i, 1); st.pool.push(l.id); })))), true);

    return tarjetaReto(o, 'Ordena el código', ctx,
      enunciado(o),
      h('div', { class: 'parsons' },
        h('div', {}, h('h4', {}, `Bloques (${st.pool.length})`), pool),
        h('div', {}, h('h4', {}, 'Tu programa'), prog),
        editor ? null : h('div', { class: 'ayuda-p' }, 'Arrastra los bloques. Suéltalos más a la derecha para meterlos dentro (sangría). ¡Ojo, alguno sobra!')),
      st.resuelto ? null : h('div', { class: 'acciones' }, h('button', { disabled: !st.prog.length, onclick: () => comprobarParsons(o, ctx) }, 'Comprobar')),
      feedback(st.feedback));
  },

  flashcard(o, ctx) {
    const st = ctx.inter(o.id);
    if (ctx.modo === 'editor') {
      return h('div', { class: 'o-flashcard carta-plana' },
        h('div', { class: 'cara' }, h('span', { class: 'lado' }, 'Anverso'), h('div', { 'data-editable': 'front', html: md(o.front) })),
        h('div', { class: 'cara atras' }, h('span', { class: 'lado' }, 'Reverso'), h('div', { 'data-editable': 'back', html: md(o.back) })));
    }
    const girar = () => { if (st.girada) return; st.girada = true; if (!o.selfAssessment) ctx.resolver(o.id); ctx.rerender(); };
    return h('div', { class: 'o-flashcard' },
      h('div', { class: `carta ${st.girada ? 'girada' : ''}`, onclick: girar, title: 'Haz clic para girar' },
        h('div', { class: 'cara' }, h('span', { class: 'lado' }, 'Pregunta'), h('div', { html: md(o.front) })),
        h('div', { class: 'cara atras' }, h('span', { class: 'lado' }, 'Respuesta'), h('div', { html: md(o.back) }))),
      h('div', { class: 'carta-acciones' },
        !st.girada ? [h('button', { class: 'girar', onclick: girar }, 'Ver respuesta'), h('span', { class: 'atajo' }, h('kbd', {}, 'Espacio'))]
          : o.selfAssessment && st.sabia == null ? [
            h('button', { class: 'sec', onclick: () => autoevaluar(o, ctx, false) }, '😅 No lo sabía'),
            h('button', { class: 'ok', onclick: () => autoevaluar(o, ctx, true) }, '😎 ¡Lo sabía!')]
            : h('span', { style: { fontWeight: 800 } }, st.sabia == null ? '' : st.sabia ? '✓ ¡Bien!' : 'La repasarás pronto 💪')));
  },
};

// find_bug y blank con "in" se pintan dentro de su código.
RENDERERS.find_bug = () => null;

export function renderizar(o, ctx) {
  const r = RENDERERS[o.type];
  if (!r) return h('div', { class: 'placeholder' }, `🚧 «${CATALOGO[o.type]?.nombre ?? o.type}» aún no está disponible en el player`);
  return r(o, ctx);
}

// ---------- comprobación (checker) ----------

function comprobarChoice(o, ctx) {
  const st = ctx.inter(o.id);
  const correctas = o.options.filter((x) => x.correct).map((x) => x.id).sort();
  const sel = [...st.sel].sort();
  const ok = JSON.stringify(correctas) === JSON.stringify(sel);
  const mala = o.options.find((x) => sel.includes(x.id) && !x.correct);
  if (!ok) { st.falladas = [...new Set([...st.falladas, ...sel.filter((id) => !correctas.includes(id))])]; st.sel = []; }
  ctx.intento(o, { correct: ok, answer: o.multiple ? sel : sel[0], option: sel[0], misconception: ok ? null : mala?.misconception ?? null, feedback: ok ? null : mala?.feedback ?? (o.multiple && !mala ? 'Te falta alguna correcta.' : null) });
}

function comprobarHueco(o, ctx) {
  const v = (ctx.inter(o.id).valor ?? '').trim();
  if (!v) { ctx.inter(o.id).feedback = { tipo: 'pista', texto: 'Escribe algo en el hueco.' }; return ctx.rerender(); }
  const code = o.in ? ctx.objetos().find((x) => x.id === o.in) : null;
  if (o.check === 'run' && code?.tests?.length) return comprobarHuecoEjecutando(o, v, code, ctx);
  const ok = (o.accepted ?? []).some((a) => String(a).trim() === v);
  const k = (o.knownErrors ?? []).find((e) => String(e.answer).trim() === v);
  ctx.intento(o, { correct: ok, answer: v, misconception: ok ? null : k?.misconception ?? null, feedback: ok ? null : k?.feedback });
}

// check "run": vale cualquier respuesta con la que el programa pase todos los tests.
async function comprobarHuecoEjecutando(o, v, code, ctx) {
  const st = ctx.inter(o.id);
  if (st.comprobando) return;
  st.comprobando = true;
  st.feedback = { tipo: 'pista', texto: 'Ejecutando los tests…' };
  ctx.rerender();
  const huecos = ctx.objetos().filter((x) => x.type === 'blank' && x.in === code.id);
  const fuente = code.source.replace(/\{\{(\w+)\}\}/g, (_, id) => (id === o.id ? v : String(huecos.find((b) => b.id === id)?.accepted?.[0] ?? '')));
  let fallo = null;
  for (const t of code.tests) {
    const entradas = Object.fromEntries((t.inputs ?? []).map((x) => [x.name, x.value]));
    const r = await ctx.python(fuente, { entradas });
    const salida = (r.salida ?? '').trim();
    if (!r.ok || r.error || salida !== String(t.expected).trim()) { fallo = { t, salida, error: r.error ?? (r.ok ? null : r.error) }; break; }
  }
  st.comprobando = false;
  const k = (o.knownErrors ?? []).find((e) => String(e.answer).trim() === v);
  const datos = (t) => (t.inputs ?? []).map((x) => `${x.name} = ${JSON.stringify(x.value)}`).join(', ');
  ctx.intento(o, {
    correct: !fallo, answer: v, misconception: fallo ? k?.misconception ?? null : null,
    feedback: !fallo ? null : k?.feedback ?? (fallo.error ? `Al ejecutarlo da un error: ${fallo.error}` : `Con ${datos(fallo.t) || 'esos datos'} imprime «${fallo.salida || '(nada)'}» y debería imprimir «${fallo.t.expected}».`),
  });
}

function comprobarBug(o, ctx) {
  const st = ctx.inter(o.id);
  const ok = st.linea === o.bugLine;
  const k = (o.knownErrors ?? []).find((e) => e.line === st.linea);
  if (ok && o.fix) {
    st.lineaOk = true;
    st.feedback = { tipo: 'ok', texto: '¡Encontrado! Esa es la línea. ¿Cómo la arreglarías?' };
    ctx.emitir('attempt', { object: o.id, correct: true, answer: { line: st.linea }, misconception: null });
    ctx.premio(o.id, 'medio');
    return ctx.rerender();
  }
  if (ok) st.lineaOk = true;
  ctx.intento(o, { correct: ok, answer: { line: st.linea }, misconception: ok ? null : k?.misconception ?? null, feedback: ok ? null : k?.feedback });
}

function comprobarFix(o, ctx) {
  const v = (ctx.inter(o.id).fix ?? '').trim();
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  const ok = (o.fix.accepted ?? []).some((a) => norm(a) === norm(v));
  ctx.intento(o, { correct: ok, answer: { fix: v }, misconception: null, feedback: ok ? null : 'Esa línea todavía no lo arregla.' });
}

function comprobarParsons(o, ctx) {
  const st = ctx.inter(o.id);
  const ids = st.prog.map((l) => l.id);
  const indent = new Map((o.lines ?? []).map((l) => [l.id, l.indent ?? 0]));
  const orden = (o.solutions ?? []).some((s) => JSON.stringify(s) === JSON.stringify(ids));
  const sangria = !o.checkIndent || st.prog.every((l) => indent.get(l.id) === l.indent);
  const distractor = (o.distractors ?? []).find((d) => ids.includes(d.id));
  const faltan = (o.lines ?? []).length - ids.filter((id) => indent.has(id)).length;
  const ok = orden && sangria && !distractor;
  ctx.intento(o, {
    correct: ok, answer: st.prog,
    misconception: distractor?.misconception ?? null,
    feedback: ok ? null : distractor ? `La línea «${distractor.text}» no debería estar.` : faltan > 0 ? `Te faltan ${faltan} línea(s).` : orden ? 'El orden es correcto, pero revisa la sangría.' : 'Revisa el orden de las líneas.',
  });
}

function autoevaluar(o, ctx, sabia) {
  ctx.inter(o.id).sabia = sabia;
  ctx.emitir('self_assessment', { object: o.id, knewIt: sabia, concepts: ctx.doc().concepts ?? [] });
  ctx.resolver(o.id);
  if (sabia) ctx.premio(o.id, 'poco');
  ctx.rerender();
}

// Barajado estable por id (no cambia en cada repintado).
function barajar(lista, semilla) {
  let s = [...semilla].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const r = () => ((s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32);
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.length > 1 && a.every((x, i) => x === lista[i]) ? [...a.slice(1), a[0]] : a;
}

export { esc };
