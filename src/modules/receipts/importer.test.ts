import { describe, expect, it } from 'vitest'
import { groupReceipts, parseAmount, parseDate, readImportFile, toParsed } from './importer'

describe('import scontrini da file', () => {
  it('CSV norvegese con ; e virgola decimale, raggruppato per giorno + negozio', () => {
    const csv = '﻿Dato;Butikk;Vare;Antall;Beløp\r\n' +
      '01.12.2026 18:05;KIWI Grünerløkka;Kjøttdeig 400g;1;49,90\r\n' +
      '01.12.2026 18:05;KIWI Grünerløkka;"Melk; lett 1L";2;45,80\r\n' +
      '01.12.2026 18:05;KIWI Grünerløkka;Pant;1;3,00\r\n' +
      '03.12.2026;REMA 1000 Torshov;Bananer;0,85;21,20\r\n' +
      'riga rotta;;;;\r\n'
    const { rows, skipped } = readImportFile(csv, 'trumf.csv')
    expect(rows).toHaveLength(4)
    expect(skipped).toBe(1)
    const rec = groupReceipts(rows)
    expect(rec.map((r) => [r.chainId, r.date, r.total, r.lines.length])).toEqual([
      ['kiwi', '2026-12-01', 98.7, 3],
      ['rema', '2026-12-03', 21.2, 1],
    ])
    const p = toParsed(rec[0])
    expect(p.lines.map((l) => l.kind)).toEqual(['item', 'item', 'pant'])
    expect(p.spend).toBe(95.7)
    expect(p.totalMatches).toBe(true)
  })

  it('JSON annidato con righe dentro ogni scontrino', () => {
    const json = JSON.stringify({ kvitteringer: [
      { kvitteringsnummer: 'A1', tidspunkt: '2026-11-20T17:00:00', butikk: 'Coop Extra Storo', varelinjer: [
        { varenavn: 'Ris 1kg', beløp: 24.9 }, { varenavn: 'Rabatt', beløp: -5 },
      ] },
    ] })
    const rec = groupReceipts(readImportFile(json, 'coop.json').rows)
    expect(rec).toHaveLength(1)
    expect(rec[0]).toMatchObject({ key: 'A1', chainId: 'coop-extra', date: '2026-11-20', time: '17:00', total: 19.9 })
    expect(toParsed(rec[0]).lines.map((l) => l.kind)).toEqual(['item', 'discount'])
  })

  it('errore chiaro se le colonne non si riconoscono', () => {
    expect(() => readImportFile('a;b\n1;2')).toThrow(/colonne/)
  })

  it('numeri e date', () => {
    expect(parseAmount('1 234,50')).toBe(1234.5)
    expect(parseAmount('kr 23.50')).toBe(23.5)
    expect(parseAmount('-12,90')).toBe(-12.9)
    expect(parseDate('1/12/26 9:05')).toEqual({ date: '2026-12-01', time: '09:05' })
    expect(parseDate('2026-12-01')).toEqual({ date: '2026-12-01', time: null })
  })
})
