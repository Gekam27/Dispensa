import { NavLink } from 'react-router-dom'

/** `icon` resta nel contratto dei moduli, ma la barra mostra solo le parole (stile washi). */
export interface Tab { path: string; label: string; icon?: string; order?: number }

export function TabBar({ tabs }: { tabs: Tab[] }) {
  return (
    <nav className="tabbar" aria-label="Sezioni">
      {tabs.map((t) => (
        <NavLink key={t.path} to={t.path} end={t.path === '/'} className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}>
          <span>{t.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
