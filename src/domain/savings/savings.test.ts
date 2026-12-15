import { describe, expect, it } from 'vitest'
import { analyzeDeal, priceRuns, type PricePoint } from './trueDeal'
import { detectSizeChange, shrinkReports } from './shrink'
import { checkReceipt, shelfPriceOn } from './checkout'
import { describeOpening, easter, isClosedDay, isOpenAt, nextOpening, norwegianHoliday, osloTime, parseSpan } from './openingHours'
import { sundayTax, type StoreInfo } from './sundayTax'
import type { PriceTable, TablePrice } from '../prices/baseline'

/** Una serie giornaliera: [[giorni, prezzo], ...] a partire da start. */
function series(start: string, parts: [number, number][]): PricePoint[] {
  const out: PricePoint[] = []
  let t = Date.parse(start)
  for (const [days, price] of parts) {
    for (let i = 0; i < days; i++) {
      out.push({ day: new Date(t).toISOString().slice(0, 10), price })
      t += 86_400_000
    }
  }
  return out
}

describe('Vero sconto?', () => {
  it('raggruppa i giorni con lo stesso prezzo', () => {
    const runs = priceRuns(series('2026-09-01', [[10, 30], [5, 25]]))
    expect(runs.map((r) => [r.price, r.days])).toEqual([[30, 10], [25, 5]])
  })

  it('smaschera il finto sconto: alzato e poi "scontato" al prezzo di sempre', () => {
    const a = analyzeDeal(series('2026-09-01', [[60, 39.9], [21, 49.9], [7, 39.9]]))!
    expect(a.verdict).toBe('finto')
    expect(a.usual).toBe(39.9)
    expect(a.hike?.price).toBe(49.9)
    expect(a.previous).toBe(49.9)
  })

  it('riconosce lo sconto vero', () => {
    const a = analyzeDeal(series('2026-09-01', [[30, 40], [10, 30], [30, 41], [20, 40], [5, 32]]))!
    expect(a.verdict).toBe('vero')
    expect(a.pctVsUsual).toBeLessThan(-15)
  })

  it('segnala il minimo di 90 giorni', () => {
    const a = analyzeDeal(series('2026-09-01', [[40, 40], [20, 35], [25, 40], [5, 34]]))!
    expect(a.verdict).toBe('minimo')
    expect(a.lowest).toBe(34)
  })

  it('segnala il rincaro', () => {
    const a = analyzeDeal(series('2026-09-01', [[80, 40], [5, 46]]))!
    expect(a.verdict).toBe('rincaro')
  })

  it('niente giudizio con poco storico', () => {
    expect(analyzeDeal(series('2026-12-01', [[5, 40]]))).toBeNull()
    expect(analyzeDeal(series('2026-11-01', [[30, 40]]))!.verdict).toBe('normale')
  })

  it('un calo dopo un rialzo vecchio non è un finto sconto', () => {
    const a = analyzeDeal(series('2026-09-01', [[20, 40], [10, 48], [50, 40], [5, 34]]))!
    expect(a.verdict).not.toBe('finto')
  })
})

describe('Confezioni rimpicciolite', () => {
  it('trova il calo di contenuto a prezzo uguale', () => {
    const [r] = shrinkReports([
      { product_id: 'p', old_size: 0.5, new_size: 0.45, unit: 'kg', price_before: 49.9, price_after: 49.9, detected_at: '2026-12-01' },
      { product_id: 'q', old_size: 1, new_size: 0.995, unit: 'kg', price_before: 20, price_after: 20, detected_at: '2026-12-01' },
    ])
    expect(r.productId).toBe('p')
    expect(r.sizeLossPct).toBe(10)
    expect(r.unitPriceRisePct).toBeCloseTo(11.11, 1)
    expect(r.hidden).toBe(true)
  })

  it('nel cron rileva solo cambi veri', () => {
    expect(detectSizeChange(0.5, 0.45)).toEqual({ old_size: 0.5, new_size: 0.45 })
    expect(detectSizeChange(0.5, 0.5)).toBeNull()
    expect(detectSizeChange(null, 0.5)).toBeNull()
  })
})

