// Chat del profe con cada alumno de la asignatura (pestaña «Mi clase» del editor), en el back:
// GET/POST /subjects/:s/students/:alumno/messages, …/read y GET /subjects/:s/conversations.
// Consulta cada 5 s la bandeja (no leídos) y el hilo abierto; avisa a quien escuche si algo cambia.

const CADA_MS = 5000;
const oyentes = new Set();
let asignatura = null;
let bandeja = new Map(); // alumnoId → { unread_by_teacher, last_message_at, student_name }
const hilos = new Map(); // alumnoId → { messages, unread_by_student }
let abierto = null;
let huella = '';
let temporizador = null;

async function api(ruta, metodo = 'GET', cuerpo) {
  let r;
  try {
    r = await fetch(`/api${ruta}`, {
      method: metodo, credentials: 'same-origin',
      headers: cuerpo === undefined ? undefined : { 'content-type': 'application/json' },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch { throw new Error('No hay conexión con el servidor.'); }
  if (!r.ok) {
    const d = await r.json().then((x) => x.detail, () => null);
    throw new Error(typeof d === 'string' ? d : `El servidor respondió ${r.status}.`);
  }
  return r.status === 204 ? null : r.json();
}
const ruta = (alumnoId, que = 'messages') => `/subjects/${encodeURIComponent(asignatura)}/students/${encodeURIComponent(alumnoId)}/${que}`;

function avisar() {
  const nueva = JSON.stringify([...bandeja.entries(), ...hilos.entries()]);
  if (nueva === huella) return;
  huella = nueva;
  oyentes.forEach((fn) => fn());
}

async function cargarHilo(alumnoId) {
  const h = await api(ruta(alumnoId));
  hilos.set(alumnoId, { messages: h.messages, unread_by_student: h.unread_by_student });
  if (h.unread_by_teacher && alumnoId === abierto) {
    await api(ruta(alumnoId, 'read'), 'POST');
    const b = bandeja.get(alumnoId);
    if (b) b.unread_by_teacher = 0;
  }
}

async function refrescar() {
  if (!asignatura) return;
  try {
    const lista = await api(`/subjects/${encodeURIComponent(asignatura)}/conversations`);
    bandeja = new Map(lista.map((c) => [c.student_id, c]));
    if (abierto) await cargarHilo(abierto);
    avisar();
  } catch { /* se reintenta en la siguiente vuelta */ }
}

/** Empieza a consultar el chat de la asignatura (una vez por página). */
export function iniciar(subjectId) {
  if (asignatura === subjectId) return;
  asignatura = subjectId;
  clearInterval(temporizador);
  temporizador = setInterval(refrescar, CADA_MS);
  void refrescar();
}

/** Avisa cuando llega o se envía algún mensaje. */
export function alCambiar(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

export const noLeidos = (alumnoId) => bandeja.get(alumnoId)?.unread_by_teacher ?? 0;
export const totalNoLeidos = () => [...bandeja.values()].reduce((n, c) => n + c.unread_by_teacher, 0);
/** Mensajes ya cargados del alumno: { id, author: 'teacher'|'student', origin, body, context, created_at }. */
export const mensajes = (alumnoId) => hilos.get(alumnoId)?.messages ?? [];
/** ¿El alumno ya ha leído este mensaje del profe? (los últimos unread_by_student están sin leer) */
export function leidoPorAlumno(alumnoId, mensaje) {
  const h = hilos.get(alumnoId);
  if (!h) return false;
  const delProfe = h.messages.filter((m) => m.author === 'teacher');
  return delProfe.indexOf(mensaje) < delProfe.length - h.unread_by_student;
}

/** Abre el hilo del alumno: lo carga y lo marca como leído. */
export async function abrir(alumnoId) {
  abierto = alumnoId;
  await cargarHilo(alumnoId);
  avisar();
}

/** origen: 'teacher' o 'ai_draft' (lo redactó la IA y el profe lo revisó). */
export async function enviar(alumnoId, { texto, origen = 'teacher', contexto = null }) {
  await api(ruta(alumnoId), 'POST', { body: texto, origin: origen, context: contexto });
  await cargarHilo(alumnoId);
  avisar();
}
