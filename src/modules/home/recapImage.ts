import type { WeekRecap } from '../../domain/home'

// Il riepilogo settimanale disegnato come uno scontrino, per condividerlo come immagine (PNG).

const W = 720
const PAD = 56
const nf = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const money = (v: number) => nf.format(v)

export interface RecapText { title: string; period: string; rows: ([string, string] | 'hr' | ['__center', string])[] }

/** Le righe dello scontrino: le stesse per la pagina e per l'immagine. */
export function recapRows(r: WeekRecap, chainName: (id: string) => string): RecapText['rows'] {
  const diff = r.total - r.prevTotal
  const rows: RecapText['rows'] = []
  for (const c of r.byChain) rows.push([chainName(c.chain_id).toUpperCase(), money(c.total)])
  rows.push('hr')
  for (const i of r.topItems) rows.push([`  ${i.name}`, money(i.total)])
  rows.push('hr')
  rows.push(['TOTALE', money(r.total)])
  rows.push([`Settimana prima`, money(r.prevTotal)])
  rows.push([diff <= 0 ? 'RISPARMIATO' : 'IN PIÙ', money(Math.abs(diff))])
  rows.push('hr')
  rows.push([`Scontrini`, String(r.receipts)])
  rows.push([`Giorni di spesa`, `${r.days}/7`])
  if (r.bonus > 0.005) rows.push([`Bonus fedeltà`, money(r.bonus)])
  rows.push([`Potevi risparmiare`, money(r.loss)])
  rows.push('hr')
  rows.push(['__center', diff <= 0 ? '*** BRAVO! ***' : '*** LA PROSSIMA VA MEGLIO ***'])
  return rows
}

export function drawRecap(t: RecapText): HTMLCanvasElement | null {
  const lineH = 40
  const H = PAD * 2 + 200 + t.rows.length * lineH + 80
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  if (!g) return null
  g.fillStyle = '#efece4'
  g.fillRect(0, 0, W, H)
  // Carta con bordo seghettato in basso.
  g.fillStyle = '#fffdf7'
  g.beginPath()
  g.moveTo(24, 0); g.lineTo(W - 24, 0); g.lineTo(W - 24, H - 30)
  for (let x = W - 24; x > 24; x -= 24) { g.lineTo(x - 12, H - 16); g.lineTo(x - 24, H - 30) }
  g.closePath()
  g.fill()

  const mono = (size: number, bold = false) => `${bold ? 'bold ' : ''}${size}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`
  g.fillStyle = '#1d2420'
  g.textAlign = 'center'
  g.font = mono(40, true)
  let y = PAD + 40
  g.fillText(t.title, W / 2, y)
  g.font = mono(24)
  y += 44
  g.fillText(t.period, W / 2, y)
  y += 36
  g.fillText('- '.repeat(22), W / 2, y)
  y += 20
  for (const row of t.rows) {
    y += lineH
    if (row === 'hr') { g.textAlign = 'center'; g.font = mono(24); g.fillText('- '.repeat(22), W / 2, y - 12); y -= 12; continue }
    if (row[0] === '__center') { g.textAlign = 'center'; g.font = mono(26, true); g.fillText(row[1], W / 2, y); continue }
    const bold = row[0] === 'TOTALE'
    g.font = mono(bold ? 30 : 26, bold)
    g.textAlign = 'left'
    g.fillText(row[0].slice(0, 30), PAD, y)
    g.textAlign = 'right'
    g.fillText(row[1], W - PAD, y)
  }
  g.textAlign = 'center'
  g.font = mono(20)
  g.fillStyle = '#66706a'
  g.fillText('Dispensa · grazie e arrivederci', W / 2, y + 60)
  return c
}

/** Condivide l'immagine (menu di sistema sul telefono) o, se non si può, la scarica. */
export async function shareCanvas(c: HTMLCanvasElement, name: string) {
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'))
  if (!blob) return
  const file = new File([blob], name, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'La mia settimana di spesa' }); return } catch { /* annullato: niente */ return }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
