// Rigenera i prezzi base della repo (src/domain/prices/base/prezzi-base.md) da un file
// "Esporta prezzi" dell'app (o da un resoconto dei vecchi scontrini), togliendo tutto ciò che è personale:
// restano solo voce, catena, prezzo per kg/l/pz e mese. Niente nomi sugli scontrini, giorni, confezioni,
// note, negozi che non sono catene.
//
//   node --experimental-strip-types --no-warnings scripts/prezzi-base.ts prezzi-esportati.md [uscita.md]
//
// Sostituisce il file intero: il nuovo export deve contenere tutte le voci da tenere.
import { readFileSync, writeFileSync } from 'node:fs'
import { baseMarkdown, parseBasePrices } from '../src/domain/prices/basePrices.ts'

const [input, output = 'src/domain/prices/base/prezzi-base.md'] = process.argv.slice(2)
if (!input) {
  console.error('Uso: scripts/prezzi-base.ts <prezzi-esportati.md> [uscita.md]')
  process.exit(1)
}
const prices = parseBasePrices(readFileSync(input, 'utf8'))
writeFileSync(output, baseMarkdown(prices))
console.log(`${prices.length} prezzi base (voce + catena) scritti in ${output}`)
