import { useEffect, useState } from 'react'
import { api } from './api'

export type FlowTotals = Record<string, { sent: number; completed: number }>
export const completionRate = (completed: number, sent: number) => sent ? Math.round(completed / sent * 100) : 0

/** Both automation overviews read the same node statistics, including every saved flow. */
export function useFlowStatistics(flows: { id: string }[] | null) {
  const [state, setState] = useState<{ source: typeof flows; totals: FlowTotals; error: boolean }>({ source: null, totals: {}, error: false })
  useEffect(() => {
    if (!flows) return
    let active = true
    void (async () => {
      try {
        const totals: FlowTotals = {}
        // Bound concurrent requests without silently ignoring flows after the first 30.
        for (let offset = 0; offset < flows.length; offset += 10) {
          if (!active) return
          const entries = await Promise.all(flows.slice(offset, offset + 10).map(async flow => {
            const nodes = await api.stats(flow.id)
            const total = Object.values(nodes ?? {}).reduce((sum, node) => ({
              sent: sum.sent + (node.sent || 0), completed: sum.completed + (node.completed || 0),
            }), { sent: 0, completed: 0 })
            return [flow.id, total] as const
          }))
          Object.assign(totals, Object.fromEntries(entries))
        }
        if (active) setState({ source: flows, totals, error: false })
      } catch {
        if (active) setState({ source: flows, totals: {}, error: true })
      }
    })()
    return () => { active = false }
  }, [flows])
  const current = state.source === flows
  const totals = current ? state.totals : {}
  const sent = Object.values(totals).reduce((sum, flow) => sum + flow.sent, 0)
  const completed = Object.values(totals).reduce((sum, flow) => sum + flow.completed, 0)
  return {
    totals, sent, completed, rate: completionRate(completed, sent),
    loading: flows === null || !current,
    error: current && state.error,
  }
}
