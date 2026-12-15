import type { Unit } from '../../data/types'

const nok = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 })
const nok2 = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const kr = (v: number) => `${nok.format(Math.round(v))} kr`
export const kr2 = (v: number) => `${nok2.format(v)} kr`
export const perUnit = (v: number, u: Unit) => `${nok2.format(v)} kr/${u === 'pz' ? 'pz' : u}`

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
