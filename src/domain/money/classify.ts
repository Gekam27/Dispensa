// Categoria di un pagamento: prima le tue regole (imparate dalle correzioni), poi quelle di base.
import type { MerchantRule, Payment, SpendCategory } from '../../data/types'
import { hasPhrase, normalizeMerchant } from './merchant'
import { BUILTIN_RULES } from './merchantRules'

export interface Classification {
  category: SpendCategory | null
  chainId: string | null
  source: 'payment' | 'user' | 'builtin' | null
}

type Rule = Pick<MerchantRule, 'merchant_key' | 'category' | 'chain_id'>

/** Regola dell'utente per un esercente: stessa chiave, altrimenti la più lunga che ne è l'inizio (stesse prime parole). */
export function findUserRule(key: string, rules: Rule[]): Rule | undefined {
  if (!key) return undefined
  const exact = rules.find((r) => r.merchant_key === key)
  if (exact) return exact
  return rules
    .filter((r) => r.merchant_key && key.startsWith(r.merchant_key + ' '))
    .sort((a, b) => b.merchant_key.length - a.merchant_key.length)[0]
}

/** Regola di base: vince la frase più lunga (es. "coop extra" su "coop", "obs bygg" su "obs"). */
export function findBuiltin(key: string) {
  let best: { category: SpendCategory; chain?: string; len: number } | undefined
  for (const r of BUILTIN_RULES) {
    for (const p of r.phrases) {
      if (p.length > (best?.len ?? 0) && hasPhrase(key, p)) best = { category: r.category, chain: r.chain, len: p.length }
    }
  }
  return best
}

export function classifyMerchant(merchant: string, rules: Rule[]): Classification {
  const key = normalizeMerchant(merchant)
  const user = findUserRule(key, rules)
  const builtin = findBuiltin(key)
  if (user) return { category: user.category, chainId: user.chain_id ?? builtin?.chain ?? null, source: 'user' }
  if (builtin) return { category: builtin.category, chainId: builtin.chain ?? null, source: 'builtin' }
  return { category: null, chainId: null, source: null }
}

/** Categoria e catena effettive di un pagamento: quello che hai scelto tu vince sempre. */
export function classifyPayment(p: Pick<Payment, 'merchant' | 'category' | 'chain_id'>, rules: Rule[]): Classification {
  const c = classifyMerchant(p.merchant, rules)
  if (p.category) return { category: p.category, chainId: p.chain_id ?? c.chainId, source: 'payment' }
  return { ...c, chainId: p.chain_id ?? c.chainId }
}

/** Regola da salvare quando correggi la categoria e scegli "anche le prossime volte". */
export function ruleFromCorrection(merchant: string, category: SpendCategory, chainId: string | null = null): Rule | null {
  const key = normalizeMerchant(merchant)
  return key ? { merchant_key: key, category, chain_id: chainId ?? findBuiltin(key)?.chain ?? null } : null
}
