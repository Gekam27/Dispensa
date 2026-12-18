import type { Unit } from '../../data/types'
import { formatMoney, formatMoney0 } from '../../domain/currency'

// Importi della Spesa nella valuta scelta in Impostazioni (i nomi kr/kr2 restano storici).
export const kr = (v: number) => formatMoney0(v, 'spesa')
export const kr2 = (v: number) => formatMoney(v, 'spesa')
export const perUnit = (v: number, u: Unit) => `${formatMoney(v, 'spesa')}/${u === 'pz' ? 'pz' : u}`

const dShort = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' })
const dLong = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const dMonth = new Intl.DateTimeFormat('it-IT', { month: 'short' })
const dMonthLong = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' })

export const dayShort = (d: Date | number) => dShort.format(d)
export const dateTime = (d: Date | number) => dLong.format(d)
export const monthShort = (d: Date | number) => dMonth.format(d)
export const monthLong = (d: Date | number) => dMonthLong.format(d)

export function ago(t: number, now = Date.now()) {
  const days = Math.round((now - t) / 86400000)
  if (days <= 0) return 'oggi'
  if (days === 1) return 'ieri'
  if (days < 14) return `${days} giorni fa`
  const w = Math.round(days / 7)
  if (days < 60) return `${w} settimane fa`
  return `${Math.round(days / 30)} mesi fa`
}
