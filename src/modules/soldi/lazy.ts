// Pagine caricate solo quando servono.
import { lazy } from 'react'

export const SoldiPage = lazy(() => import('./SoldiPage').then((m) => ({ default: m.SoldiPage })))
export const Andamento = lazy(() => import('./Andamento').then((m) => ({ default: m.Andamento })))
export const AddPayment = lazy(() => import('./AddPayment').then((m) => ({ default: m.AddPayment })))
export const PaymentSetup = lazy(() => import('./PaymentSetup').then((m) => ({ default: m.PaymentSetup })))
