import { NavLink } from 'react-router-dom'

export interface Tab { path: string; label: string; icon: string }

export function TabBar({ tabs }: { tabs: Tab[] }) {
  return (
    <nav className="tabbar" aria-label="Sezioni">
      {tabs.map((t) => (
        <NavLink key={t.path} to={t.path} end={t.path === '/'} className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}>
          <span aria-hidden="true" className="tab-icon">{t.icon}</span>
          <span>{t.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
