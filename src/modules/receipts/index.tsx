import type { AppModule } from '../../app/module'
import { ReceiptDetail } from './ReceiptDetail'
import { ReceiptList } from './ReceiptList'
import { ScanPage } from './ScanPage'

// Modulo scontrini: foto → OCR (Tesseract.js) → parser per catena → correzione → salvataggio.
// Thread "Leggere scontrini con OCR gratuito". Rotta riservata: scontrini/nuovo.
export const receiptsModule: AppModule = {
  id: 'receipts',
  routes: [
    { path: 'scontrini', element: <ReceiptList /> },
    { path: 'scontrini/nuovo', element: <ScanPage /> },
    { path: 'scontrini/:id', element: <ReceiptDetail /> },
  ],
  tab: { path: 'scontrini', label: 'Scontrini', icon: '🧾', order: 20 },
}
