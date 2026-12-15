import type { AppModule } from '../../app/module'
import { ReceiptList, ScanPage } from './lazy'

// Modulo scontrini: foto → OCR (Tesseract.js) → parser per catena → correzione → salvataggio.
// La lista è lo storico per mese (dalla dashboard). Rotta riservata: scontrini/nuovo.
export const receiptsModule: AppModule = {
  id: 'receipts',
  routes: [
    { path: 'scontrini', element: <ReceiptList /> },
    { path: 'scontrini/nuovo', element: <ScanPage /> },
  ],
  tab: { path: 'scontrini', label: 'Scontrini', icon: '🧾', order: 20 },
}
