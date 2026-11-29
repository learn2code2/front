// Datos del editor en el back (feat/world-api): asignatura → temas (islas) → artifacts (puestos).
// El navegador solo habla con el origen del front: Vite manda /api/* al back con la cookie de sesión.
// El juego (src/services/worldApi.ts) lee lo mismo: cada tema que se crea aquí es una isla del mapa.
export const cargarPlantilla = async (archivo) => (await fetch(new URL(`examples/${archivo}`, new URL('./', import.meta.url)))).json();

/** Error del back: status HTTP y el código de FastAPI (detail), p. ej. 422 "prerequisite_cycle". */
export class ErrorApi extends Error {
  constructor(status, codigo) { super(mensajeError(status, codigo)); this.status = status; this.codigo = codigo; }
}

// Los 422 de validación de FastAPI traen una lista; los del back, un texto.
const detalle = (cuerpo) => typeof cuerpo?.detail === 'string' ? cuerpo.detail
  : Array.isArray(cuerpo?.detail) ? cuerpo.detail.map((e) => `${(e.loc ?? []).slice(1).join('.')}: ${e.msg}`).join('; ') : '';

async function api(ruta, { metodo = 'GET', cuerpo } = {}) {
  let r;
  try {
    r = await fetch(`/api${ruta}`, {
      method: metodo, credentials: 'same-origin',
      headers: cuerpo === undefined ? undefined : { 'content-type': 'application/json' },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch { throw new ErrorApi(0, 'sin_conexion'); }
  if (!r.ok) throw new ErrorApi(r.status, detalle(await r.json().catch(() => null)));
  return r.status === 204 ? null : r.json();
}

const MENSAJES = {
  sin_conexion: 'No hay conexión con el servidor.',
  not_authenticated: 'La sesión ha caducado: vuelve a entrar.',
  teacher_only: 'Solo un profe puede hacer esto.',
  not_subject_teacher: 'Esta asignatura es de otro profe.',
  subject_not_found: 'La asignatura ya no existe.',
  topic_not_found: 'El tema ya no existe.',
  artifact_not_found: 'El artifact ya no existe.',
  prerequisite_not_found: 'Uno de los prerrequisitos ya no existe.',
  prerequisite_other_subject: 'Los prerrequisitos tienen que ser de la misma asignatura.',
  prerequisite_cycle: 'Esos prerrequisitos harían un círculo: un artifact acabaría exigiéndose a sí mismo.',
  topic_other_subject: 'Solo se puede mover a un tema de la misma asignatura.',
  ids_mismatch: 'El orden ha cambiado en otra pestaña: recarga el editor.',
  demo_login_disabled: 'El login demo está desactivado en este servidor.',
  role_already_set: 'Esta cuenta ya tiene un rol.',
};
// Lo que comprueba el back de un documento (app/world.py, document_fields).
const DOCUMENTO = [
  [/^format/, 'el formato tiene que ser «classroom-artifact/1»'],
  [/^title/, 'el título no puede estar vacío'],
  [/^kind/, 'el tipo tiene que ser teoría o práctica'],
  [/^screens/, 'faltan las pantallas'],
];

/** Error del back en castellano (los 422 de documento dicen qué falla). */
export function mensajeError(status, codigo = '') {
  if (MENSAJES[codigo]) return MENSAJES[codigo];
  if (codigo.startsWith('invalid_document:')) {
    const motivo = codigo.slice('invalid_document:'.length).trim();
    return `El documento no es válido: ${DOCUMENTO.find(([re]) => re.test(motivo))?.[1] ?? motivo}.`;
  }
  if (status === 422) return `Datos no válidos: ${codigo || 'revisa los campos'}.`;
  return `El servidor respondió ${status}${codigo ? ` (${codigo})` : ''}.`;
}

// ---------- sesión ----------
export const DEMO_PROFE = 'usr_demoteacher';
/** El usuario de la sesión, o null si no hay. */
export async function sesion() {
  try { return await api('/auth/me'); } catch (e) { if (e.status === 401) return null; throw e; }
}
export const loginDemo = (id) => api('/auth/demo', { metodo: 'POST', cuerpo: { user_id: id } });
export const elegirRol = (rol) => api('/auth/role', { metodo: 'POST', cuerpo: { role: rol } });
// Sin seguir la redirección del back (a Auth0 o a la portada): solo borra la cookie.
export const salir = () => fetch('/api/auth/logout', { credentials: 'same-origin', redirect: 'manual' });
/** Va al login de Auth0 si el back lo tiene configurado; si no, devuelve el motivo. */
export async function loginAuth0() {
  const r = await fetch('/api/auth/login', { credentials: 'same-origin', redirect: 'manual' }).catch(() => null);
  if (!r) return MENSAJES.sin_conexion;
  if (r.type !== 'opaqueredirect') return r.status === 503 ? 'El servidor todavía no tiene Auth0 configurado. Usa el login demo.' : `Auth0 no responde (${r.status}).`;
  try { sessionStorage.setItem('code2escape:v1:after-login', '/editor'); } catch { /* al volver se va a /join */ }
  top.location.assign('/api/auth/login');
  return null;
}

// ---------- asignaturas, temas y artifacts ----------
const id = encodeURIComponent;
export const asignaturas = () => api('/subjects');
export const arbol = (s) => api(`/subjects/${id(s)}/tree`);
export const crearAsignatura = (title) => api('/subjects', { metodo: 'POST', cuerpo: { title } });
export const editarAsignatura = (s, cambios) => api(`/subjects/${id(s)}`, { metodo: 'PATCH', cuerpo: cambios });
export const borrarAsignatura = (s) => api(`/subjects/${id(s)}`, { metodo: 'DELETE' });

export const crearTema = (s, title) => api(`/subjects/${id(s)}/topics`, { metodo: 'POST', cuerpo: { title } });
export const editarTema = (t, cambios) => api(`/topics/${id(t)}`, { metodo: 'PATCH', cuerpo: cambios });
export const borrarTema = (t) => api(`/topics/${id(t)}`, { metodo: 'DELETE' });
export const ordenarTemas = (s, ids) => api(`/subjects/${id(s)}/topics/order`, { metodo: 'PUT', cuerpo: { ids } });

export const crearArtifact = (t, document, prerequisite_ids = []) => api(`/topics/${id(t)}/artifacts`, { metodo: 'POST', cuerpo: { document, prerequisite_ids } });
/** Sin prerequisite_ids se mantienen los que tenga; con [] se borran. */
export const guardarArtifact = (a, document, prerequisite_ids) => api(`/artifacts/${id(a)}`, { metodo: 'PUT', cuerpo: { document, prerequisite_ids } });
export const moverArtifact = (a, topic_id, position) => api(`/artifacts/${id(a)}`, { metodo: 'PATCH', cuerpo: { topic_id, position } });
export const borrarArtifact = (a) => api(`/artifacts/${id(a)}`, { metodo: 'DELETE' });
export const ordenarArtifacts = (t, ids) => api(`/topics/${id(t)}/artifacts/order`, { metodo: 'PUT', cuerpo: { ids } });

/** Asignaturas del profe, cada una con sus temas y artifacts (lo que pinta el árbol del editor). */
export async function cargarDatos() {
  const lista = await asignaturas();
  const arboles = await Promise.all(lista.map((s) => arbol(s.id)));
  return { subjects: arboles.map((t, i) => ({ ...lista[i], topics: t.topics })) };
}
