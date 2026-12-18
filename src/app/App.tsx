import { Suspense, useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Login } from '../auth/Login'
import { useSession } from '../auth/useSession'
import { Home } from '../pages/Home'
import { Settings } from '../pages/Settings'
import { getData } from '../data'
import { setValute } from '../domain/currency'
import { useValute } from '../ui/useValute'
import { TabBar, type Tab } from '../ui/TabBar'
import { MODULES } from './modules'

// HashRouter: GitHub Pages non sa riscrivere gli indirizzi, con # funziona ogni link.
const TABS: Tab[] = [
  { path: '/', label: 'Home', icon: '🏠', order: 10 },
  ...MODULES.flatMap((m) => (m.tab ? [{ ...m.tab, path: '/' + m.tab.path }] : [])),
  { path: '/impostazioni', label: 'Altro', icon: '⚙️', order: 90 },
].sort((a, b) => a.order - b.order)

export default function App() {
  const { ready, signedIn } = useSession()
  const valute = useValute()
  // Le valute scelte su un altro dispositivo: home_state vince sulla copia locale.
  useEffect(() => {
    if (!signedIn) return
    getData().then((ds) => ds.getHomeState()).then((h) => h.valute && setValute(h.valute), () => { /* offline: resta la copia locale */ })
  }, [signedIn])
  if (!ready) return null
  if (!signedIn) return <Login />
  return (
    <HashRouter>
      <div className="app">
        <main className="content" key={valute.spesa + valute.soldi}>
          <Suspense fallback={<section className="page"><p className="muted" aria-live="polite">Carico…</p></section>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/impostazioni" element={<Settings />} />
            {MODULES.flatMap((m) => m.routes.map((r) => <Route key={m.id + r.path} path={'/' + r.path} element={r.element} />))}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
        </main>
        <TabBar tabs={TABS} />
      </div>
    </HashRouter>
  )
}
