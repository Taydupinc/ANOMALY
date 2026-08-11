import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { PwaUpdate } from './components/PwaUpdate'
import { SettingsDrawer } from './components/SettingsDrawer'
import { ensureDefaults } from './db'
const HuntPage = lazy(() => import('./pages/HuntPage').then((module) => ({ default: module.HuntPage })))
const ScannerPage = lazy(() => import('./pages/ScannerPage').then((module) => ({ default: module.ScannerPage })))
const FindsPage = lazy(() => import('./pages/FindsPage').then((module) => ({ default: module.FindsPage })))
const IntelligencePage = lazy(() => import('./pages/IntelligencePage').then((module) => ({ default: module.IntelligencePage })))
const ManualResearchPage = lazy(() => import('./pages/ManualResearchPage').then((module) => ({ default: module.ManualResearchPage })))

export default function App() {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const [databaseError, setDatabaseError] = useState(false)
  useEffect(() => { void ensureDefaults().then(() => setReady(true)).catch(() => setDatabaseError(true)) }, [])
  if (databaseError) return <div className="app-loading database-error"><span>!</span><strong>LOCAL DATABASE UNAVAILABLE</strong><small>Do not clear site data. Close other private tabs, check browser storage, then reopen ANOMALY.</small></div>
  if (!ready) return <div className="app-loading"><span>A</span><strong>ANOMALY</strong><small>OPENING LOCAL DATABASE</small></div>
  return <AppShell onSettings={() => setSettingsOpen(true)}>
    <Suspense fallback={<div className="route-loading" role="status">Opening local workspace…</div>}><Routes>
        <Route path="/" element={<HuntPage />} />
        <Route path="/scanner" element={<ScannerPage />} />
        <Route path="/finds" element={<FindsPage />} />
        <Route path="/intelligence" element={<IntelligencePage />} />
        <Route path="/research/new" element={<ManualResearchPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes></Suspense>
    {settingsOpen && <SettingsDrawer onClose={() => setSettingsOpen(false)} />}
    <PwaUpdate />
  </AppShell>
}
