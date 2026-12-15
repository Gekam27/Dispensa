import type { AppModule } from '../../app/module'
import { Placeholder } from '../../ui/Placeholder'
import { ReceiptList } from './ReceiptList'

// Modulo scontrini: foto → OCR (Tesseract.js) → parser per catena → correzione → salvataggio.
// Thread "Leggere scontrini con OCR gratuito". Rotta riservata: scontrini/nuovo.
export const receiptsModule: AppModule = {
  id: 'receipts',
  routes: [
    { path: 'scontrini', element: <ReceiptList /> },
    { path: 'scontrini/nuovo', element: <Placeholder title="Nuovo scontrino" text="Qui arriverà la scansione con la fotocamera." /> },
  ],
  tab: { path: 'scontrini', label: 'Scontrini', icon: '🧾', order: 20 },
}
