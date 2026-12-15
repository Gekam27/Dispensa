export interface HRow { id: string; name: string; value: number; color?: string; note?: string }

/** Ranked horizontal bars with the value written out: readable without colour. */
export function HBars({ rows, format }: { rows: HRow[]; format: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  const total = rows.reduce((s, r) => s + r.value, 0)
  return (
    <ul className="d-hbars">
      {rows.map((r) => (
        <li key={r.id} title={`${r.name}: ${format(r.value)}`}>
          <div className="d-hbars-head">
            <span>{r.color && <i className="d-dot" style={{ background: r.color }} />}{r.name}</span>
            <span className="num">{format(r.value)} <small>{total ? Math.round((r.value / total) * 100) : 0}%</small></span>
          </div>
          <div className="d-hbars-track"><div className="d-hbars-fill" style={{ width: `${(r.value / max) * 100}%`, background: r.color }} /></div>
        </li>
      ))}
    </ul>
  )
}
