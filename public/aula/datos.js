// Datos del editor en el back (feat/content-api): asignatura → temas (islas) → artifacts (niveles).
// El navegador solo habla con el origen del front: Vite manda /api/* al back con la cookie de sesión.
// El editor abre un nivel concreto y guarda su document; crear, ordenar y borrar temas y niveles, y sus
// prerrequisitos, se hace en el menú del profe (src/pages/TeacherPage.tsx), que usa el mismo API.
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
  const formulario = cuerpo instanceof FormData; // subida de ficheros: el navegador pone el content-type
  try {
    r = await fetch(`/api${ruta}`, {
      method: metodo, credentials: 'same-origin',
      headers: cuerpo === undefined || formulario ? undefined : { 'content-type': 'application/json' },
      body: cuerpo === undefined || formulario ? cuerpo : JSON.stringify(cuerpo),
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
  artifact_not_found: 'El nivel ya no existe: puede que lo hayan borrado desde el menú del profe.',
  not_a_member: 'Esta asignatura no es tuya.',
  prerequisite_not_found: 'Uno de los prerrequisitos ya no existe.',
  prerequisite_other_subject: 'Los prerrequisitos tienen que ser de la misma asignatura.',
  prerequisite_cycle: 'Esos prerrequisitos harían un círculo: un artifact acabaría exigiéndose a sí mismo.',
  topic_other_subject: 'Solo se puede mover a un tema de la misma asignatura.',
  demo_login_disabled: 'El login demo está desactivado en este servidor.',
  role_already_set: 'Esta cuenta ya tiene un rol.',
  material_not_found: 'Uno de los materiales ya no existe.',
  unsupported_file_type: 'Ese tipo de fichero no se puede leer. Sube PDF, Word (.docx) o texto (.txt, .md, código…).',
  unreadable_file: 'No se ha podido leer el fichero: puede que esté dañado o protegido.',
  empty_material: 'El fichero no tiene texto (¿es un PDF escaneado?).',
  file_too_large: 'El fichero es demasiado grande (máximo 15 MB).',
  job_not_found: 'La generación ya no existe: puede que el servidor se haya reiniciado.',
  openai_not_configured: 'El servidor no tiene configurada la clave de OpenAI.',
  subject_id_required: 'Falta la asignatura para usar el material.',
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
  try { sessionStorage.setItem('code2escape:v1:after-login', top.location.pathname + top.location.search); } catch { /* al volver se va a la portada */ }
  top.location.assign('/api/auth/login');
  return null;
}

// ---------- la asignatura y sus niveles ----------
const id = encodeURIComponent;
/** Árbol de la asignatura: temas y niveles por position, sin los document. */
export const asignatura = (s) => api(`/subjects/${id(s)}`);
/** Un nivel con su document. */
export const artifact = (a) => api(`/artifacts/${id(a)}`);
/** Nivel nuevo en el tema (plantilla, lienzo en blanco o propuesta de la IA): al final, o en `posicion` (1, 2…). */
export const crearArtifact = (t, document, posicion = null) =>
  api(`/topics/${id(t)}/artifacts`, { metodo: 'POST', cuerpo: { document, ...(posicion ? { position: posicion } : {}) } });
/** El document entero; el back copia de él title y kind. */
export const guardarArtifact = (a, document) => api(`/artifacts/${id(a)}`, { metodo: 'PUT', cuerpo: { document } });

// ---------- material del profe y generación de temas con IA (editor/topicGen.js) ----------
export const request = api;
