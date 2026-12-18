import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getData, type MoneyKind } from '../../data'
import type { NewMoneyCategory } from '../../data/source'
import { ICON_CHOICES, newCategoryId, resolveCategories, type MoneyCategory } from '../../domain/money/categories'
import { useAsync } from '../../ui/hooks'
import { invalidateDashboard } from '../dashboard/useDashboard'
import { MigrationNote } from './SoldiPage'
import './soldi.css'
import { CatIcon } from '../../ui/ink'
import { inkName } from '../../ui/inkMap'


const toRow = (c: MoneyCategory, patch: Partial<NewMoneyCategory> = {}): NewMoneyCategory => ({
  id: c.id, label: c.label, icon: c.icon, kind: c.kind, budget: c.id === 'spesa' ? null : c.budget, position: c.position, hidden: c.hidden, custom: c.custom, ...patch,
})

/** Soldi › Categorie: rinomina, nascondi, riordina, crea le tue (spese ed entrate). */
export function CategoriesPage() {
  const { data, reload, error } = useAsync(async () => {
    const ds = await getData()
    const settings = await ds.getSettings()
    try {
      return { cats: resolveCategories(await ds.listMoneyCategories(), settings), needsMigration: false }
    } catch {
      return { cats: resolveCategories([], settings), needsMigration: true }
    }
  }, [])
  const [err, setErr] = useState<string | null>(null)

  async function save(rows: NewMoneyCategory[]) {
    setErr(null)
    try {
      await (await getData()).saveMoneyCategories(rows)
      invalidateDashboard()
      reload()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  async function remove(c: MoneyCategory) {
    setErr(null)
    try {
      await (await getData()).deleteMoneyCategory(c.id)
      reload()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  /** Sposta su/giù: riscrive le posizioni di tutte le categorie di quel tipo. */
  function move(list: MoneyCategory[], i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= list.length) return
    const next = [...list]
    ;[next[i], next[j]] = [next[j], next[i]]
    save(next.map((c, k) => toRow(c, { position: (k + 1) * 10 + (c.kind === 'income' ? 1000 : 0) })))
  }

  return (
    <section className="page stack">
      <div className="row"><Link className="btn" to="/soldi" aria-label="Indietro">‹</Link><h1>Categorie</h1></div>
      {error && <p className="error" role="alert">{error.message}</p>}
      {data && (
        <>
          <MigrationNote show={data.needsMigration} />
          {(['expense', 'income'] as MoneyKind[]).map((kind) => {
            const list = data.cats.filter((c) => c.kind === kind)
            return (
              <section key={kind} className="card stack" aria-labelledby={`cat-${kind}`}>
                <h2 id={`cat-${kind}`}>{kind === 'expense' ? 'Spese' : 'Entrate'}</h2>
                <ul className="s-catlist">
                  {list.map((c, i) => (
                    <CategoryRow key={c.id} c={c} disabled={data.needsMigration}
                      onSave={(patch) => save([toRow(c, patch)])} onDelete={() => remove(c)}
                      onUp={i > 0 ? () => move(list, i, -1) : undefined} onDown={i < list.length - 1 ? () => move(list, i, 1) : undefined} />
                  ))}
                </ul>
                <NewCategory kind={kind} disabled={data.needsMigration} taken={data.cats.map((c) => c.id)}
                  position={(list.length + 1) * 10 + (kind === 'income' ? 1000 : 0)} onSave={(row) => save([row])} />
              </section>
            )
          })}
          <p className="muted small">Una categoria nascosta non compare più nelle scelte; i movimenti che ha già restano. Se elimini una categoria tua, i suoi movimenti vanno in «Altro».</p>
          {err && <p className="error" role="alert">{err}</p>}
        </>
      )}
    </section>
  )
}

function CategoryRow({ c, disabled, onSave, onDelete, onUp, onDown }: {
  c: MoneyCategory; disabled: boolean; onSave: (p: Partial<NewMoneyCategory>) => void; onDelete: () => void; onUp?: () => void; onDown?: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [label, setLabel] = useState(c.label)
  const [icon, setIcon] = useState(c.icon)
  const [confirm, setConfirm] = useState(false)
  const locked = c.id === 'altro' || c.id === 'spesa'
  if (editing) {
    return (
      <li className="s-catrow editing">
        <IconPicker value={icon} onChange={setIcon} />
        <label className="field">Nome
          <input value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} autoFocus />
        </label>
        <div className="s-actions">
          <button className="btn btn-primary" disabled={!label.trim()} onClick={() => { onSave({ label: label.trim(), icon }); setEditing(false) }}>Salva</button>
          <button className="btn" onClick={() => { setEditing(false); setLabel(c.label); setIcon(c.icon) }}>Annulla</button>
          {c.custom && (confirm
            ? <button className="btn btn-danger" onClick={onDelete}>Sì, elimina</button>
            : <button className="btn" onClick={() => setConfirm(true)}>Elimina</button>)}
        </div>
      </li>
    )
  }
  return (
    <li className={`s-catrow${c.hidden ? ' off' : ''}`}>
      <span className="s-ico" aria-hidden="true"><CatIcon icon={c.icon} label={c.label} /></span>
      <span className="grow">
        <b>{c.label}</b>
        <span className="muted small s-budget-hint">{c.hidden ? 'nascosta' : c.custom ? 'creata da te' : c.hint ?? ''}</span>
      </span>
      <span className="s-catbtns">
        <button className="s-iconbtn" aria-label={`Sposta su ${c.label}`} disabled={disabled || !onUp} onClick={onUp}>↑</button>
        <button className="s-iconbtn" aria-label={`Sposta giù ${c.label}`} disabled={disabled || !onDown} onClick={onDown}>↓</button>
        {!locked && (
          <button className="d-link" disabled={disabled} onClick={() => onSave({ hidden: !c.hidden })}>{c.hidden ? 'Mostra' : 'Nascondi'}</button>
        )}
        <button className="d-link" disabled={disabled} onClick={() => setEditing(true)}>Modifica</button>
      </span>
    </li>
  )
}

function IconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="s-icons" role="group" aria-label="Icona">
      {ICON_CHOICES.map((i) => (
        <button key={i} type="button" className="s-iconpick" aria-label={`Icona ${inkName(i)}`} aria-pressed={value === i} onClick={() => onChange(i)}><CatIcon icon={i} label="?" /></button>
      ))}
    </div>
  )
}

function NewCategory({ kind, disabled, taken, position, onSave }: { kind: MoneyKind; disabled: boolean; taken: string[]; position: number; onSave: (r: NewMoneyCategory) => void }) {
  const [open, setOpen] = useState(false)
  const [label, setLabel] = useState('')
  const [icon, setIcon] = useState(kind === 'income' ? '💼' : '📦')
  if (!open) return <button className="btn" disabled={disabled} onClick={() => setOpen(true)}>+ Nuova categoria di {kind === 'expense' ? 'spesa' : 'entrata'}</button>
  return (
    <div className="stack s-newcat">
      <label className="field">Nome
        <input value={label} maxLength={40} placeholder={kind === 'expense' ? 'es. Palestra, Gatto, Moto' : 'es. Ripetizioni'} onChange={(e) => setLabel(e.target.value)} autoFocus />
      </label>
      <IconPicker value={icon} onChange={setIcon} />
      <div className="s-actions">
        <button className="btn btn-primary" disabled={!label.trim()} onClick={() => {
          onSave({ id: newCategoryId(label, taken), label: label.trim(), icon, kind, budget: null, position, hidden: false, custom: true })
          setOpen(false); setLabel('')
        }}>Crea</button>
        <button className="btn" onClick={() => setOpen(false)}>Annulla</button>
      </div>
    </div>
  )
}
