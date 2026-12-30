import { useEffect, useMemo, useState } from 'react'
import { useSelector } from 'react-redux'
import { registerScopedCacheClearer } from '../../backend/bootCache'
import type { RootState } from '../../store'
import { api } from './api'

export type FlowTotals = Record<string, { sent: number; completed: number }>

const STATS_SWR_PREFIX = 'gos.automation.stats.v2:'
const STATS_SWR_TTL_MS = 10 * 60 * 1000
const STATS_FRESH_SKIP_MS = 20_000
const MAX_STAT_FLOWS = 24
const warmFlowTotalsCache = new Map<string, { totals: FlowTotals; ts: number }>()
const inFlightBatchByScope = new Map<string, Promise<FlowTotals>>()

registerScopedCacheClearer(() => {
  warmFlowTotalsCache.clear()
  inFlightBatchByScope.clear()
})

function readWarmFlowTotals(scopeKey: string): FlowTotals | null {
  if (!scopeKey || scopeKey === ':') return null
  const mem = warmFlowTotalsCache.get(scopeKey)
  if (mem && Date.now() - mem.ts <= STATS_SWR_TTL_MS) return mem.totals
  try {
    if (typeof sessionStorage === 'undefined') return null
    const raw = sessionStorage.getItem(`${STATS_SWR_PREFIX}${scopeKey}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { totals?: FlowTotals; ts?: number }
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > STATS_SWR_TTL_MS) return null
    if (!parsed.totals || typeof parsed.totals !== 'object') return null
    warmFlowTotalsCache.set(scopeKey, { totals: parsed.totals, ts: parsed.ts })
    return parsed.totals
  } catch {
    return null
  }
}

function writeWarmFlowTotals(scopeKey: string, totals: FlowTotals): void {
  if (!scopeKey || scopeKey === ':') return
  const ts = Date.now()
  warmFlowTotalsCache.set(scopeKey, { totals, ts })
  try {
    if (typeof sessionStorage === 'undefined') return
    sessionStorage.setItem(`${STATS_SWR_PREFIX}${scopeKey}`, JSON.stringify({ totals, ts }))
  } catch {
    /* ignore storage quota errors */
  }
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const isRateLimited = (error: unknown) => {
  const e = error as { status?: number; message?: string } | null
  return e?.status === 429 || /too many attempts|too many requests|rate limit/i.test(e?.message || '')
}
/** Retries a rate-limited automation API call with backoff (0.8s, 1.6s, 3.2s) before giving up. */
export async function retryOnRateLimit<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await run() }
    catch (error) {
      if (attempt >= 3 || !isRateLimited(error)) throw error
      const retryAfter = Number((error as { details?: { retryAfterMs?: number } })?.details?.retryAfterMs) || 0
      await sleep(Math.max(retryAfter, 800 * 2 ** attempt))
    }
  }
}
export const completionRate = (completed: number, sent: number) => sent ? Math.round(completed / sent * 100) : 0

/** Both automation overviews read the same node statistics, including every saved flow. */
export function useFlowStatistics(flows: { id: string; status?: string }[] | null) {
  const scopeKey = useSelector((s: RootState) => {
    const uid = s.auth.user?.id ?? ''
    const tenantId = s.auth.tenant?.id ?? ''
    return uid && tenantId ? `${uid}:${tenantId}` : ''
  })
  const [state, setState] = useState<{ scopeKey: string; source: typeof flows; totals: FlowTotals; error: boolean; settled: boolean }>(() => {
    const cached = readWarmFlowTotals(scopeKey)
    return {
      scopeKey,
      source: null,
      totals: cached ?? {},
      error: false,
      settled: Boolean(cached),
    }
  })

  useEffect(() => {
    if (!flows) return
    if (flows.length === 0) {
      setState({ scopeKey, source: flows, totals: {}, error: false, settled: true })
      return
    }
    const cached = readWarmFlowTotals(scopeKey)
    if (cached) {
      setState(prev => ({
        scopeKey,
        source: prev.source === flows ? flows : null,
        totals: cached,
        error: false,
        settled: true,
      }))
    }
    const prioritized = [
      ...flows.filter(flow => flow.status === 'live'),
      ...flows.filter(flow => flow.status !== 'live'),
    ].slice(0, MAX_STAT_FLOWS)
    const memEntry = scopeKey ? warmFlowTotalsCache.get(scopeKey) : undefined
    if (
      memEntry &&
      Date.now() - memEntry.ts < STATS_FRESH_SKIP_MS &&
      prioritized.every(flow => flow.id in memEntry.totals)
    ) {
      setState({ scopeKey, source: flows, totals: memEntry.totals, error: false, settled: true })
      return
    }
    let active = true
    void (async () => {
      const existingBatch = scopeKey ? inFlightBatchByScope.get(scopeKey) : undefined
      if (existingBatch) {
        try {
          const sharedTotals = await existingBatch
          if (active) {
            setState({ scopeKey, source: flows, totals: { ...sharedTotals }, error: false, settled: true })
          }
          return
        } catch {
          /* fall through to fresh attempt */
        }
      }

      const totals: FlowTotals = cached ? { ...cached } : {}
      let succeeded = 0
      let failed = 0
      const batchSize = 8
      const runBatch = (async () => {
        for (let offset = 0; offset < prioritized.length; offset += batchSize) {
          const batch = prioritized.slice(offset, offset + batchSize)
          const settledBatch = await Promise.allSettled(
            batch.map(async flow => {
              const nodes = await retryOnRateLimit(() => api.stats(flow.id))
              const total = // Only steps that message the customer count; CRM, condition and wait steps are not messages.
                Object.values(nodes ?? {}).filter(node => node.message !== false).reduce(
                (sum, node) => ({
                  sent: sum.sent + (node.sent || 0),
                  completed: sum.completed + (node.completed || 0),
                }),
                { sent: 0, completed: 0 },
              )
              return [flow.id, total] as const
            }),
          )
          for (const result of settledBatch) {
            if (result.status === 'fulfilled') {
              succeeded++
              totals[result.value[0]] = result.value[1]
            } else {
              failed++
            }
          }
          // Stream progressive totals on cold load so KPIs appear as soon as the first batch finishes.
          if (active && !cached && succeeded > 0) {
            setState({ scopeKey, source: flows, totals: { ...totals }, error: false, settled: true })
          }
        }
        if (succeeded > 0) {
          writeWarmFlowTotals(scopeKey, totals)
        }
        return totals
      })()
      if (scopeKey) {
        inFlightBatchByScope.set(scopeKey, runBatch)
        void runBatch.finally(() => {
          if (inFlightBatchByScope.get(scopeKey) === runBatch) inFlightBatchByScope.delete(scopeKey)
        })
      }
      await runBatch
      if (!active) return
      const allFailed = succeeded === 0 && failed > 0
      if (allFailed && !cached) {
        setState({ scopeKey, source: flows, totals: {}, error: true, settled: true })
        return
      }
      setState({ scopeKey, source: flows, totals: { ...totals }, error: false, settled: true })
    })()
    return () => { active = false }
  }, [flows, scopeKey])

  const cachedFallback = useMemo(
    () => (state.scopeKey === scopeKey && state.settled ? state.totals : readWarmFlowTotals(scopeKey)),
    [state.scopeKey, state.settled, state.totals, scopeKey],
  )
  const isEmpty = flows !== null && flows.length === 0
  const hasTotals = isEmpty || (state.scopeKey === scopeKey && state.settled) || cachedFallback !== null
  const totals = isEmpty ? {} : (state.scopeKey === scopeKey && state.settled ? state.totals : (cachedFallback ?? {}))
  const sent = useMemo(() => Object.values(totals).reduce((sum, flow) => sum + flow.sent, 0), [totals])
  const completed = useMemo(() => Object.values(totals).reduce((sum, flow) => sum + flow.completed, 0), [totals])
  const isError = !isEmpty && state.scopeKey === scopeKey && state.source === flows && state.error
  return {
    totals,
    sent,
    completed,
    rate: completionRate(completed, sent),
    loading: flows === null || (!hasTotals && !isError),
    error: isError,
  }
}
