import { useEffect, useState } from 'react'
import { translateText as t, useUILanguage } from '../../i18n/display'
import { useFinance, read, message, forbidden, type Fields, type Page } from './api'
export function useRead<T = Fields>(path: string, load = read<T>) {
  const { version, deny } = useFinance()
  const [attempt, retry] = useState(0)
  // Sample records are written in the page language, so a language change reads them again.
  const key = [path, version, attempt, useUILanguage()].join('|')
  const [state, set] = useState<{ key: string; record?: T; error?: string }>()
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    load(path, controller.signal).then(
      (record) => {
        if (!controller.signal.aborted) set({ key, record })
      },
      (error) => {
        if (controller.signal.aborted) return
        if (forbidden(error)) deny()
        else set({ key, error: message(error) })
      }
    )
    return () => controller.abort()
  }, [key, path, deny, load])
  const current = state?.key === key ? state : null
  const notice = !path ? null : current?.error ? (
    <p role="alert">
      {current.error} <button onClick={() => retry(attempt + 1)}>{t('Retry')}</button>
    </p>
  ) : !current?.record ? (
    <p role="status">{t('Loading…')}</p>
  ) : null
  return { record: current?.record, notice }
}

// Employee balances and payroll selection must include every eligible entry.
async function allPages(path: string, signal?: AbortSignal) {
  const separator = path.includes('?') ? '&' : '?'
  const batch = (page: number) => read<Page>(path + separator + 'per_page=100&page=' + page, signal)
  const first = await batch(1)
  const items = [...first.items]
  for (let page = 2; page <= first.last_page; page++) items.push(...(await batch(page)).items)
  return {
    items: [...new Map(items.map((row) => [row.id, row])).values()],
    page: 1,
    last_page: 1,
    total: first.total,
  }
}

export function useList(path: string) {
  return useRead<Page>(path, allPages)
}
