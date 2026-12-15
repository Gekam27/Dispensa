import { getData, type Chain, type Item } from '../../data'
import { formatNOK } from '../../domain/money'
import { cheaperAlternatives } from '../../domain/prices/alternatives'
import { useAsync } from '../../ui/hooks'

const UNIT = { kg: 'kg', l: 'l', pz: 'pz' } as const

/** "Stessa voce, costa meno": altra marca (spesso del distributore) o altra catena. */
export function Alternatives({ items, chainById }: { items: Map<string, Item>; chainById: Map<string, Chain> }) {
  const { data } = useAsync(async () => {
    const ds = await getData()
    const [mine, productPrices, products, chains, loyalty] = await Promise.all([
      ds.listCurrentPrices(), ds.listProductPrices(), ds.listProducts(), ds.listChains(), ds.listLoyalty(),
    ])
    return cheaperAlternatives(mine, productPrices, products, chains, loyalty)
  }, [])
  if (!data?.length) return null
  return (
    <div className="card stack">
      <h2>Alternative più economiche</h2>
      <p className="muted small">Stessa voce, prodotto diverso: almeno il 10% in meno di quello che paghi di solito.</p>
      <ul className="list">
        {data.slice(0, 12).map((a) => {
          const item = items.get(a.itemId)
          const unit = item ? UNIT[item.unit] : 'pz'
          return (
            <li key={a.itemId} className="stack alt">
              <div className="row">
                <strong className="grow">{item?.name ?? 'Voce'}</strong>
                <span className="saving">−{a.savingPct}%</span>
              </div>
              <span className="small">
                {a.product.name}
                {a.product.is_store_brand && <span className="tag">marca del negozio</span>}
              </span>
              <span className="muted small">
                {formatNOK(a.unitPrice)}/{unit} da {chainById.get(a.chainId)?.name ?? a.chainId} · tu paghi {formatNOK(a.myUnitPrice)}/{unit} da{' '}
                {chainById.get(a.myChainId)?.name ?? a.myChainId}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
