// Interfaz del runner de Python (Pyodide en un Web Worker, cargado solo si hace falta).
// La usan el player (acción "run", huecos con check "run") y el editor ("Generar pasos").

let worker = null;
let contador = 0;
const pendientes = new Map();

function trabajador() {
  if (!worker) {
    worker = new Worker(new URL('./runner-worker.js', import.meta.url));
    worker.onmessage = (e) => { pendientes.get(e.data.id)?.(e.data); pendientes.delete(e.data.id); };
    worker.onerror = (e) => { for (const [, ok] of pendientes) ok({ ok: false, error: e.message || 'no se pudo cargar Python' }); pendientes.clear(); worker = null; };
  }
  return worker;
}

/** Empieza a descargar Pyodide antes de necesitarlo. */
export const precargar = () => { trabajador(); };

/**
 * Ejecuta código Python.
 * entradas: { nombre: valor } · nombres: variables a observar · trazar: registrar cada línea.
 * → { ok, salida, error, final: { nombre: valor }, eventos: [{ line, vars, stack, out }] }
 */
export function ejecutarPython(codigo, { entradas = {}, nombres = [], trazar = false } = {}) {
  return new Promise((ok) => {
    const id = ++contador;
    pendientes.set(id, ok);
    trabajador().postMessage({ id, codigo, entradas, nombres, trazar });
  });
}

/** Valores de entrada de un objeto code: lo que tienen ahora sus variables y arrays enlazados. */
export function entradasDe(code, objetos) {
  const entradas = {};
  for (const b of code.bindings ?? []) {
    const o = objetos.get?.(b.object) ?? objetos.find?.((x) => x.id === b.object);
    if (o?.type === 'array') entradas[b.name] = o.values ?? [];
    else if (o?.type === 'variable' && o.value != null) entradas[b.name] = o.value;
  }
  return entradas;
}

/** Quita de la entrada las variables que el propio código asigna antes de usarlas (p. ej. total = 0). */
export function soloEntradas(code, entradas) {
  const asignadas = new Set([...String(code.source).matchAll(/^\s*(\w+)\s*=[^=]/gm)].map((m) => m[1]));
  return Object.fromEntries(Object.entries(entradas).filter(([k]) => !asignadas.has(k)));
}

const lineas = (texto) => String(texto ?? '').replace(/\n$/, '').split('\n').filter((l, i, a) => l !== '' || i < a.length - 1);

/**
 * Convierte una ejecución trazada en pasos del formato (origin: "trace").
 * Cada evento "line" indica la línea que se va a ejecutar; el estado tras ejecutarla
 * es el del evento siguiente (o el final). Solo se escriben los cambios.
 */
export function pasosDesdeTraza(code, objetos, r, prefijo = 't') {
  const enlaces = (code.bindings ?? []).map((b) => ({ ...b, obj: objetos.find((x) => x.id === b.object) })).filter((b) => b.obj);
  const consola = code.output ? objetos.find((x) => x.id === code.output) : null;
  const tabla = objetos.find((x) => x.type === 'trace_table' && (x.columns ?? []).some((c) => enlaces.some((b) => b.name === c)));
  const pila = objetos.find((x) => x.type === 'stack');
  const estado = new Map(objetos.map((o) => [o.id, structuredClone(o)]));
  const filas = [];
  const pasos = [];
  r.eventos.forEach((ev, i) => {
    const despues = r.eventos[i + 1] ?? { vars: r.final, out: r.salida, stack: [] };
    const cambios = [];
    const poner = (object, property, value) => {
      if (JSON.stringify(estado.get(object)?.[property]) === JSON.stringify(value)) return;
      estado.get(object)[property] = structuredClone(value);
      cambios.push({ object, property, value });
    };
    poner(code.id, 'activeLine', ev.line);
    let cambio = false;
    for (const b of enlaces) {
      if (!(b.name in despues.vars)) continue;
      const v = despues.vars[b.name];
      if (b.obj.type === 'variable') { const antes = estado.get(b.obj.id).value; poner(b.obj.id, 'value', v); cambio ||= JSON.stringify(antes) !== JSON.stringify(v); }
      if (b.obj.type === 'array' && Array.isArray(v)) poner(b.obj.id, 'values', v);
    }
    if (consola) poner(consola.id, 'lines', lineas(despues.out));
    if (pila && despues.stack?.length) poner(pila.id, 'frames', despues.stack);
    if (tabla && cambio) {
      filas.push(tabla.columns.map((c) => (c in despues.vars ? despues.vars[c] : '')));
      poner(tabla.id, 'rows', filas.map((f) => [...f]));
    }
    pasos.push({ id: `${prefijo}${i + 1}`, origin: 'trace', changes: cambios });
  });
  return pasos;
}
