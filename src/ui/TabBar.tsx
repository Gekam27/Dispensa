import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'

export interface Tab { path: string; label: string; icon: string }

const svg = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {children}
  </svg>
)

/** Icone disegnate per le schede note; le altre restano con l'emoji del modulo. */
const ICONS: Record<string, ReactNode> = {
  '/': svg(<><path d="M3.5 10.6 12 4l8.5 6.6" /><path d="M5.5 9.2V19a1 1 0 0 0 1 1H10v-5.2a2 2 0 0 1 4 0V20h3.5a1 1 0 0 0 1-1V9.2" /></>),
  '/scontrini': svg(<><path d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3z" /><path d="M9 8.5h6M9 12h6M9 15.5h3.5" /></>),
  '/prezzi': svg(<><path d="M3.8 12.6 11.4 5a2 2 0 0 1 1.4-.6H18a1.6 1.6 0 0 1 1.6 1.6v5.2a2 2 0 0 1-.6 1.4l-7.6 7.6a1.6 1.6 0 0 1-2.3 0l-5.3-5.3a1.6 1.6 0 0 1 0-2.3z" /><circle cx="15.6" cy="8.4" r="1.4" /></>),
  '/statistiche': svg(<><path d="M6 19.5v-6M12 19.5V5.5M18 19.5v-9.5" strokeWidth={2.6} /></>),
  '/soldi': svg(<><rect x="3.5" y="6" width="17" height="13" rx="2.5" /><path d="M3.5 10h17" /><path d="M15.5 14.5h2" /><path d="M6.5 6 15 3.6a1.5 1.5 0 0 1 1.9 1.1L17.2 6" /></>),
  '/impostazioni': svg(<g fill="currentColor" stroke="none"><circle cx="5.5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="18.5" cy="12" r="1.9" /></g>),
}

export function TabBar({ tabs }: { tabs: Tab[] }) {
  return (
    <nav className="tabbar" aria-label="Sezioni">
      {tabs.map((t) => (
        <NavLink key={t.path} to={t.path} end={t.path === '/'} className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}>
          <span aria-hidden="true" className="tab-icon">{ICONS[t.path] ?? t.icon}</span>
          <span>{t.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
