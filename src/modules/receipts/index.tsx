import type { AppModule } from '../../app/module'
import { ImportPage, ReceiptDetail, ReceiptList, ScanPage } from './lazy'

// Modulo scontrini: foto → OCR (Tesseract.js) → parser per catena → correzione → salvataggio.
// La lista è lo storico per mese (dalla dashboard). Rotta riservata: scontrini/nuovo.
export const receiptsModule: AppModule = {
  id: 'receipts',
  routes: [
    { path: 'scontrini', element: <ReceiptList /> },
    { path: 'scontrini/nuovo', element: <ScanPage /> },
    { path: 'scontrini/importa', element: <ImportPage /> },
    { path: 'scontrini/:id', element: <ReceiptDetail /> },
  ],
  tab: { path: 'scontrini', label: 'Scontrini', icon: '🧾', order: 20 },
}
