import { useEffect, useState } from 'react'
import { ApiError, currentUser } from '../services/backend.ts'
import type { User } from '../services/backend.ts'

type State = { status: 'loading' } | { status: 'ready'; user: User } | { status: 'error'; code: string }

/**
 * Loads the logged-in user and sends them where they belong:
 * nobody logged in → /login, no role yet → /role.
 */
export function useSessionUser({ needsRole = true } = {}) {
  const [state, setState] = useState<State>({ status: 'loading' })
  useEffect(() => {
    let alive = true
    currentUser().then((user) => {
      if (!alive) return
      if (!user) location.assign('/login')
      else if (needsRole && !user.role) location.assign('/role')
      else setState({ status: 'ready', user })
    }, (error: unknown) => {
      if (alive) setState({ status: 'error', code: error instanceof ApiError ? error.code : 'generic' })
    })
    return () => { alive = false }
  }, [needsRole])
  return state
}
