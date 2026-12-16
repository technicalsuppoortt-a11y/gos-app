import React from 'react'
import { translateText as t } from '../../i18n/display'
import { locale } from './shared'

/** The box decides the size: `height` is only its default, so a full-height card can stretch or shrink its chart in CSS. */
function useSize(height: number) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [size, setSize] = React.useState({ width: 600, height })
  React.useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setSize({ width: Math.max(160, Math.floor(e.contentRect.width)), height: Math.max(80, Math.floor(e.contentRect.height)) }))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, size.width, size.height] as const
}
const boxHeight = (height: number) => ({ '--chart-h': `${height}px` }) as React.CSSProperties

const day = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
const labelStep = (count: number, width: number) => Math.max(1, Math.ceil(count / Math.max(2, Math.floor(width / 76))))

/** A curve through the points that never rises above or dips below them. */
function curve(points: [number, number][]) {
  return points.map(([x, y], i) => {
    if (!i) return `M${x},${y}`
    const [px, py] = points[i - 1], mid = (px + x) / 2
    return `C${mid},${py} ${mid},${y} ${x},${y}`
  }).join(' ')
}

type Tone = 'strong' | 'soft'
export type Series = { key: string; label: string; tone: Tone; values: (number | null)[]; format: (v: number | null) => string }

export function Legend({ items }: { items: { label: string; tone: Tone }[] }) {
  return <div className="ad-legend2">{items.map(i => <span key={i.label}><i className={`ad-key ad-key-${i.tone}`} />{i.label}</span>)}</div>
}

function Tip({ left, width, date, rows }: { left: number; width: number; date: string; rows: { label: string; tone: Tone; value: string }[] }) {
  return (
    <div className="ad-tip" style={left > width / 2 ? { right: width - left + 10 } : { left: left + 10 }}>
      <b>{day(date)}</b>
      {rows.map(r => <span key={r.label}><i className={`ad-key ad-key-${r.tone}`} /><bdi>{r.label}</bdi><b>{r.value}</b></span>)}
    </div>
  )
}

/** With sharedScale off, each line has its own scale (spend and results are different units); exact numbers show on hover. */
export function TrendChart({ dates, series, height = 190, marks = [], sharedScale = false }: { dates: string[]; series: Series[]; height?: number; marks?: number[]; sharedScale?: boolean }) {
  const [ref, W, H] = useSize(height)
  const id = React.useId()
  const [hover, setHover] = React.useState<number | null>(null)
  const P = 12, B = 24
  const last = dates.length - 1
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, last)
  const step = labelStep(dates.length, W)
  const top = (values: (number | null)[]) => Math.max(1, ...values.map(v => v ?? 0))
  const common = top(series.flatMap(s => s.values))
  return (
    <div ref={ref} className="ad-trend" style={boxHeight(height)} dir="ltr" onMouseLeave={() => setHover(null)}
      onMouseMove={e => {
        const r = e.currentTarget.getBoundingClientRect()
        setHover(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left - P) / Math.max(1, W - 2 * P)) * last))))
      }}>
      {dates.length === 0 ? <p className="ad-muted" dir="auto">{t('No data for this period')}</p> : (
        <svg width={W} height={H} role="img" aria-label={series.map(s => s.label).join(' / ')}>
          <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop className="ad-grad-a" /><stop offset="1" className="ad-grad-b" /></linearGradient></defs>
          {[0.1, 0.4, 0.7, 1].map(f => <line key={f} x1={P} x2={W - P} y1={f * (H - B)} y2={f * (H - B)} className="ad-gridline" />)}
          {marks.map(i => <line key={i} x1={x(i)} x2={x(i)} y1={P} y2={H - B} className="ad-impact-mark" />)}
          {[...series].sort((a, b) => Number(a.tone === 'strong') - Number(b.tone === 'strong')).map(s => {
            const max = sharedScale ? common : top(s.values)
            const pts = s.values.flatMap((v, i): [number, number][] => (v === null ? [] : [[x(i), H - B - (v / max) * (H - B - P - 6)]]))
            if (!pts.length) return null
            const d = curve(pts)
            return (
              <g key={s.key} className={`ad-series-${s.tone}`}>
                {s.tone === 'strong' && <path d={`${d} L${pts[pts.length - 1][0]},${H - B} L${pts[0][0]},${H - B} Z`} fill={`url(#${id})`} />}
                <path d={d} className="ad-series-line" />
                {dates.length <= 31 && pts.map(([a, b], i) => <circle key={i} cx={a} cy={b} r={3.2} className="ad-series-dot" />)}
              </g>
            )
          })}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={P} y2={H - B} className="ad-hoverline" />}
          {dates.map((d, i) => i % step === 0 && <text key={d} x={x(i)} y={H - 5} className="ad-axis" textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'}>{day(d)}</text>)}
        </svg>
      )}
      {hover !== null && dates[hover] && <Tip left={x(hover)} width={W} date={dates[hover]} rows={series.filter(s => s.values[hover] !== null && s.values[hover] !== undefined).map(s => ({ label: s.label, tone: s.tone, value: s.format(s.values[hover]) }))} />}
    </div>
  )
}

/** This period against the one before it, day by day. */
export function PairBars({ dates, current, previous, format, height = 210 }: { dates: string[]; current: number[]; previous: (number | null)[]; format: (v: number | null) => string; height?: number }) {
  const [ref, W, H] = useSize(height)
  const [hover, setHover] = React.useState<number | null>(null)
  const B = 26
  const max = Math.max(1, ...current, ...previous.map(v => v ?? 0))
  const slot = W / Math.max(1, dates.length)
  const bw = Math.max(3, Math.min(22, slot / 3.2))
  const h = (v: number) => (v / max) * (H - B - 12)
  const step = labelStep(dates.length, W)
  return (
    <div ref={ref} className="ad-trend" style={boxHeight(height)} dir="ltr" onMouseLeave={() => setHover(null)}>
      <svg width={W} height={H} role="img" aria-label={`${t('Current period')} / ${t('Previous period')}`}>
        <line x1={0} x2={W} y1={H - B} y2={H - B} className="ad-gridline" />
        {dates.map((d, i) => {
          const cx = slot * i + slot / 2, p = previous[i] ?? 0
          return (
            <g key={d} onMouseEnter={() => setHover(i)}>
              <rect x={slot * i} y={0} width={slot} height={H} fill="transparent" />
              <rect x={cx - bw - 1.5} y={H - B - h(p)} width={bw} height={h(p)} rx={Math.min(4, bw / 2)} className="ad-bar-soft" />
              <rect x={cx + 1.5} y={H - B - h(current[i])} width={bw} height={h(current[i])} rx={Math.min(4, bw / 2)} className="ad-bar-strong" />
              {i % step === 0 && <text x={Math.min(Math.max(cx, 26), W - 26)} y={H - 6} textAnchor="middle" className="ad-axis">{day(d)}</text>}
            </g>
          )
        })}
      </svg>
      {hover !== null && dates[hover] && (
        <Tip left={slot * hover + slot / 2} width={W} date={dates[hover]} rows={[
          { label: t('Current period'), tone: 'strong', value: format(current[hover]) },
          { label: t('Previous period'), tone: 'soft', value: format(previous[hover] ?? null) },
        ]} />
      )}
    </div>
  )
}
