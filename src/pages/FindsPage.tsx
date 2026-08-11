import { useMemo, useState } from 'react'
import { Check, ClipboardList, ExternalLink, PackageSearch, Plus, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import { db, defaultSettings, nowIso } from '../db'
import { retailerById } from '../data/retailers'
import { useDbQuery } from '../hooks/useDbQuery'
import { money, researchAge } from '../logic/calculations'
import type { AppSettings, Decision, Observation, Product } from '../types'
import { EmptyState, PageHeading } from '../components/Primitives'
import { ProductDrawer } from '../components/ProductDrawer'
import { LocalPhoto } from '../components/LocalPhoto'
import { productLabel } from '../logic/products'

const tabs: { label: string; decision?: Decision; queue?: boolean }[] = [
  { label: 'Research', decision: 'research', queue: true }, { label: 'Scan Store App', decision: 'scan-store-app' }, { label: 'Watch', decision: 'watch' }, { label: 'Buy Candidates', decision: 'buy-candidate' }, { label: 'Bought', decision: 'bought' }, { label: 'Listed', decision: 'listed' }, { label: 'Sold', decision: 'sold' }, { label: 'Passed', decision: 'pass' }, { label: 'Personal Deals', decision: 'personal-deal' },
]

export function FindsPage() {
  const [activeTab, setActiveTab] = useState('Research')
  const [selected, setSelected] = useState<{ product: Product; observation?: Observation }>()
  const observations = useDbQuery(() => db.observations.orderBy('timestamp').reverse().toArray(), [], [])
  const products = useDbQuery(() => db.products.toArray(), [], [])
  const queue = useDbQuery(() => db.researchQueue.filter((item) => !item.completedAt).toArray(), [], [])
  const research = useDbQuery(() => db.resaleResearch.toArray(), [], [])
  const settings = useDbQuery(() => db.settings.get('main'), [], defaultSettings) as AppSettings
  const discoveries = useDbQuery(() => db.productDiscoveries.toArray(), [], [])
  const watchTargets = useDbQuery(() => db.watchTargets.toArray(), [], [])
  const tab = tabs.find((item) => item.label === activeTab)!
  const filtered = observations.filter((item) => item.decision === tab.decision)
  const latestByProduct = useMemo(() => filtered.filter((item, index, rows) => rows.findIndex((other) => other.productId === item.productId) === index), [filtered])
  const manualLibrary = activeTab === 'Research' ? products.filter((product) => !observations.some((observation) => observation.productId === product.id)) : []

  async function markTask(id: string) { await db.researchQueue.update(id, { completedAt: nowIso() }) }
  async function changeDecision(observation: Observation, decision: Decision) {
    if (decision === 'pass') {
      const reason = window.prompt('Pass reason: low margin, weak resale, too large, stale comps, capital exposure, price changed, item unavailable, personal decision, or other')
      if (reason === null) return
      await db.observations.update(observation.id, { decision, passReason: reason.trim() || 'other' })
    } else await db.observations.update(observation.id, { decision })
  }

  return <>
    <PageHeading eyebrow="DECISION PIPELINE" title="Finds" description="Retain the wins, the passes, the prepared library, and the uncertainty. They all improve future judgment." action={<Link className="primary-button desktop-action" to="/research/new"><Plus /> ADD / RESEARCH PRODUCT</Link>} />
    <div className="tab-strip" role="tablist" aria-label="Find status">{tabs.map((item) => <button role="tab" aria-selected={activeTab === item.label} className={activeTab === item.label ? 'active' : ''} key={item.label} onClick={() => setActiveTab(item.label)}>{item.label}{item.queue && queue.length > 0 && <b>{queue.length}</b>}</button>)}</div>
    {activeTab === 'Research' && queue.length > 0 && <section className="glass research-queue"><div className="queue-heading"><ClipboardList /><div><span className="eyebrow">OFFLINE / LATER</span><h2>{queue.length} item{queue.length === 1 ? '' : 's'} need outside research</h2></div></div><div className="task-list">{queue.map((item) => { const product = products.find((p) => p.id === item.productId); return <div key={item.id}><button className="task-check" onClick={() => void markTask(item.id)} aria-label={`Complete ${item.task}`}><Check /></button><span><strong>{product ? productLabel(product) : 'Missing product'}</strong><small>{item.task.replaceAll('-', ' ')} · queued {new Date(item.createdAt).toLocaleDateString()}</small></span><button className="text-link" onClick={() => product && setSelected({ product })}><ExternalLink /> OPEN</button></div> })}</div></section>}
    <section className="find-grid">
      {manualLibrary.map((product) => { const source = discoveries.filter((item) => item.productId === product.id).sort((a, b) => b.discoveredAt.localeCompare(a.discoveredAt))[0]; const latestResearch = research.filter((item) => item.productId === product.id).sort((a, b) => b.researchedAt.localeCompare(a.researchedAt))[0]; const watch = watchTargets.find((item) => item.productId === product.id); return <article className="find-card glass library-card" key={product.id}><div className="find-card-top"><span className="status-tag research">research library</span>{watch && <span className="watch-badge"><Star /> TARGET {watch.priority}</span>}</div><LocalPhoto photoId={product.defaultPhotoId} alt={`${productLabel(product)} local item photo`} /><h3>{productLabel(product)}</h3><p>{product.upc ? `UPC ${product.upc}` : 'UPC UNKNOWN'}{product.modelNumber ? ` · ${product.modelNumber}` : ''}{product.retailerSku ? ` · SKU ${product.retailerSku}` : ''}</p><div className="find-values"><div><span>REFERENCE</span><strong>{money(source?.referencePrice)}</strong></div><div><span>LOCAL VALUE</span><strong>{money(latestResearch?.conservativeLocalValue)}</strong></div><div><span>RESEARCH</span><strong className={`age-${researchAge(latestResearch?.researchedAt).toLowerCase()}`}>{researchAge(latestResearch?.researchedAt)}</strong></div></div><button className="primary-button full" onClick={() => setSelected({ product })}>OPEN PRODUCT INTELLIGENCE</button></article> })}
      {latestByProduct.map((observation) => {
        const product = products.find((item) => item.id === observation.productId)
        if (!product) return null
        const latestResearch = research.filter((item) => item.productId === product.id).sort((a, b) => b.researchedAt.localeCompare(a.researchedAt))[0]
        const price = observation.posPrice ?? observation.systemPrice ?? observation.shelfPrice
        return <article className="find-card glass" key={observation.id}>
          <div className="find-card-top"><span className={`status-tag ${observation.decision}`}>{observation.decision.replaceAll('-', ' ')}</span><span>{retailerById(observation.retailerId)?.name}</span></div>
          <LocalPhoto photoId={observation.photoIds[0] ?? product.defaultPhotoId} alt={product.title ? `${product.title} local item photo` : 'Local item photo'} />
          <h3>{productLabel(product)}</h3><p>{product.upc ? `UPC ${product.upc}` : 'UPC UNKNOWN'}{product.modelNumber ? ` · ${product.modelNumber}` : ''}</p>
          <div className="find-values"><div><span>STORE PRICE</span><strong>{money(price)}</strong></div><div><span>LOCAL VALUE</span><strong>{money(latestResearch?.conservativeLocalValue)}</strong></div><div><span>RESEARCH</span><strong className={`age-${researchAge(latestResearch?.researchedAt).toLowerCase()}`}>{researchAge(latestResearch?.researchedAt)}</strong></div></div>
          <div className="find-score"><span>PRIORITY</span><strong>{observation.scanPriorityScore}</strong><i style={{ width: `${observation.scanPriorityScore}%` }} /></div>
          <button className="primary-button full" onClick={() => setSelected({ product, observation })}>OPEN INTELLIGENCE</button>
          <label>MOVE TO<select value={observation.decision} onChange={(e) => void changeDecision(observation, e.target.value as Decision)}>{tabs.filter((item) => item.decision).map((item) => <option key={item.decision} value={item.decision}>{item.label}</option>)}</select></label>
          {observation.decision === 'pass' && <small className="pass-reason">Pass reason: {observation.passReason || 'not recorded'}</small>}
        </article>
      })}
      {!latestByProduct.length && !manualLibrary.length && <EmptyState icon={<PackageSearch />} title={`No ${activeTab.toLowerCase()} finds`} body="This view starts empty and only shows records you create." action={activeTab === 'Research' ? <Link className="secondary-button" to="/research/new">ADD / RESEARCH PRODUCT</Link> : undefined} />}
    </section>
    {selected && <ProductDrawer product={selected.product} observation={selected.observation} settings={settings} onClose={() => setSelected(undefined)} />}
  </>
}
