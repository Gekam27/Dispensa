import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatMoney, formatMoney0, getValute, iscriviValute, setValute, simbolo } from './currency'
import { formatNOK, formatSoldi } from './money'
import { kr, perUnit } from '../modules/dashboard/format'

describe('valuta scelta', () => {
  afterEach(() => setValute({ spesa: 'NOK', soldi: 'NOK' }))

  it('di default tutto in corone', () => {
    expect(formatNOK(12378.93)).toBe('12.378,93 kr')
    expect(formatSoldi(12.5)).toBe('12,50 kr')
    expect(kr(12378.6)).toBe('12.379 kr')
  })

  it('Spesa e Soldi hanno ciascuna la sua valuta', () => {
    setValute({ spesa: 'EUR', soldi: 'USD' })
    expect(formatNOK(12.5)).toBe('12,50 €')
    expect(perUnit(3.2, 'kg')).toBe('3,20 €/kg')
    expect(formatSoldi(12345.5)).toBe('$12.345,50')
    expect(formatMoney(-45, 'soldi')).toBe('-$45,00')
    expect(formatMoney0(9.6, 'spesa')).toBe('10 €')
    expect(simbolo('soldi')).toBe('$')
  })

  it('salva sul dispositivo, ignora valori sconosciuti e avvisa chi ascolta', () => {
    const f = vi.fn()
    const stop = iscriviValute(f)
    setValute({ soldi: 'GBP', spesa: 'XYZ' as never })
    expect(getValute()).toEqual({ spesa: 'NOK', soldi: 'GBP' })
    expect(JSON.parse(localStorage.getItem('dispensa.valute')!)).toEqual({ spesa: 'NOK', soldi: 'GBP' })
    setValute({ soldi: 'GBP' })
    expect(f).toHaveBeenCalledTimes(1)
    stop()
  })
})
