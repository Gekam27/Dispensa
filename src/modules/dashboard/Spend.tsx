import { useState } from 'react'
import { spendBy, spendOverTime, type Period } from '../../domain/dashboard'
import { BarChart } from './charts/BarChart'
import { HBars } from './charts/HBars'
import { dayShort, kr, monthLong, monthShort } from './format'
import type { DashData } from './useDashboard'
import { Inflation } from './Inflation'

export function Spend({ d }: { d: DashData }) {
  const [period, setPeriod] = useState<Period>('month')
  const [by, setBy] = useState<'chain' | 'category'>('chain')
  const [sel, setSel] = useState<string | null>(null)
  const buckets = spendOverTime(d.lines, period, period === 'week' ? 12 : 6)
  const current = buckets.find((b) => b.start.toISOString() === sel) ?? buckets[buckets.length - 1]
  const prev = buckets[buckets.indexOf(current) - 1]
  const slices = spendBy(d.lines, by, current.start, current.end)
  const label = (s: Date) => (period === 'week' ? `Settimana dal ${dayShort(s)}` : monthLong(s))
  const avg = buckets.reduce((s, b) => s + b.total, 0) / buckets.length
  const delta = prev ? current.total - prev.total : 0
  const pick = (p: Period) => { setPeriod(p); setSel(null) }

  return (
    <>
      <div className="d-seg" role="group" aria-label="Periodo">
        <button aria-pressed={period === 'week'} onClick={() => pick('week')}>Settimana</button>
        <button aria-pressed={period === 'month'} onClick={() => pick('month')}>Mese</button>
      </div>
      <section className="card">
        <div className="muted">{label(current.start)}</div>
        <div className="d-hero">{kr(current.total)}</div>
        <p className="muted small">
          {prev && <>{delta >= 0 ? '▲' : '▼'} {kr(Math.abs(delta))} rispetto al periodo prima · </>}media {kr(avg)}
        </p>
        <BarChart format={kr} selected={current.start.toISOString()} onSelect={setSel}
          bars={buckets.map((b) => ({ key: b.start.toISOString(), label: period === 'week' ? dayShort(b.start) : monthShort(b.start), value: b.total, tip: label(b.start) }))} />
        <p className="muted small">Tocca una barra per vedere quel periodo. Spesa vera: senza pant e al netto del bonus fedeltà.</p>
      </section>
      <section className="card">
        <div className="d-row">
          <h2>Dove sono andati</h2>
          <div className="d-seg small" role="group" aria-label="Raggruppa per">
            <button aria-pressed={by === 'chain'} onClick={() => setBy('chain')}>Catena</button>
            <button aria-pressed={by === 'category'} onClick={() => setBy('category')}>Categoria</button>
          </div>
        </div>
        {slices.length ? (
          <HBars format={kr} rows={slices.map((s) => ({
            id: s.id, value: s.total,
            name: by === 'chain' ? d.chainName(s.id) : d.categoryName(s.id),
            color: by === 'chain' ? d.chainColor(s.id) : 'var(--color-primary)',
          }))} />
        ) : <p className="muted">Nessuna spesa in questo periodo.</p>}
      </section>
      <Inflation d={d} />
    </>
  )
}
