import { useState } from 'react'
import { niceTicks } from './ticks'

export interface Bar { key: string; label: string; value: number; tip: string }

/** Vertical bars over time. Tap/hover a bar to see its value; `selected` is highlighted. */
export function BarChart({ bars, selected, onSelect, height = 160, format, refLine, label = 'Spesa per periodo' }: {
  bars: Bar[]; selected?: string; onSelect?: (key: string) => void; height?: number; format: (v: number) => string
  /** Linea tratteggiata di riferimento (es. il budget), con la sua etichetta. */
  refLine?: { value: number; label: string }
  label?: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...bars.map((b) => b.value), refLine?.value ?? 0)
  const W = 320, H = height, padB = 22, padT = 18
  const step = W / bars.length
  const bw = Math.min(28, step - 4)
  const ticks = niceTicks(max)
  const y = (v: number) => H - padB - (v / ticks[ticks.length - 1]) * (H - padB - padT)
  const shown = hover ?? bars.findIndex((b) => b.key === selected)
  return (
    <div className="d-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={0} x2={W} y1={y(t)} y2={y(t)} className={t === 0 ? "d-axis" : "d-grid"} />
            {t > 0 && <text x={0} y={y(t) - 3} className="d-tick">{format(t)}</text>}
          </g>
        ))}
        {bars.map((b, i) => {
          const x = i * step + (step - bw) / 2
          const h = Math.max(0, y(0) - y(b.value))
          const r = Math.min(4, h / 2)
          const active = b.key === selected
          return (
            <g key={b.key} onMouseEnter={() => setHover(i)} onClick={() => onSelect?.(b.key)} style={{ cursor: onSelect ? 'pointer' : undefined }}>
              <rect x={i * step} y={padT} width={step} height={H - padT} fill="transparent" />
              {h > 0 && <path d={`M${x},${y(0)} V${y(b.value) + r} q0,-${r} ${r},-${r} h${bw - 2 * r} q${r},0 ${r},${r} V${y(0)} Z`} className={active ? "d-bar d-bar-on" : "d-bar"} />}
              {(bars.length <= 8 || i % 2 === (bars.length - 1) % 2) && <text x={x + bw / 2} y={H - 6} className="d-tick" textAnchor="middle">{b.label}</text>}
            </g>
          )
        })}
        {refLine && (
          <g className="d-ref">
            <line x1={0} x2={W} y1={y(refLine.value)} y2={y(refLine.value)} />
            <text x={W} y={y(refLine.value) - 4} textAnchor="end" className="d-tick">{refLine.label}</text>
          </g>
        )}
      </svg>
      {shown >= 0 && bars[shown] && <div className="d-tip">{bars[shown].tip}: <b>{format(bars[shown].value)}</b></div>}
    </div>
  )
}
