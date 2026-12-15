import { useRef, useState } from 'react'

export interface Pt { t: number; v: number; hollow?: boolean }
export interface Series { id: string; name: string; color: string; points: Pt[] }

/** Price over time, one line per chain. Crosshair shows the latest value of every line at that date. */
export function LineChart({ series, format, dateFmt, height = 200 }: {
  series: Series[]; format: (v: number) => string; dateFmt: (t: number) => string; height?: number
}) {
  const ref = useRef<SVGSVGElement>(null)
  const [hx, setHx] = useState<number | null>(null)
  const all = series.flatMap((s) => s.points)
  if (!all.length) return <p className="muted">Nessun prezzo registrato.</p>
  const W = 320, H = height, padL = 4, padR = 8, padT = 16, padB = 22
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t))
  const vMin = Math.min(...all.map((p) => p.v)), vMax = Math.max(...all.map((p) => p.v))
  const ticks = rangeTicks(vMin, vMax)
  const lo = ticks[0], hi = ticks[ticks.length - 1]
  const x = (t: number) => padL + ((t - t0) / Math.max(1, t1 - t0)) * (W - padL - padR)
  const y = (v: number) => H - padB - ((v - lo) / Math.max(1e-9, hi - lo)) * (H - padB - padT)

  const move = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    setHx(Math.min(Math.max(px, padL), W - padR))
  }
  const tAt = hx === null ? null : t0 + ((hx - padL) / (W - padL - padR)) * (t1 - t0)
  const readings = tAt === null ? [] : series.map((s) => {
    const before = s.points.filter((p) => p.t <= tAt)
    return { s, p: before[before.length - 1] }
  }).filter((r) => r.p).sort((a, b) => a.p!.v - b.p!.v)

  const months: number[] = []
  const d = new Date(t0); d.setDate(1); d.setHours(0, 0, 0, 0)
  while (d.getTime() <= t1) { if (d.getTime() >= t0) months.push(d.getTime()); d.setMonth(d.getMonth() + 1) }

  return (
    <div className="d-chart">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Storico prezzi" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHx(null)} style={{ touchAction: 'pan-y' }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={0} x2={W} y1={y(t)} y2={y(t)} className="d-grid" />
            <text x={0} y={y(t) - 3} className="d-tick">{format(t)}</text>
          </g>
        ))}
        <line x1={0} x2={W} y1={H - padB} y2={H - padB} className="d-axis" />
        {months.map((m) => <text key={m} x={x(m)} y={H - 6} className="d-tick" textAnchor="middle">{dateFmt(m)}</text>)}
        {series.map((s) => (
          <g key={s.id}>
            <polyline points={s.points.map((p) => `${x(p.t)},${y(p.v)}`).join(' ')} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" />
            {s.points.map((p, i) => (
              <circle key={i} cx={x(p.t)} cy={y(p.v)} r={p.hollow ? 2.5 : 3.5} fill={p.hollow ? 'var(--color-surface)' : s.color} stroke={p.hollow ? s.color : 'var(--color-surface)'} strokeWidth={p.hollow ? 1.5 : 1.5} />
            ))}
          </g>
        ))}
        {hx !== null && <line x1={hx} x2={hx} y1={padT - 6} y2={H - padB} className="d-cross" />}
      </svg>
      {tAt !== null && readings.length > 0 && (
        <div className="d-tip">
          <div className="muted">{new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' }).format(tAt)}</div>
          {readings.map(({ s, p }) => <div key={s.id}><i className="d-dot" style={{ background: s.color }} />{s.name}: <b>{format(p!.v)}</b></div>)}
        </div>
      )}
    </div>
  )
}

/** ~4 round ticks hugging the data range (prices don't need a zero baseline: lines, not bars). */
function rangeTicks(min: number, max: number) {
  const span = Math.max(max - min, max * 0.1, 1e-6)
  const raw = span / 3
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw)!
  const out: number[] = []
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) out.push(Math.round(v * 1e6) / 1e6)
  return out
}
