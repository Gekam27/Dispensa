import type { AppModule } from './module'
import { cucinaModule } from '../modules/cucina'
import { dashboardModule } from '../modules/dashboard'
import { flatmatesModule } from '../modules/flatmates'
import { homeModule } from '../modules/home'
import { pricesModule } from '../modules/prices'
import { receiptsModule } from '../modules/receipts'
import { savingsModule } from '../modules/savings'
import { soldiModule, statsModule } from '../modules/soldi'

/** Registro dei moduli: per aggiungerne uno, importalo qui. */
export const MODULES: AppModule[] = [receiptsModule, pricesModule, dashboardModule, flatmatesModule, cucinaModule, homeModule, savingsModule, soldiModule, statsModule]
