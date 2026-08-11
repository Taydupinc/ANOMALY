import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, Database, Download, MapPin, Plus, Trash2, Upload, X } from 'lucide-react'
import { db, databaseHealth, defaultSettings, nowIso, sanitizeSettings, uid } from '../db'
import { retailers } from '../data/retailers'
import { useDbQuery } from '../hooks/useDbQuery'
import { exportBackup, exportCsv, restoreBackup } from '../services/backup'
import type { AppSettings } from '../types'

export function SettingsDrawer({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState<AppSettings>(defaultSettings)
  const saved = useDbQuery(() => db.settings.get('main'), [], defaultSettings) as AppSettings
  const locations = useDbQuery(() => db.storeLocations.toArray(), [], [])
  const health = useDbQuery(async () => ({ ...(await databaseHealth()), ok: true }), [], { products: 0, observations: 0, photos: 0, queue: 0, photoBytes: 0, ok: false })
  const [retailerId, setRetailerId] = useState('lowes')
  const [newLocation, setNewLocation] = useState({ nickname: '', city: '', storeNumber: '', distance: '', notes: '' })
  const [notice, setNotice] = useState('')
  const restoreRef = useRef<HTMLInputElement>(null)
  useEffect(() => setSettings(saved), [saved])
  const update = (key: keyof AppSettings, value: number | string) => setSettings((current) => ({ ...current, [key]: value }))

  async function saveSettings() { const safe = sanitizeSettings(settings); await db.settings.put(safe); setSettings(safe); setNotice('Settings saved locally.') }
  async function addLocation() {
    if (!newLocation.nickname.trim() || !newLocation.city.trim()) return setNotice('Nickname and city are required.')
    if (locations.filter((item) => item.retailerId === retailerId).length >= 3) return setNotice('V1 allows a maximum of 3 saved locations per retailer.')
    const distanceMiles = newLocation.distance === '' ? undefined : Number(newLocation.distance)
    if (distanceMiles !== undefined && (!Number.isFinite(distanceMiles) || distanceMiles < 0)) return setNotice('Distance must be a valid non-negative number.')
    await db.storeLocations.add({ id: uid(), retailerId, nickname: newLocation.nickname.trim(), city: newLocation.city.trim(), storeNumber: newLocation.storeNumber.trim() || undefined, distanceMiles, notes: newLocation.notes.trim() || undefined, active: true })
    setNewLocation({ nickname: '', city: '', storeNumber: '', distance: '', notes: '' }); setNotice('Location saved.')
  }
  async function handleRestore(file?: File) {
    if (!file || !window.confirm('RESTORE WILL REPLACE every current ANOMALY record and local photo. Continue?')) return
    try { await restoreBackup(file); setNotice('Backup restored successfully.') } catch (error) { setNotice(error instanceof Error ? error.message : 'Restore failed.') }
    finally { if (restoreRef.current) restoreRef.current.value = '' }
  }
  async function loadDemo() {
    if (!window.confirm('Load a small, clearly labeled DEMO dataset? It will not replace existing data.')) return
    const stamp = nowIso(); const productId = uid(); const observationId = uid()
    await db.products.add({ id: productId, upc: `DEMO-${Date.now()}`, title: 'DEMO cordless tool kit', manufacturer: 'DEMO BRAND', modelNumber: 'DEMO-100', category: 'Tools', shippable: true, sizeClass: 'car', notes: 'DEMO DATA — not a real product or price.', createdAt: stamp, updatedAt: stamp })
    await db.observations.add({ id: observationId, productId, retailerId: 'lowes', timestamp: stamp, shelfPrice: 199, systemPrice: 79, condition: 'new', flags: { lastUnit: true, oldPackaging: false, clearanceTag: true, discontinuedSuspected: false, displayModel: false, absentOnlineSuspected: false, unusualShelfPlacement: false, seasonal: false, replacementModelSuspected: false }, photoIds: [], scanPriorityScore: 76, anomalyScore: 60, decision: 'research', notes: 'DEMO DATA — invented solely to explore the interface.' })
    setNotice('Demo data loaded and explicitly marked DEMO.')
  }
  async function resetDatabase() {
    if (!window.confirm('DELETE ALL LOCAL ANOMALY DATA AND PHOTOS? Export a backup first. This cannot be undone.')) return
    if (!window.confirm('Final confirmation: permanently erase the entire local database on this device?')) return
    await db.transaction('rw', db.tables, () => Promise.all(db.tables.map((table) => table.clear()))); await db.settings.put(defaultSettings); setNotice('Local database reset.')
  }

  return <div className="drawer-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><aside className="settings-drawer" role="dialog" aria-modal="true" aria-label="Settings and data">
    <header><div><span className="eyebrow">PRIVATE CONTROL PANEL</span><h2>Settings & Data</h2></div><button className="icon-button" onClick={onClose} aria-label="Close settings"><X /></button></header>
    <div className="settings-content">
      <section><h3>Purchase economics</h3><p>These are decision guardrails, not guarantees. You can edit every threshold.</p><div className="form-grid"><label>MAX NORMAL EXPOSURE<input type="number" min="0" value={settings.maxExposure} onChange={(e) => update('maxExposure', Number(e.target.value))} /></label><label>LOW-PRICE PROFIT TARGET<input type="number" min="0" value={settings.lowPriceProfitTarget} onChange={(e) => update('lowPriceProfitTarget', Number(e.target.value))} /></label><label>LOW-PRICE ROI TARGET %<input type="number" min="0" value={settings.lowPriceRoiTarget} onChange={(e) => update('lowPriceRoiTarget', Number(e.target.value))} /></label><label>HIGH-PRICE STARTS AT<input type="number" min="0" value={settings.highPriceThreshold} onChange={(e) => update('highPriceThreshold', Number(e.target.value))} /></label><label>HIGH-PRICE PROFIT TARGET<input type="number" min="0" value={settings.highPriceProfitTarget} onChange={(e) => update('highPriceProfitTarget', Number(e.target.value))} /></label><label>HEALTHY ROI %<input type="number" min="0" value={settings.healthyRoi} onChange={(e) => update('healthyRoi', Number(e.target.value))} /></label><label>SEARCH RADIUS MILES<input type="number" min="0" value={settings.searchRadiusMiles} onChange={(e) => update('searchRadiusMiles', Number(e.target.value))} /></label><label>DEFAULT TRANSPORT<select value={settings.transport} onChange={(e) => update('transport', e.target.value)}><option value="large-car">Large car</option><option value="small-trailer">Small trailer</option></select></label><label>EBAY FEE ESTIMATE %<input type="number" min="0" value={settings.ebayFeeRate} onChange={(e) => update('ebayFeeRate', Number(e.target.value))} /></label><label>DEFAULT EBAY SHIPPING<input type="number" min="0" value={settings.defaultShipping} onChange={(e) => update('defaultShipping', Number(e.target.value))} /></label><label>DEFAULT PACKAGING<input type="number" min="0" value={settings.defaultPackaging} onChange={(e) => update('defaultPackaging', Number(e.target.value))} /></label><label>MINIMUM STAT SAMPLES<input type="number" min="5" step="1" value={settings.minSamples} onChange={(e) => update('minSamples', Number(e.target.value))} /></label></div><button className="primary-button" onClick={saveSettings}><Check /> SAVE SETTINGS</button></section>
      <section><h3>Retailer locations</h3><p>Save up to 3 local stores for each retailer.</p><label>RETAILER<select value={retailerId} onChange={(e) => setRetailerId(e.target.value)}>{retailers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><div className="location-list">{locations.filter((item) => item.retailerId === retailerId).map((item) => <div key={item.id}><MapPin /><span><strong>{item.nickname}</strong><small>{item.city}{item.distanceMiles !== undefined ? ` · ${item.distanceMiles} miles` : ''}</small></span><label className="switch"><input type="checkbox" checked={item.active} onChange={(e) => void db.storeLocations.update(item.id, { active: e.target.checked })} /><i /></label><button className="icon-button" onClick={() => window.confirm(`Delete ${item.nickname}? Historical records will retain its ID.`) && void db.storeLocations.delete(item.id)}><Trash2 /></button></div>)}</div><div className="location-add"><div className="form-grid"><label>NICKNAME<input value={newLocation.nickname} onChange={(e) => setNewLocation({ ...newLocation, nickname: e.target.value })} placeholder="North store" /></label><label>CITY<input value={newLocation.city} onChange={(e) => setNewLocation({ ...newLocation, city: e.target.value })} /></label><label>STORE NUMBER <span>OPTIONAL</span><input value={newLocation.storeNumber} onChange={(e) => setNewLocation({ ...newLocation, storeNumber: e.target.value })} /></label><label>DISTANCE MILES <span>OPTIONAL</span><input type="number" min="0" value={newLocation.distance} onChange={(e) => setNewLocation({ ...newLocation, distance: e.target.value })} /></label></div><button className="secondary-button" onClick={addLocation}><Plus /> ADD LOCATION</button></div></section>
      <section><h3>Database health</h3><div className="health-grid"><div><Database /><strong>{health.ok ? 'HEALTHY' : 'CHECKING'}</strong><span>{health.ok ? 'IndexedDB is responding' : 'Verifying local storage'}</span></div><div><strong>{health.products}</strong><span>products</span></div><div><strong>{health.observations}</strong><span>observations</span></div><div><strong>{health.photos}</strong><span>photos</span></div><div><strong>{(health.photoBytes / 1024 / 1024).toFixed(1)} MB</strong><span>local photo storage</span></div></div></section>
      <section><h3>Backup & portability</h3><p>Backups include JSON data and local photo files. CSV is a flat observation export for spreadsheet analysis.</p><div className="button-stack"><button className="secondary-button" onClick={() => void exportBackup()}><Download /> EXPORT BACKUP (.ZIP)</button><button className="secondary-button" onClick={() => restoreRef.current?.click()}><Upload /> RESTORE BACKUP</button><input ref={restoreRef} hidden type="file" accept=".zip,application/zip" onChange={(e) => void handleRestore(e.target.files?.[0])} /><button className="secondary-button" onClick={() => void exportCsv()}><Download /> EXPORT OBSERVATIONS (.CSV)</button></div></section>
      <section className="danger-zone"><h3><AlertTriangle /> Data safety</h3><button className="secondary-button" onClick={loadDemo}>LOAD DEMO DATA</button><button className="danger-button" onClick={resetDatabase}><Trash2 /> RESET LOCAL DATABASE</button></section>
      {notice && <div className="status-message" role="status">{notice}</div>}
    </div>
  </aside></div>
}
