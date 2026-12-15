import { describe, expect, it } from 'vitest'
import { memorySource } from '../data/memorySource'
import { demoSource } from '../data/demo'
import { backupRows, linesCsv, makeBackup, parseBackup } from './backup'

describe('backup', () => {
  it('esporta e ripristina tutto in un archivio vuoto', async () => {
    const from = await demoSource()
    const b = makeBackup(await from.exportAll())
    const parsed = parseBackup(JSON.stringify(b))
    expect(backupRows(parsed)).toBeGreaterThan(50)
    const to = memorySource()
    await to.importAll(parsed.tables)
    expect((await to.listReceipts()).length).toBe((await from.listReceipts()).length)
    expect((await to.listLineSpend()).length).toBe((await from.listLineSpend()).length)
    // ripristinare due volte non duplica
    await to.importAll(parsed.tables)
    expect((await to.listReceipts()).length).toBe((await from.listReceipts()).length)
  })

  it('rifiuta file che non sono un backup', () => {
    expect(() => parseBackup('ciao')).toThrow(/JSON/)
    expect(() => parseBackup('{"app":"altro"}')).toThrow(/non è un backup/)
    expect(() => parseBackup('{"app":"dispensa","version":1,"tables":{"utenti":[]}}')).toThrow(/sconosciuta/)
  })

  it('CSV con punto e virgola e virgola decimale', () => {
    const csv = linesCsv({
      receipts: [{ id: 'r', chain_id: 'kiwi', purchased_at: '2026-12-01T10:00:00Z' }],
      receipt_lines: [{ receipt_id: 'r', position: 0, raw_name: 'MELK; LETT', item_id: 'i', quantity: 1, line_total: 23.5, is_pant: false }],
    }, { chain: () => 'Kiwi', item: () => 'Latte' })
    expect(csv.split('\r\n')[1]).toBe('2026-12-01;Kiwi;"MELK; LETT";Latte;1;23,5;')
  })
})
