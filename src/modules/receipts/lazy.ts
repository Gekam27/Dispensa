// Pagine caricate solo quando servono: l'app si apre più in fretta.
import { lazy } from 'react'

export const ReceiptList = lazy(() => import('./ReceiptList').then((m) => ({ default: m.ReceiptList })))
export const ScanPage = lazy(() => import('./ScanPage').then((m) => ({ default: m.ScanPage })))
export const ReceiptDetail = lazy(() => import('./ReceiptDetail').then((m) => ({ default: m.ReceiptDetail })))
