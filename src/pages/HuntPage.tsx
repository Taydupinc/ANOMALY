import { useMemo, useState } from 'react'
import { ArrowRight, FlaskConical, MapPin, Play, SlidersHorizontal, Star, StopCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { db, defaultSettings, nowIso, uid } from '../db'
import { retailers, retailerById } from '../data/retailers'
import { useDbQuery } from '../hooks/useDbQuery'
import type { AppSettings, HuntSession, Product } from '../types'
import { EmptyState, Metric, PageHeading, SectionTitle } from '../components/Primitives'
import { money } from '../logic/calculations'
import { LocalPhoto } from '../components/LocalPhoto'
import { ProductDrawer } from '../components/ProductDrawer'
import { productLabel } from '../logic/products'

export function HuntPage() {
  const [retailerId, setRetailerId] = useState('lowes')
  const [locationId, setLocationId] = useState<string>('')
  const [watchFilters, setWatchFilters] = useState({ retailer: '', location: '', category: '', priority: '0', targetPrice: '' })
  const [selected, setSelected] = useState<Product>()
  const sessions = useDbQuery(() => db.huntSessions.orderBy('startedAt').reverse().toArray(), [], [])
  const active = sessions.find((session) => !session.endedAt)
  const locationRetailerId = active?.retailerId ?? retailerId
  const savedLocations = useDbQuery(() => db.storeLocations.toArray(), [], [])
  const locations = savedLocations.filter((location) => location.retailerId === locationRetailerId && location.active)
  const observations = useDbQuery(() => db.observations.toArray(), [], [])
  const queue = useDbQuery(() => db.researchQueue.filter((item) => !item.completedAt).toArray(), [], [])
  const research = useDbQuery(() => db.resaleResearch.toArray(), [], [])
  const products = useDbQuery(() => db.products.toArray(), [], [])
  const discoveries = useDbQuery(() => db.productDiscoveries.toArray(), [], [])
  const watchTargets = useDbQuery(() => db.watchTargets.orderBy('priority').reverse().toArray(), [], [])
  const settings = useDbQuery(() => db.settings.get('main'), [], defaultSettings) as AppSettings
  const localDay = (value: string | Date) => {
    const date = value instanceof Date ? value : new Date(value)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }
  const today = localDay(new Date())
  const todayObservations = observations.filter((item) => localDay(item.timestamp) === today)
  const promising = todayObservations.filter((item) => item.scanPriorityScore >= 68)
  const potential = promising.reduce((sum, item) => {
    const resale = research.filter((r) => r.productId === item.productId).sort((a, b) => b.researchedAt.localeCompare(a.researchedAt))[0]
    const cost = item.posPrice ?? item.systemPrice ?? item.shelfPrice
    return sum + (resale?.conservativeLocalValue !== undefined && cost !== undefined ? Math.max(0, resale.conservativeLocalValue - cost) : 0)
  }, 0)
  const activeStats = useMemo(() => active ? observations.filter((item) => item.huntSessionId === active.id) : [], [active, observations])
  const categories = [...new Set(products.flatMap((product) => product.category ? [product.category] : []))].sort()
  const filteredWatchTargets = watchTargets.filter((watch) => {
    const product = products.find((item) => item.id === watch.productId)
    const sources = discoveries.filter((source) => source.productId === watch.productId)
    if (!product) return false
    if (watchFilters.retailer && !watch.preferredRetailerIds.includes(watchFilters.retailer) && !sources.some((source) => source.retailerId === watchFilters.retailer)) return false
    if (watchFilters.location && !watch.preferredStoreLocationIds.includes(watchFilters.location) && !sources.some((source) => source.storeLocationId === watchFilters.location)) return false
    if (watchFilters.category && product.category !== watchFilters.category) return false
    if (watch.priority < Number(watchFilters.priority)) return false
    if (watchFilters.targetPrice !== '' && (watch.targetAcquisitionPrice === undefined || watch.targetAcquisitionPrice > Number(watchFilters.targetPrice))) return false
    return true
  })

  async function toggleSession() {
    if (active) await db.huntSessions.update(active.id, { endedAt: nowIso() })
    else {
      const session: HuntSession = { id: uid(), retailerId, storeLocationId: locationId || undefined, startedAt: nowIso() }
      await db.huntSessions.add(session)
    }
  }

  function useCurrentHuntFilters() {
    setWatchFilters((current) => ({ ...current, retailer: active?.retailerId ?? retailerId, location: active?.storeLocationId ?? locationId }))
  }

  return <>
    <PageHeading eyebrow="FIELD DESK" title="Hunt Control" description="Run a focused store session. Every signal remains evidence-based." action={<Link className="primary-button desktop-action" to="/scanner">OPEN SCANNER <ArrowRight size={17} /></Link>} />
    <section className={`hunt-hero glass ${active ? 'active-session' : ''}`}>
      <div className="hunt-status"><span className="eyebrow">{active ? 'SESSION LIVE' : 'READY TO HUNT'}</span><h2>{active ? retailerById(active.retailerId)?.name : 'Choose your store'}</h2><p>{active ? `${activeStats.length} scans recorded in this session.` : 'Start the session before your first aisle scan.'}</p></div>
      {!active && <div className="hunt-selects"><label>RETAILER<select value={retailerId} onChange={(event) => { setRetailerId(event.target.value); setLocationId('') }}>{retailers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>LOCATION<select value={locationId} onChange={(event) => setLocationId(event.target.value)}><option value="">Unspecified location</option>{locations.map((item) => <option key={item.id} value={item.id}>{item.nickname} · {item.city}</option>)}</select></label></div>}
      {active && <div className="session-location"><MapPin size={18} /> {locations.find((item) => item.id === active.storeLocationId)?.nickname ?? 'Location not specified'}</div>}
      <button className={active ? 'danger-button' : 'start-button'} onClick={toggleSession}>{active ? <StopCircle /> : <Play fill="currentColor" />}{active ? 'END HUNT' : 'START HUNT'}</button>
    </section>
    <div className="metric-grid five">
      <Metric label="SCANS TODAY" value={todayObservations.length} note="local observations" />
      <Metric label="PROMISING" value={promising.length} note="priority 68+" tone="good" />
      <Metric label="RESEARCH QUEUE" value={queue.length} note="outside tasks" />
      <Metric label="EXTREME" value={todayObservations.filter((item) => typeof item.anomalyScore === 'number' && item.anomalyScore >= 50).length} note="recorded score 50+" tone="hot" />
      <Metric label="POTENTIAL" value={money(potential)} note="known conservative spread" />
    </div>
    <section className="glass watchlist-panel"><div className="watchlist-header"><div><span className="eyebrow">PREPARED AT HOME</span><h2>Watchlist / Hunt Targets</h2><p>Bring a specific acquisition plan into the aisle. Unknown targets stay unknown.</p></div><div><button className="secondary-button" onClick={useCurrentHuntFilters}><MapPin /> USE CURRENT HUNT</button><Link className="primary-button" to="/research/new"><Star /> ADD TARGET</Link></div></div><div className="watch-filters"><label>RETAILER<select value={watchFilters.retailer} onChange={(event) => setWatchFilters({ ...watchFilters, retailer: event.target.value, location: '' })}><option value="">All retailers</option>{retailers.map((retailer) => <option key={retailer.id} value={retailer.id}>{retailer.name}</option>)}</select></label><label>LOCATION<select value={watchFilters.location} onChange={(event) => setWatchFilters({ ...watchFilters, location: event.target.value })}><option value="">All locations</option>{savedLocations.filter((location) => !watchFilters.retailer || location.retailerId === watchFilters.retailer).map((location) => <option key={location.id} value={location.id}>{location.nickname} · {location.city}</option>)}</select></label><label>CATEGORY<select value={watchFilters.category} onChange={(event) => setWatchFilters({ ...watchFilters, category: event.target.value })}><option value="">All categories</option>{categories.map((category) => <option key={category}>{category}</option>)}</select></label><label>MIN PRIORITY<select value={watchFilters.priority} onChange={(event) => setWatchFilters({ ...watchFilters, priority: event.target.value })}><option value="0">Any priority</option><option value="50">50+</option><option value="75">75+</option><option value="90">90+</option></select></label><label>TARGET PRICE AT MOST<input type="number" min="0" value={watchFilters.targetPrice} onChange={(event) => setWatchFilters({ ...watchFilters, targetPrice: event.target.value })} placeholder="Any known target" /></label></div><div className="watch-card-grid">{filteredWatchTargets.map((watch) => { const product = products.find((item) => item.id === watch.productId)!; const source = discoveries.filter((item) => item.productId === product.id).sort((a, b) => b.discoveredAt.localeCompare(a.discoveredAt))[0]; const resale = research.filter((item) => item.productId === product.id).sort((a, b) => b.researchedAt.localeCompare(a.researchedAt))[0]; const preferred = watch.preferredRetailerIds.map((id) => retailerById(id)?.name ?? id); return <article className="watch-card" key={watch.id}><div className="watch-card-score"><span>WATCH TARGET</span><strong>· {watch.priority}</strong></div><LocalPhoto photoId={product.defaultPhotoId} alt={`${productLabel(product)} local watch photo`} /><h3>{productLabel(product)}</h3><p>{product.modelNumber || product.retailerSku || product.upc || 'IDENTIFIERS UNKNOWN'}</p><div className="watch-values"><div><span>NORMAL / REFERENCE</span><strong>{money(source?.referencePrice)}</strong></div><div><span>CONSERVATIVE RESALE</span><strong>{money(resale?.conservativeLocalValue)}</strong></div><div><span>TARGET ACQUISITION</span><strong>{watch.targetAcquisitionPrice === undefined ? 'UNKNOWN' : `≤ ${money(watch.targetAcquisitionPrice)}`}</strong></div></div><small>Preferred: {preferred.length ? preferred.join(' · ') : 'ANY RETAILER'}{watch.preferredStoreLocationIds.length ? ` · ${watch.preferredStoreLocationIds.length} saved location${watch.preferredStoreLocationIds.length === 1 ? '' : 's'}` : ''}</small><button className="secondary-button full" onClick={() => setSelected(product)}>OPEN TARGET INTELLIGENCE</button></article> })}{!filteredWatchTargets.length && <EmptyState icon={<SlidersHorizontal />} title={watchTargets.length ? 'No targets match these filters' : 'No watch targets yet'} body={watchTargets.length ? 'Widen the retailer, location, category, priority, or target-price filters.' : 'Research products at home and mark them Watchlist / Hunt Target.'} action={<Link className="secondary-button" to="/research/new">ADD / RESEARCH PRODUCT</Link>} />}</div></section>
    <div className="two-column">
      <section className="glass panel"><SectionTitle title="Today’s signals" meta="RECENT OBSERVATIONS" />{todayObservations.length ? <div className="signal-list">{todayObservations.slice(-5).reverse().map((item) => <Link key={item.id} to="/finds"><span className={`signal-dot ${item.scanPriorityScore >= 68 ? 'good' : ''}`} /><div><strong>{retailerById(item.retailerId)?.name ?? item.retailerId}</strong><small>{new Date(item.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · priority {item.scanPriorityScore}</small></div><ArrowRight size={17} /></Link>)}</div> : <EmptyState icon={<FlaskConical />} title="No scans yet" body="Your production database starts empty. Begin a hunt or scan an item." action={<Link className="secondary-button" to="/scanner">SCAN FIRST ITEM</Link>} />}</section>
      <section className="glass panel"><SectionTitle title="Research queue" meta={`${queue.length} OUTSTANDING TASKS`} action={<Link to="/finds" className="text-link">VIEW ALL</Link>} />{queue.length ? <div className="queue-preview">{queue.slice(0, 5).map((item) => <div key={item.id}><span>{item.task.replaceAll('-', ' ')}</span><small>Queued {new Date(item.createdAt).toLocaleDateString()}</small></div>)}</div> : <EmptyState title="Queue clear" body="Offline research actions will land here automatically." />}</section>
    </div>
    {selected && <ProductDrawer product={selected} settings={settings} onClose={() => setSelected(undefined)} />}
  </>
}
