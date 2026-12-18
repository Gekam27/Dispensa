// Pagine caricate solo quando servono.
import { lazy } from 'react'

export const SoldiPage = lazy(() => import('./SoldiPage').then((m) => ({ default: m.SoldiPage })))
export const AddPayment = lazy(() => import('./AddPayment').then((m) => ({ default: m.AddPayment })))
export const PaymentSetup = lazy(() => import('./PaymentSetup').then((m) => ({ default: m.PaymentSetup })))
export const BudgetPage = lazy(() => import('./BudgetPage').then((m) => ({ default: m.BudgetPage })))
export const CategoriesPage = lazy(() => import('./CategoriesPage').then((m) => ({ default: m.CategoriesPage })))
export const RecurringPage = lazy(() => import('./RecurringPage').then((m) => ({ default: m.RecurringPage })))
export const CategoryPage = lazy(() => import('./CategoryPage').then((m) => ({ default: m.CategoryPage })))
export const StatsPage = lazy(() => import('./StatsPage').then((m) => ({ default: m.StatsPage })))
export const SpesaStats = lazy(() => import('./StatsPage').then((m) => ({ default: m.SpesaStats })))