describe('Controllo cassa', () => {
  const receipt = { chain_id: 'rema', purchased_at: '2026-12-10T17:00:00Z' }
  const line = (id: string, position: number, raw_name: string, line_total: number, extra: object = {}) => ({
    id, position, raw_name, line_total, item_id: null, product_id: null, quantity: 1, unit_size: null, is_pant: false, ...extra,
  })
  const history = [
    { product_id: 'p1', chain_id: 'rema', day: '2026-12-08', price: 29.9 },
    { product_id: 'p1', chain_id: 'rema', day: '2026-11-01', price: 19.9 },
    { product_id: 'p2', chain_id: 'rema', day: '2026-12-09', price: 40 },
    { product_id: 'p3', chain_id: 'rema', day: '2026-12-09', price: 25 },
  ]
  const products = [
    { id: 'p1', item_id: 'pasta', unit_size: 1 },
    { id: 'p2', item_id: 'caffe', unit_size: 0.5 },
    { id: 'p3', item_id: 'caffe', unit_size: 0.25 },
  ]

  it('prende il prezzo a scaffale più recente prima dell\'acquisto', () => {
    expect(shelfPriceOn(history, 'p1', 'rema', '2026-12-10')?.price).toBe(29.9)
    expect(shelfPriceOn(history, 'p1', 'rema', '2026-11-30')).toBeNull()
  })

  it('trova la doppia battitura di fila, non quella stornata', () => {
    const issues = checkReceipt(receipt, [line('a', 0, 'MELK 1L', 21.9), line('b', 1, 'Melk 1L ', 21.9), line('c', 2, 'BRØD', 35)], [], [])
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ kind: 'doppia', lineIds: ['a', 'b'], excess: 21.9 })
    const voided = checkReceipt(receipt, [line('a', 0, 'MELK 1L', 21.9), line('b', 1, 'MELK 1L', 21.9), line('c', 2, 'MELK 1L', -21.9)], [], [])
    expect(voided).toHaveLength(0)
  })

  it('trova il prezzo sopra lo scaffale', () => {
    const issues = checkReceipt(receipt, [line('a', 0, 'SPAGHETTI', 69.8, { product_id: 'p1', item_id: 'pasta', quantity: 2, unit_size: 1 })], products, history)
    expect(issues[0]).toMatchObject({ kind: 'sovrapprezzo', expected: 59.8, excess: 10 })
    const fine = checkReceipt(receipt, [line('a', 0, 'SPAGHETTI', 29.9, { product_id: 'p1', quantity: 1 })], products, history)
    expect(fine).toHaveLength(0)
  })

  it('senza prodotto preciso confronta col formato più caro della voce', () => {
    // il caffè più caro costa 100 kr/kg: 0.5 kg pagati 70 kr sono troppi
    const issues = checkReceipt(receipt, [line('a', 0, 'KAFFE', 70, { item_id: 'caffe', unit_size: 0.5 })], products, history)
    expect(issues[0]).toMatchObject({ kind: 'sovrapprezzo-probabile', expected: 50, excess: 20 })
    expect(checkReceipt(receipt, [line('a', 0, 'KAFFE', 41, { item_id: 'caffe', unit_size: 0.5 })], products, history)).toHaveLength(0)
  })
})

