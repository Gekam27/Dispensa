import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { filterOptions, type PickOption } from './searchMatch'

interface Props<T extends PickOption> {
  options: T[]
  value: string
  onChange: (id: string) => void
  placeholder?: string
  label: string
  /** Righe in fondo alla lista (es. "+ Nuova voce"), ricevono il testo scritto. */
  footer?: (query: string, close: () => void) => ReactNode
}

/**
 * Scelta di una voce scrivendo: il campo filtra la lista mentre scrivi
 * e la lista resta scorribile sotto. Invio sceglie la prima.
 */
export function SearchPicker<T extends PickOption>({ options, value, onChange, placeholder, label, footer }: Props<T>) {
  const selected = options.find((o) => o.id === value)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const listId = useId()
  const input = useRef<HTMLInputElement>(null)
  const matches = useMemo(() => filterOptions(options, query), [options, query])

  function choose(o: T) {
    onChange(o.id)
    setQuery('')
    setOpen(false)
    input.current?.blur()
  }
  const close = () => { setQuery(''); setOpen(false) }

  return (
    <div className="picker" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) close() }}>
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        autoComplete="off"
        enterKeyHint="done"
        placeholder={selected ? `${selected.label}${selected.hint ? ` (${selected.hint})` : ''}` : placeholder}
        className={selected && !open ? 'picker-chosen' : undefined}
        value={open ? query : selected ? `${selected.label}${selected.hint ? ` (${selected.hint})` : ''}` : query}
        onFocus={() => { setOpen(true); setActive(0) }}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, matches.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
          else if (e.key === 'Escape') close()
          else if (e.key === 'Enter' && open) {
            e.preventDefault()
            if (matches[active]) choose(matches[active])
          }
        }}
      />
      {open && (
        <ul className="picker-list" id={listId} role="listbox" aria-label={label}>
          {matches.map((o, i) => (
            <li key={o.id} role="option" aria-selected={o.id === value}>
              <button
                type="button"
                tabIndex={-1}
                className={i === active ? 'active' : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(o)}
              >
                {o.label}{o.hint && <span className="muted"> ({o.hint})</span>}
              </button>
            </li>
          ))}
          {matches.length === 0 && <li className="muted small picker-empty">Nessuna voce con «{query}»</li>}
          {footer?.(query, close)}
        </ul>
      )}
    </div>
  )
}
