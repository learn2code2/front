// Sesión del usuario en el back: la cookie la pone el back a través del proxy /api.
// Login demo (usuarios del seed, sin Auth0) o con Auth0; el rol se elige una vez.
import type { Role, User } from '../types/db.ts'
import { ApiError, request } from './worldApi.ts'

export const DEMO_TEACHER = { id: 'usr_demoteacher', label: 'Profe demo' } as const
export const DEMO_STUDENTS = [
  { id: 'usr_demostudent1', label: 'Alumno demo 1' },
  { id: 'usr_demostudent2', label: 'Alumno demo 2' },
] as const

/** El usuario de la sesión, o null si no hay. */
export async function me(): Promise<User | null> {
  try {
    return await request<User>('/auth/me')
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

// Aviso de que la sesión ha cambiado dentro de una pantalla (login demo, rol elegido, logout), para quien
// la lea fuera de ella: la app oculta el Explorador al profe.
const sessionEvent = 'code2escape:session'
export function onSessionChange(listener: () => void) {
  window.addEventListener(sessionEvent, listener)
  return () => window.removeEventListener(sessionEvent, listener)
}
async function changing<T>(action: Promise<T>) {
  try {
    return await action
  } finally {
    window.dispatchEvent(new Event(sessionEvent))
  }
}

export const demoLogin = (userId: string) => changing(request<User>('/auth/demo', { method: 'POST', body: { user_id: userId } }))
export const chooseRole = (role: Role) => changing(request<User>('/auth/role', { method: 'POST', body: { role } }))

/** Cierra la sesión sin seguir la redirección del back (a Auth0 o a la portada). */
export async function logout() {
  await changing(fetch('/api/auth/logout', { credentials: 'same-origin', redirect: 'manual' }))
}

// Al volver de Auth0 el back lleva a /role o a /home: ahí se retoma la página desde la que se entró.
const returnKey = 'code2escape:v1:after-login'
export function afterLogin() {
  try {
    return sessionStorage.getItem(returnKey) ?? '/'
  } catch {
    return '/'
  }
}

/** Va al login de Auth0 si el back lo tiene configurado; si no, devuelve el motivo. */
export async function auth0Login(returnTo: string): Promise<string | null> {
  const probe = await fetch('/api/auth/login', { credentials: 'same-origin', redirect: 'manual' }).catch(() => null)
  if (!probe) return 'No se ha podido conectar con el servidor.'
  if (probe.type !== 'opaqueredirect') return probe.status === 503 ? 'El servidor todavía no tiene Auth0 configurado. Usa el login demo.' : `Auth0 no responde (${probe.status}).`
  try {
    sessionStorage.setItem(returnKey, returnTo)
  } catch {
    // Sin almacenamiento: al volver se va a la portada.
  }
  location.assign('/api/auth/login')
  return null
}
