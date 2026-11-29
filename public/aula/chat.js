// Chat entre el profe y cada alumno. Lo comparten el editor (pestaña «Mi clase») y el juego (📬).
//
// Mientras no existan las tablas `conversations` y `messages` (back/docs/ACTIVITY_AND_CHAT.md),
// se guarda en el localStorage de este navegador: sirve para la demo en un mismo ordenador.
// Las funciones tienen la forma de las rutas del contrato, así que el día de mañana solo cambia
// lo de dentro (GET/POST /conversations…), no quien las usa.

const CLAVE = 'aula:v1:chat';
const CLAVE_ALUMNO_DEMO = 'aula:v1:alumno-demo';
const canal = 'BroadcastChannel' in globalThis ? new BroadcastChannel('aula-chat') : null;
const oyentes = new Set();

function leer() {
  try { return JSON.parse(localStorage.getItem(CLAVE)) ?? {}; } catch { return {}; }
}
function guardar(datos) {
  try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch { /* sin almacenamiento */ }
  avisar();
}
function avisar() {
  canal?.postMessage('cambio');
  oyentes.forEach((fn) => fn());
}
canal?.addEventListener('message', () => oyentes.forEach((fn) => fn()));
addEventListener('storage', (e) => { if (e.key === CLAVE) oyentes.forEach((fn) => fn()); });

/** Avisa cuando cambia cualquier conversación (en esta pestaña, en otra o en otro iframe). */
export function alCambiar(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

const uid = () => `msg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Todas las conversaciones: [{ alumnoId, nombre, mensajes, ultimo }] (las más recientes primero). */
export function conversaciones() {
  return Object.entries(leer())
    .map(([alumnoId, c]) => ({ alumnoId, nombre: c.nombre, mensajes: c.mensajes ?? [], ultimo: c.mensajes?.at(-1)?.fecha ?? null }))
    .sort((a, b) => String(b.ultimo).localeCompare(String(a.ultimo)));
}

export function mensajes(alumnoId) {
  return leer()[alumnoId]?.mensajes ?? [];
}

/**
 * Envía un mensaje. autor: 'profe' | 'alumno'.
 * origen: 'teacher' · 'student' · 'ai_draft' (escrito por la IA, revisado y enviado por el profe).
 * contexto (opcional): { room_id, artifact_id, titulo } → «Sobre la sala 1-2».
 */
export function enviar(alumnoId, { autor, texto, nombre, origen, contexto = null }) {
  texto = String(texto ?? '').trim();
  if (!texto) return null;
  const datos = leer();
  const c = (datos[alumnoId] ??= { nombre: nombre ?? alumnoId, mensajes: [] });
  if (nombre) c.nombre = nombre;
  const m = {
    id: uid(), autor, origen: origen ?? (autor === 'profe' ? 'teacher' : 'student'), texto, contexto,
    fecha: new Date().toISOString(), leidoPorProfe: autor === 'profe', leidoPorAlumno: autor === 'alumno',
  };
  c.mensajes.push(m);
  guardar(datos);
  return m;
}

/** quien: 'profe' | 'alumno'. Marca como leídos los mensajes del otro. */
export function marcarLeidos(alumnoId, quien) {
  const datos = leer();
  const campo = quien === 'profe' ? 'leidoPorProfe' : 'leidoPorAlumno';
  const pendientes = (datos[alumnoId]?.mensajes ?? []).filter((m) => !m[campo]);
  if (!pendientes.length) return;
  pendientes.forEach((m) => { m[campo] = true; });
  guardar(datos);
}

export function noLeidos(alumnoId, quien) {
  const campo = quien === 'profe' ? 'leidoPorProfe' : 'leidoPorAlumno';
  return mensajes(alumnoId).filter((m) => !m[campo]).length;
}

// ---------- quién es el alumno (solo para la demo, hasta que haya login) ----------
export function alumnoDemo() {
  try { return JSON.parse(localStorage.getItem(CLAVE_ALUMNO_DEMO)); } catch { return null; }
}
export function elegirAlumnoDemo(alumno) {
  try { localStorage.setItem(CLAVE_ALUMNO_DEMO, JSON.stringify(alumno)); } catch { /* */ }
  avisar();
}
