import { useSyncExternalStore } from 'react'
import { locales, messages } from './messages.ts'
import type { Locale, MessageKey } from './messages.ts'

export { locales }
export type { Locale, MessageKey }

const storageKey = 'code2escape:v1:locale'
const listeners = new Set<() => void>()

function initialLocale(): Locale {
  const saved = localStorage.getItem(storageKey)
  if (locales.includes(saved as Locale)) return saved as Locale
  const browser = navigator.language.slice(0, 2)
  return locales.includes(browser as Locale) ? browser as Locale : 'ca'
}

let current = initialLocale()
document.documentElement.lang = current

export function setLocale(locale: Locale) {
  current = locale
  localStorage.setItem(storageKey, locale)
  document.documentElement.lang = locale
  listeners.forEach((listener) => listener())
}

export function translate(locale: Locale, key: MessageKey, params: Record<string, string | number> = {}) {
  return messages[locale][key].replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`))
}

export function useI18n() {
  const locale = useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, () => current)
  return { locale, setLocale, t: (key: MessageKey, params?: Record<string, string | number>) => translate(locale, key, params) }
}