describe('Orari e feste', () => {
  it('calcola Pasqua e i giorni rossi', () => {
    expect(easter(2026)).toBe('2026-04-05')
    expect(easter(2027)).toBe('2027-03-28')
    expect(norwegianHoliday('2026-05-17')).toMatch(/17 mai/)
    expect(norwegianHoliday('2026-05-14')).toBe('Ascensione')
    expect(norwegianHoliday('2026-12-15')).toBeNull()
    expect(isClosedDay('2026-12-13')).toBe(true) // domenica
    expect(isClosedDay('2026-12-14')).toBe(false)
  })

  it('legge gli orari', () => {
    expect(parseSpan('07:00-23:00')).toEqual([420, 1380])
    expect(parseSpan('7.00 – 21.00')).toEqual([420, 1260])
    expect(parseSpan('08:00-00:00')).toEqual([480, 1440])
    expect(parseSpan(null)).toBeNull()
    expect(parseSpan('Stengt')).toBeNull()
  })

  it('usa l\'ora di Oslo', () => {
    expect(osloTime(new Date('2026-12-13T21:30:00Z'))).toEqual({ day: '2026-12-13', minutes: 22 * 60 + 30 })
    expect(osloTime(new Date('2026-07-01T22:30:00Z'))).toEqual({ day: '2026-07-02', minutes: 30 })
  })

  it('trova la prossima apertura saltando domenica e feste', () => {
    const rema = { monday: '07:00-23:00', saturday: '08:00-22:00', sunday: null, friday: '07:00-23:00' }
    const sun = { day: '2026-12-13', minutes: 14 * 60 }
    expect(isOpenAt(rema, sun)).toBe(false)
    const o = nextOpening(rema, sun)!
    expect(o).toEqual({ day: '2026-12-14', opensAt: 420, closesAt: 1380 })
    expect(describeOpening(o, sun.day)).toBe('domani alle 07:00')
    // Venerdì santo 2027 (26 marzo) vale come domenica
    expect(nextOpening(rema, { day: '2027-03-26', minutes: 600 })!.day).toBe('2027-03-27')
  })
})

describe('Tassa della domenica', () => {
  const tp = (realPerUnit: number): TablePrice => ({ pricePerUnit: realPerUnit, realPerUnit, source: 'api', observedAt: '2026-12-10', stale: false, bonusPct: 0 })
  const prices: PriceTable = new Map([
    ['latte', new Map([['rema', tp(20)], ['bunnpris', tp(26)]])],
    ['pasta', new Map([['rema', tp(22)], ['bunnpris', tp(35)]])],
    ['riso', new Map([['rema', tp(30)]])],
  ])
  const stores: StoreInfo[] = [
    { id: '1', chain_id: 'rema', name: 'Rema 1000 Grünerløkka', address: null, opening_hours: { monday: '07:00-23:00', sunday: null } },
    { id: '2', chain_id: 'bunnpris', name: 'Bunnpris Torggata', address: null, opening_hours: { sunday: '10:00-22:00', monday: '07:00-23:00' } },
  ]
  const list = [{ itemId: 'latte', qty: 2 }, { itemId: 'pasta', qty: 1 }, { itemId: 'riso', qty: 1 }]

  it('di domenica calcola quanto costa comprare subito', () => {
    const t = sundayTax(list, prices, stores, { day: '2026-12-13', minutes: 15 * 60 })
    expect(t.closedDay).toBe(true)
    expect(t.bestNow?.store.name).toMatch(/Bunnpris/)
    expect(t.bestLater?.store.name).toMatch(/Rema/)
    expect(t.bestLater?.opening.day).toBe('2026-12-14')
    expect(t.items.map((i) => [i.itemId, i.premium])).toEqual([['pasta', 13], ['latte', 12]])
    expect(t.premium).toBe(25)
    expect(t.unmatched).toEqual(['riso'])
  })

  it('se il più conveniente è aperto, la tassa è zero', () => {
    const t = sundayTax(list, prices, stores, { day: '2026-12-14', minutes: 12 * 60 })
    expect(t.bestNow?.store.chain_id).toBe('rema')
    expect(t.premium).toBe(0)
  })
})

