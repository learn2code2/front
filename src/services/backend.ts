// Client for the back (FastAPI). Every call goes through the Vite proxy at /api,
// and the session lives in an httpOnly cookie: no tokens in the browser.

export type Role = 'teacher' | 'student'

export interface User {
  id: string
  name: string
  email: string | null
  role: Role | null
  locale: string
}

export interface SubjectSummary {
  id: string
  title: string
  description: string
  join_code: string | null
  topic_count: number
  artifact_count: number
  completed_count: number | null
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      credentials: 'include',
      headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
    })
  } catch {
    throw new ApiError(0, 'backend_down')
  }
  if (response.status >= 502) throw new ApiError(response.status, 'backend_down')
  const data: unknown = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail
    throw new ApiError(response.status, typeof detail === 'string' ? detail : 'generic')
  }
  return data as T
}

const post = <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body) })

export const backend = {
  loginUrl: (signup = false) => `/api/auth/login${signup ? '?signup=true' : ''}`,
  logoutUrl: '/api/auth/logout',
  me: () => request<User>('/auth/me'),
  chooseRole: (role: Role) => post<User>('/auth/role', { role }),
  demoUsers: () => request<User[]>('/users'),
  demoLogin: (userId: string) => post<User>('/auth/demo', { user_id: userId }),
  subjects: () => request<SubjectSummary[]>('/subjects'),
  createSubject: (title: string, description: string) => post<SubjectSummary>('/subjects', { title, description }),
  joinSubject: (code: string) => post<SubjectSummary>('/subjects/join', { code }),
}

/** The current user, or null when nobody is logged in. */
export async function currentUser(): Promise<User | null> {
  try {
    return await backend.me()
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}
