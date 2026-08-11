import { BarChart3, Crosshair, Menu, Plus, Radar, ScanLine, WifiOff } from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useOnline } from '../hooks/useOnline'

const nav = [
  { to: '/', label: 'HUNT', icon: Radar },
  { to: '/scanner', label: 'SCANNER', icon: ScanLine },
  { to: '/finds', label: 'FINDS', icon: Crosshair },
  { to: '/intelligence', label: 'INTELLIGENCE', icon: BarChart3 },
]

export function AppShell({ children, onSettings }: { children: ReactNode; onSettings: () => void }) {
  const online = useOnline()
  const location = useLocation()
  const title = nav.find((item) => item.to === location.pathname)?.label ?? 'ANOMALY'
  return <div className="app-shell">
    <aside className="side-rail">
      <div className="brand-mark" aria-label="ANOMALY home"><span>A</span><div>ANOMALY<small>LOCAL INTELLIGENCE</small></div></div>
      <Link className="add-research-button" to="/research/new"><Plus /> ADD / RESEARCH PRODUCT</Link>
      <nav aria-label="Primary navigation">
        {nav.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'}><Icon size={19} /> <span>{label}</span></NavLink>)}
      </nav>
      <div className={`connection ${online ? '' : 'offline'}`}>{online ? <><i /> ONLINE</> : <><WifiOff size={15} /> OFFLINE · LOCAL MODE</>}</div>
      <button className="rail-settings" onClick={onSettings}><Menu size={18} /> SETTINGS & DATA</button>
    </aside>
    <main className="main-stage">
      <header className="mobile-header"><div><span className="eyebrow">ANOMALY</span><strong>{location.pathname === '/research/new' ? 'RESEARCH' : title}</strong></div><div className="mobile-header-actions"><Link className="icon-button add-mobile" to="/research/new" aria-label="Add or research product"><Plus /></Link><button className="icon-button" onClick={onSettings} aria-label="Open settings"><Menu /></button></div></header>
      {!online && <div className="offline-banner"><WifiOff size={16} /> Offline. Scanning, saved data, photos and calculations remain available. Web research will be queued.</div>}
      <div className="page-wrap">{children}</div>
    </main>
    <nav className="bottom-nav" aria-label="Primary navigation">
      {nav.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'}><Icon /><span>{label}</span></NavLink>)}
    </nav>
  </div>
}
