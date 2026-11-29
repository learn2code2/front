// Narración de la teoría. Lo comparten el player (el alumno escucha) y el editor (el profe genera).
//
// - Qué se lee: la "narration" de cada paso (ARTIFACT_SPEC §4) y, en el estado inicial de una
//   pantalla, sus títulos, textos y notas visibles. El formato no cambia.
// - El audio de calidad lo genera el PROFE con ElevenLabs desde el editor, una vez. Se guarda en
//   IndexedDB indexado por un hash del texto: si el texto cambia, se regenera; si no, se reutiliza.
//   La llamada a ElevenLabs la hace el back (POST /ai/speech): la clave solo vive en su .env.
//   El back guarda cada clip y el alumno lo pide con GET /ai/speech/{hash del texto}.
// - Si un texto no tiene audio generado, se lee con la voz del navegador (Web Speech).

const DB = 'aula-audio';
const ALMACEN = 'clips';

// ---------- qué se lee ----------
/** Markdown limitado → texto para leer en voz alta. */
export function textoNarrable(texto) {
  return String(texto ?? '').replace(/`([^`]+)`/g, '$1').replace(/\*\*?([^*]+)\*\*?/g, '$1').replace(/^\s*-\s+/gm, '').replace(/\s+/g, ' ').trim();
}

/** Lo que se lee al entrar en una pantalla (estado inicial): títulos, textos y notas visibles. */
export function lecturaDePantalla(objetos) {
  return [...objetos].filter((o) => o.visible !== false && ['title', 'text', 'note'].includes(o.type))
    .map((o) => textoNarrable(o.content)).filter(Boolean).join('. ').replace(/\.\./g, '.');
}

/** Todos los fragmentos narrables de un artifact (para generar el audio en el editor). */
export function fragmentosDe(doc) {
  const out = [];
  doc.screens.forEach((s, i) => {
    const inicial = lecturaDePantalla(s.objects);
    if (inicial) out.push({ donde: `Pantalla ${i + 1}`, texto: inicial });
    (s.steps ?? []).forEach((p, k) => { const t = textoNarrable(p.narration); if (t) out.push({ donde: `Pantalla ${i + 1} · paso ${k + 1}`, texto: t }); });
  });
  return out;
}

// ---------- caché de audio (IndexedDB) ----------
async function hash(texto) {
  const datos = new TextEncoder().encode(texto);
  const h = await crypto.subtle.digest('SHA-256', datos);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

let db = null;
function abrir() {
  db ??= new Promise((ok, mal) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ALMACEN);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
  return db;
}
async function operar(modo, fn) {
  const base = await abrir();
  return new Promise((ok, mal) => {
    const t = base.transaction(ALMACEN, modo);
    const r = fn(t.objectStore(ALMACEN));
    t.oncomplete = () => ok(r?.result);
    t.onerror = () => mal(t.error);
  });
}

// (dentro de una transacción de IndexedDB no se puede esperar: la clave se calcula antes)
const claveDe = async (texto) => `v1:${await hash(textoNarrable(texto))}`;

// Cada audio se guarda con la "firma" de la voz que lo generó (voz|modelo). El alumno siempre oye
// la última versión de un texto; el editor regenera los que se hicieron con otra voz.
async function registro(texto) {
  try {
    const k = await claveDe(texto);
    const r = (await operar('readonly', (s) => s.get(k))) ?? null;
    return r instanceof Blob ? { blob: r, firma: '' } : r; // los guardados antes no tenían firma
  } catch { return null; }
}
export async function leerAudio(texto) { return (await registro(texto))?.blob ?? null; }

/** El audio que el profe generó para este texto, guardado en el back (lo usa el alumno). */
async function audioDelBack(texto) {
  try {
    const r = await fetch(`/api/ai/speech/${await hash(texto)}`, { credentials: 'same-origin' });
    return r.ok ? await r.blob() : null;
  } catch { return null; }
}
// Qué textos tiene ya el back (solo el profe puede preguntarlo). Las consultas de un mismo
// momento se juntan en una sola petición: los paneles preguntan por decenas de textos a la vez.
let lote = null;
function enElBack(clave) {
  if (!lote) {
    const este = { claves: new Set() };
    este.promesa = new Promise((ok) => setTimeout(async () => {
      if (lote === este) lote = null;
      try {
        const r = await fetch('/api/ai/speech/status', {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: [...este.claves] }),
        });
        ok(r.ok ? await r.json() : null);
      } catch { ok(null); }
    }, 0));
    lote = este;
  }
  lote.claves.add(clave);
  return lote.promesa.then((estado) => (estado ? estado[clave] ?? false : null));
}

/**
 * ¿Lo oirán los alumnos? Solo si el audio está en el back (con firma, con esa misma voz).
 * Si no se puede preguntar al back, se mira el navegador.
 */
export async function tieneAudio(texto, firma = null) {
  const enBack = await enElBack(await hash(textoNarrable(texto)));
  if (enBack === null) {
    const r = await registro(texto);
    return !!r && (firma == null || r.firma === firma);
  }
  return !!enBack && (firma == null || `${enBack.voice_id}|${enBack.model_id}` === firma);
}

/** Sube al back un audio que este navegador ya tenía (generado antes), sin volver a pagarlo. */
async function subirDelNavegador(texto, firma) {
  const r = await registro(texto);
  const [voz, modelo] = (r?.firma ?? '').split('|');
  if (!r?.blob || r.firma !== firma || !voz || !modelo) return false;
  const q = new URLSearchParams({ voice_id: voz, model_id: modelo });
  try {
    const subida = await fetch(`/api/ai/speech/${await hash(textoNarrable(texto))}?${q}`, {
      method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'audio/mpeg' }, body: r.blob,
    });
    return subida.ok;
  } catch { return false; }
}
export async function guardarAudio(texto, blob, firma = '') {
  const k = await claveDe(texto);
  await operar('readwrite', (s) => s.put({ blob, firma }, k));
}

// ---------- ElevenLabs, a través del back (solo el editor) ----------
// Preferencias opcionales (voz y modelo; vacío = lo que diga el back). Nunca claves.
export const CLAVE_VOZ = 'aula-editor.voz';
export function leerConfigVoz() {
  let c = {};
  try { c = JSON.parse(localStorage.getItem(CLAVE_VOZ)) ?? {}; } catch { /* sin almacenamiento */ }
  if ('apiKey' in c) { delete c.apiKey; guardarConfigVoz(c); }
  return { voiceId: '', modelo: '', ...c };
}
export function guardarConfigVoz(c) { try { localStorage.setItem(CLAVE_VOZ, JSON.stringify(c)); } catch { /* sin almacenamiento */ } }

/** Voz y modelo con los que se generará el audio (lo elegido en el editor o lo que diga el back). */
export function firmaVoz(config, estado) {
  return `${config.voiceId || estado?.voice_id || ''}|${config.modelo || estado?.speech_model || ''}`;
}

/** Genera el audio de un texto con ElevenLabs (a través del back) y lo guarda en la caché. */
export async function generarConElevenLabs(texto, config = leerConfigVoz(), firma = '') {
  let r;
  try {
    r = await fetch('/api/ai/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: textoNarrable(texto), ...(config.voiceId ? { voice_id: config.voiceId } : {}), ...(config.modelo ? { model_id: config.modelo } : {}) }),
    });
  } catch {
    throw new Error('No hay conexión con el back. Arranca el back: cd back && uv run python -m uvicorn app.main:app --reload');
  }
  if (!r.ok) {
    const det = await r.json().then((d) => (typeof d.detail === 'string' ? d.detail : JSON.stringify(d.detail)), () => null);
    throw new Error(det ?? `El back respondió ${r.status}`);
  }
  const blob = await r.blob();
  await guardarAudio(texto, blob, firma);
  return blob;
}

/**
 * Genera lo que falte de una lista de fragmentos, varios a la vez.
 * fragmentos: [{ texto, ... }] · alAvanzar({ hechos, total, nuevos, fragmento, error })
 * → { nuevos, yaEstaban, errores: [{ fragmento, error }] }
 */
export async function generarVarios(fragmentos, { config = leerConfigVoz(), firma = '', paralelo = 3, alAvanzar } = {}) {
  // Un mismo texto puede repetirse (p. ej. en dos artifacts): se genera una vez.
  const unicos = [...new Map(fragmentos.map((f) => [textoNarrable(f.texto), f])).values()];
  const pendientes = [];
  const listos = await Promise.all(unicos.map((f) => tieneAudio(f.texto, firma)));
  unicos.forEach((f, i) => { if (!listos[i]) pendientes.push(f); });
  const res = { nuevos: 0, subidos: 0, yaEstaban: unicos.length - pendientes.length, errores: [] };
  let hechos = res.yaEstaban;
  let siguiente = 0;
  let parar = false;
  alAvanzar?.({ hechos, total: unicos.length, nuevos: 0 });
  const trabajador = async () => {
    while (!parar && siguiente < pendientes.length) {
      const f = pendientes[siguiente++];
      try {
        if (await subirDelNavegador(f.texto, firma)) res.subidos++;
        else { await generarConElevenLabs(f.texto, config, firma); res.nuevos++; }
      } catch (error) {
        res.errores.push({ fragmento: f, error: error.message });
        // Sin conexión o sin clave no tiene sentido seguir intentándolo.
        if (/conexión|Falta ELEVEN_LABS_KEY|401|invalid_api_key|quota/i.test(error.message)) parar = true;
      }
      hechos++;
      alAvanzar?.({ hechos, total: unicos.length, nuevos: res.nuevos, fragmento: f });
    }
  };
  await Promise.all(Array.from({ length: Math.min(paralelo, pendientes.length) }, trabajador));
  return res;
}

// ---------- reproducir ----------
let actual = null; // { parar }

// Chrome en Linux suele no tener voces: entonces speechSynthesis «habla» sin que suene nada.
// Las voces se cargan solas al rato, así que se espera un momento a que lleguen.
async function vocesDelNavegador() {
  if (!('speechSynthesis' in window)) return false;
  if (speechSynthesis.getVoices().length) return true;
  await new Promise((ok) => { speechSynthesis.addEventListener('voiceschanged', ok, { once: true }); setTimeout(ok, 800); });
  return speechSynthesis.getVoices().length > 0;
}

export function parar() { actual?.parar(); actual = null; }

/**
 * Lee un texto: con el audio generado si existe; si no, con la voz del navegador.
 * Devuelve una promesa que se resuelve al terminar (o al pararse).
 */
export async function reproducir(texto, { alEmpezar } = {}) {
  parar();
  texto = textoNarrable(texto);
  if (!texto) return;
  const yo = {};
  actual = yo;
  const blob = (await leerAudio(texto).catch(() => null)) ?? await audioDelBack(texto);
  const hayVoces = !blob && await vocesDelNavegador();
  if (actual !== yo) return; // otro reproducir() mientras buscábamos
  return new Promise((ok) => {
    if (blob) {
      const url = URL.createObjectURL(blob);
      const a = new Audio(url);
      const fin = () => { URL.revokeObjectURL(url); ok('fin'); };
      yo.parar = () => { a.pause(); fin(); };
      a.onended = fin; a.onerror = fin;
      a.play().then(() => alEmpezar?.('elevenlabs'), fin);
    } else if ('speechSynthesis' in window && hayVoces) {
      const u = new SpeechSynthesisUtterance(texto);
      u.lang = 'es-ES';
      const voz = speechSynthesis.getVoices().find((v) => v.lang?.startsWith('es'));
      if (voz) u.voice = voz;
      u.onend = () => ok('fin'); u.onerror = () => ok('fin');
      yo.parar = () => { speechSynthesis.cancel(); ok('parado'); };
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
      alEmpezar?.('navegador');
    } else {
      ok('sin-voz');
    }
  });
}

