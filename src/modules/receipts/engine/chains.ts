// Come riconoscere la catena dall'intestazione dello scontrino. Gli id sono quelli della tabella chains
// (src/data/seed.ts): una catena, non la filiale.

export interface ChainRule {
  id: string
  /** Schemi cercati prima nelle prime righe, poi in tutto il testo. In ordine: i più specifici prima. */
  detect: RegExp[]
  /** Righe che sono sconti sull'articolo precedente. */
  discount: RegExp[]
  /** Righe di rumore tipiche della catena. */
  ignore: RegExp[]
  /** Pezzi da togliere dal nome (es. codici EAN in testa alle righe Coop). */
  stripName: RegExp[]
}

export const UNKNOWN_CHAIN = 'unknown'

const COMMON_DISCOUNT = [/\brabatt\b/i, /rabatt\s*$/i, /\bavslag\b/i, /\btilbud\b/i, /\bkampanje\b/i, /\b\d+\s?for\s?\d+\b/i]
const TRUMF_NOISE = [/\btrumf\b/i]
const COOP_NOISE = [/\bmedlemsnummer\b/i, /\bopptjent\b/i, /\bkjøpeutbytte\b/i]
const COOP_DISCOUNT = [/\bmedlems?\s?(rabatt|pris|bonus)\b/i, /\bcoop\s?medlem/i]
const EAN_PREFIX = [/^\d{4,13}\s+/]

const rule = (id: string, detect: RegExp[], extra: Partial<ChainRule> = {}): ChainRule =>
  ({ id, detect, discount: [], ignore: [], stripName: [], ...extra })

export const CHAIN_RULES: ChainRule[] = [
  rule('rema', [/\brema\s*1\s*0\s*0\s*0\b/i, /\brema\b/i], {
    discount: [/(?:Æ|\bAE)\s?-?\s?(?:rabatt|bonus)/i],
    ignore: [/(?:Æ|\bAE)\s?-?\s?medlem/i],
  }),
  rule('kiwi', [/\bkiwi\b/i], { discount: [/\bkiwi\s?pluss\b/i, /\bpluss\s?rabatt\b/i], ignore: TRUMF_NOISE }),
  rule('meny', [/\bmeny\b/i], { discount: [/\bkundeavis\b/i], ignore: TRUMF_NOISE }),
  rule('joker', [/\bjoker\b/i], { ignore: TRUMF_NOISE }),
  rule('spar', [/\b(eurospar|spar)\b(?!\s*\d)/i], { ignore: TRUMF_NOISE }),
  rule('coop-extra', [/\bcoop\s?extra\b/i, /^\s*extra\b/im], { discount: COOP_DISCOUNT, ignore: COOP_NOISE, stripName: EAN_PREFIX }),
  rule('coop-prix', [/\b(coop\s?)?prix\b/i], { discount: COOP_DISCOUNT, ignore: COOP_NOISE, stripName: EAN_PREFIX }),
  rule('coop-mega', [/\bcoop\s?mega\b/i], { discount: COOP_DISCOUNT, ignore: COOP_NOISE, stripName: EAN_PREFIX }),
  rule('coop-marked', [/\bcoop\s?marked\b/i], { discount: COOP_DISCOUNT, ignore: COOP_NOISE, stripName: EAN_PREFIX }),
  rule('obs', [/\b(coop\s?)?obs\b(?![\w.])/i], { discount: COOP_DISCOUNT, ignore: COOP_NOISE, stripName: EAN_PREFIX }),
  rule('bunnpris', [/\bbunn\s?pris\b/i]),
  rule('europris', [/\beuropris\b/i]),
  rule('normal', [/^\s*normal\b/im]),
  rule('clas-ohlson', [/\bclas\s?ohlson\b/i]),
  rule('biltema', [/\bbiltema\b/i]),
]

const UNKNOWN: ChainRule = rule(UNKNOWN_CHAIN, [])

export function chainRule(id: string | null | undefined): ChainRule {
  return CHAIN_RULES.find((c) => c.id === id) ?? { ...UNKNOWN, discount: /^coop/.test(id ?? '') || id === 'obs' ? COOP_DISCOUNT : [] }
}

export function discountPatterns(chain: ChainRule): RegExp[] {
  return [...COMMON_DISCOUNT, ...chain.discount]
}

/**
 * Catena dall'OCR. Guarda prima l'intestazione (le prime 12 righe), poi tutto. "Coop" da solo non basta:
 * Extra, Prix, Mega, Obs e Marked sono catene diverse nel database, quindi resta 'unknown' e l'utente sceglie.
 */
export function detectChain(text: string): string {
  const header = String(text).split(/\r?\n/).slice(0, 12).join('\n')
  for (const scope of [header, text]) {
    for (const c of CHAIN_RULES) if (c.detect.some((re) => re.test(scope))) return c.id
  }
  return UNKNOWN_CHAIN
}

/** "Coop" generico: è un Coop ma non si sa quale. Serve alla schermata per proporre solo le catene Coop. */
export const looksLikeCoop = (text: string) => /\bcoop\b/i.test(text)