describe('Cron: storico e confezioni', async () => {
  const { historyRows, relevantPairs, sizeChangeRows } = await import('./syncHistory')
  const { toItemUnit } = await import('../prices/baseline')
  const { parseBulkHistory, parsePhysicalStore } = await import('../prices/kassalapp')
  const chains = [{ id: 'rema', kassal_code: 'REMA_1000' }, { id: 'kiwi', kassal_code: 'KIWI' }]

  it('legge price_history di prices-bulk e lo porta a prodotto e catena', () => {
    const hist = parseBulkHistory({
      ean: '701', price_history: [
        { price: '39.90', date: '2026-12-01', store: 'REMA_1000' },
        { price: 35, date: '2026-12-01T03:00:00Z', store: { code: 'REMA_1000' } },
        { price: 41, date: '2026-12-10', store: 'KIWI' },
        { price: 10, date: '2026-12-10', store: 'SCONOSCIUTO' },
      ],
    })
    expect(hist).toHaveLength(4)
    const rows = historyRows(hist, [{ id: 'p', ean: '701' }], chains, { firstRun: true })
    expect(rows).toEqual([
      { product_id: 'p', chain_id: 'rema', day: '2026-12-01', price: 35 },
      { product_id: 'p', chain_id: 'kiwi', day: '2026-12-10', price: 41 },
    ])
    // dopo il primo giro l'inizio della finestra non è un cambio di prezzo
    expect(historyRows(hist, [{ id: 'p', ean: '701' }], chains)).toHaveLength(0)
    expect(historyRows(hist, [{ id: 'p', ean: '701' }], chains, { fullFor: new Set(['p']) })).toHaveLength(2)
    expect(historyRows(hist, [{ id: 'p', ean: '701' }], chains, { firstRun: true, allowed: new Set(['p|kiwi']) })).toHaveLength(1)
  })

  it('salva solo i cambi di prezzo', () => {
    const hist = [['2026-12-01', 40], ['2026-12-02', 40], ['2026-12-03', 35], ['2026-12-04', 35], ['2026-12-05', 40]]
      .map(([day, price]) => ({ ean: '701', storeCode: 'KIWI', day: day as string, price: price as number }))
    expect(historyRows(hist, [{ id: 'p', ean: '701' }], chains).map((r) => [r.day, r.price])).toEqual([['2026-12-03', 35], ['2026-12-05', 40]])
  })

  it('segue i prodotti più convenienti per voce e catena, più quelli fissati o comprati', () => {
    const sp = (ean: string, price: number) => ({ ean, name: ean, storeCode: 'KIWI', price, unitPrice: null, weight: 1, weightUnit: 'kg', checkedAt: null })
    const products = ['a', 'b', 'c'].map((id, i) => ({ id, item_id: 'riso', ean: id, pinned: i === 2 }))
    const pairs = relevantPairs([{ id: 'riso', unit: 'kg' }], products, [sp('a', 30), sp('b', 20), sp('c', 50)], chains, new Set(), 1)
    expect([...pairs].sort()).toEqual(['b|kiwi', 'c|kiwi'])
  })

  it('trova la confezione rimpicciolita', () => {
    const sp = [{ ean: '701', name: 'Kaffe', storeCode: 'REMA_1000', price: 59.9, unitPrice: null, weight: 450, weightUnit: 'g', checkedAt: '2026-12-14' }]
    const hist = [{ ean: '701', storeCode: 'REMA_1000', day: '2026-09-20', price: 59.9 }]
    const rows = sizeChangeRows([{ id: 'p', ean: '701', unit_size: 0.5, unit: 'kg' }], sp, hist, toItemUnit, '2026-12-15')
    expect(rows).toEqual([{ product_id: 'p', old_size: 0.5, new_size: 0.45, unit: 'kg', price_before: 59.9, price_after: 59.9, detected_at: '2026-12-15' }])
  })

  it('legge un negozio fisico con orari', () => {
    const s = parsePhysicalStore({ id: 12, group: 'BUNNPRIS', name: 'Bunnpris Torggata', address: 'Torggata 1', position: { lat: 59.9, lng: 10.75 },
      openingHours: { monday: '07:00-23:00', sunday: '10:00-21:00', saturday: '' } })
    expect(s).toMatchObject({ id: '12', group: 'BUNNPRIS', lat: 59.9, openingHours: { monday: '07:00-23:00', sunday: '10:00-21:00', saturday: null } })
  })
})
