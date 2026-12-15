import type { Category, Chain } from './types'

// Stessi dati di supabase/migrations/0002_dati_iniziali.sql (per la modalità demo e i test).
const c = (id: string, name: string, color: string, loyalty_program: Chain['loyalty_program'], kassal_code: string | null, sort: number): Chain =>
  ({ id, name, color, loyalty_program, kassal_code, sort })

export const CHAINS: Chain[] = [
  c('rema', 'Rema 1000', '#0F3B8C', 'ae', 'REMA_1000', 10),
  c('kiwi', 'Kiwi', '#7AB929', 'trumf', 'KIWI', 20),
  c('bunnpris', 'Bunnpris', '#E30613', null, 'BUNNPRIS', 30),
  c('coop-extra', 'Coop Extra', '#F4C300', 'coop', 'COOP_EXTRA', 40),
  c('coop-prix', 'Coop Prix', '#E2001A', 'coop', 'COOP_PRIX', 50),
  c('coop-mega', 'Coop Mega', '#00387B', 'coop', 'COOP_MEGA', 60),
  c('obs', 'Obs', '#004A9F', 'coop', 'COOP_OBS', 70),
  c('coop-marked', 'Coop Marked', '#E2001A', 'coop', 'COOP_MARKED', 75),
  c('meny', 'Meny', '#C8102E', 'trumf', 'MENY_NO', 80),
  c('spar', 'Spar', '#00843D', 'trumf', 'SPAR_NO', 90),
  c('joker', 'Joker', '#F7A600', 'trumf', 'JOKER_NO', 100),
  c('oda', 'Oda', '#FF6D58', null, 'ODA_NO', 110),
  c('europris', 'Europris', '#00539F', null, 'EUROPRIS_NO', 120),
  c('normal', 'Normal', '#E4007C', null, null, 130),
  c('clas-ohlson', 'Clas Ohlson', '#005C9E', null, null, 140),
  c('biltema', 'Biltema', '#0060A9', null, null, 150),
  c('altro', 'Altro', '#64748B', null, null, 999),
]

export const CATEGORIES: Category[] = [
  ['carne', 'Carne'], ['pesce', 'Pesce'], ['latticini', 'Latticini e uova'], ['frutta-verdura', 'Frutta e verdura'],
  ['pane-cereali', 'Pane e cereali'], ['pasta-riso', 'Pasta, riso e legumi'], ['dispensa', 'Dispensa (olio, sughi, spezie)'],
  ['surgelati', 'Surgelati'], ['bevande', 'Bevande'], ['snack', 'Snack e dolci'], ['casa', 'Casa e pulizia'],
  ['igiene', 'Igiene personale'], ['elettronica', 'Elettronica e ferramenta'], ['altro', 'Altro'],
].map(([id, name], i) => ({ id, name, sort: id === 'altro' ? 999 : (i + 1) * 10 }))
