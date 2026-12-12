import './automation-loading.css'
export function AutomationLoading({ label, variant = 'table' }: { label: string; variant?: 'table' | 'cards' | 'overview' }) {
  return <div className={`automation-loading automation-loading-${variant}`} role="status" aria-live="polite" aria-busy="true">
    <span className="automation-loading-caption">{label}</span>
    <div aria-hidden="true" className="automation-skeleton">
      {variant === 'table' ? <>
        <div className="asl-toolbar"><i className="asl-block asl-search" /><i className="asl-block asl-filter" /></div>
        <div className="asl-table">
          <div className="asl-table-head">{[0, 1, 2, 3].map(n => <i className="asl-block" key={n} />)}</div>
          {[0, 1, 2, 3].map(n => <div className="asl-table-row" key={n}>
            <div className="asl-title"><i className="asl-block" /><i className="asl-block asl-secondary" /></div>
            <i className="asl-block asl-badge" /><i className="asl-block asl-date" /><i className="asl-block asl-action" />
          </div>)}
        </div>
        <div className="asl-footer"><i className="asl-block" /><div>{[0, 1, 2].map(n => <i className="asl-block" key={n} />)}</div></div>
      </> : <>
        <div className="asl-cards">{[0, 1, 2, 3].map(n => <div className="asl-card" key={n}><i className="asl-block asl-icon" /><div className="asl-title"><i className="asl-block" /><i className="asl-block asl-secondary" /></div></div>)}</div>
        {variant === 'overview' && <div className="asl-chart">{[35, 60, 45, 80, 55, 95, 70, 85].map((height, n) => <i className="asl-block" key={n} style={{ height: `${height}%` }} />)}</div>}
      </>}
    </div>
  </div>
}
