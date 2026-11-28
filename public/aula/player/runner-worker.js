// Ejecuta Python con Pyodide fuera del hilo principal (ARTIFACT_SPEC §12, módulo "runner").
// Con trazar=true registra, en cada línea ejecutada, el número de línea y el valor de las
// variables enlazadas (sys.settrace). Así los pasos de una traza salen de ejecutar el código
// de verdad, nunca de la IA.
/* global importScripts, loadPyodide */
importScripts('https://cdn.jsdelivr.net/pyodide/v0.26.2/full/pyodide.js');

const PYTHON = `
import sys, json, io, contextlib

def _valor(v):
    try:
        return json.loads(json.dumps(v))
    except Exception:
        return repr(v)

def _ejecutar(codigo, entradas_json, nombres_json, trazar, max_pasos):
    entradas = json.loads(entradas_json)
    nombres = json.loads(nombres_json)
    g = {'__name__': '__main__'}
    g.update(entradas)
    eventos = []
    salida = io.StringIO()

    def foto(frame):
        pila = []
        f = frame
        while f is not None and f.f_code.co_filename == '<alumno>':
            nombre = f.f_code.co_name
            pila.append({'function': '<módulo>' if nombre == '<module>' else nombre,
                         'variables': [{'name': k, 'value': _valor(v)} for k, v in f.f_locals.items()
                                       if not k.startswith('__') and not callable(v) and (nombre != '<module>' or k in nombres)]})
            f = f.f_back
        pila.reverse()
        visibles = {}
        f = frame
        while f is not None and f.f_code.co_filename == '<alumno>':
            for n in nombres:
                if n in f.f_locals and n not in visibles:
                    visibles[n] = _valor(f.f_locals[n])
            f = f.f_back
        return visibles, pila

    def traza(frame, evento, arg):
        if frame.f_code.co_filename != '<alumno>':
            return traza
        if evento == 'line':
            if len(eventos) >= max_pasos:
                raise RuntimeError('demasiados pasos (¿un bucle infinito?)')
            visibles, pila = foto(frame)
            eventos.append({'line': frame.f_lineno, 'vars': visibles, 'stack': pila, 'out': salida.getvalue()})
        return traza

    error = None
    try:
        with contextlib.redirect_stdout(salida):
            if trazar:
                sys.settrace(traza)
            exec(compile(codigo, '<alumno>', 'exec'), g)
    except Exception as e:
        error = type(e).__name__ + ': ' + str(e)
    finally:
        sys.settrace(None)
    final = {n: _valor(g[n]) for n in nombres if n in g}
    return json.dumps({'eventos': eventos, 'final': final, 'salida': salida.getvalue(), 'error': error})
`;

const listo = (async () => {
  const py = await loadPyodide();
  py.runPython(PYTHON);
  return py;
})();

onmessage = async (e) => {
  const { id, codigo, entradas, nombres, trazar } = e.data;
  try {
    const py = await listo;
    const f = py.globals.get('_ejecutar');
    const r = JSON.parse(f(codigo, JSON.stringify(entradas ?? {}), JSON.stringify(nombres ?? []), !!trazar, 400));
    f.destroy?.();
    postMessage({ id, ok: true, ...r });
  } catch (err) {
    postMessage({ id, ok: false, error: String(err?.message ?? err) });
  }
};
