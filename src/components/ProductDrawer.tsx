import { useEffect, useMemo, useState } from 'react'
import { Check, ExternalLink, ImagePlus, Trash2, X } from 'lucide-react'
import { db, nowIso, uid } from '../db'
import { buildProfitScenario, money, researchAge } from '../logic/calculations'
import { openOrQueue, queueResearchTask, type SearchAction } from '../services/research'
import type { AppSettings, Liquidity, Observation, Product, ResaleResearch, SizeClass } from '../types'
import { LocalPhoto } from './LocalPhoto'
import { deletePhotoIfUnreferenced, preparePhoto } from '../services/photos'
import { mergeProducts, productLabel } from '../logic/products'
import { useDbQuery } from '../hooks/useDbQuery'
import { retailers } from '../data/retailers'

export function ProductDrawer({ product, observation, settings, onClose }: { product: Product; observation?: Observation; settings: AppSettings; onClose: () => void }) {
  const [tab, setTab] = useState<'research' | 'demand' | 'outcome' | 'personal'>('research')
  const [notice, setNotice] = useState('')
  const [research, setResearch] = useState<Partial<ResaleResearch>>({ confidence: 0, liquidity: 'low', expectedTimeToSale: '1-3 weeks' })
  const [productEdit, setProductEdit] = useState({ title: product.title ?? '', manufacturer: product.manufacturer ?? '', modelNumber: product.modelNumber ?? '', upc: product.upc ?? '', retailerSku: product.retailerSku ?? '', category: product.category ?? '', subcategory: product.subcategory ?? '', shippable: product.shippable === undefined ? 'unknown' : product.shippable ? 'yes' : 'no', sizeClass: product.sizeClass ?? 'unknown', notes: product.notes ?? '' })
  const [mergeTargetId, setMergeTargetId] = useState('')
  const allProducts = useDbQuery(() => db.products.toArray(), [], [])
  const allLocations = useDbQuery(() => db.storeLocations.toArray(), [], [])
  const [watch, setWatch] = useState({ enabled: false, target: '', maximum: '', profit: '', priority: '50', retailers: [] as string[], locations: [] as string[], notes: '' })
  const [demand, setDemand] = useState({ ask: '', channel: 'Facebook Marketplace', views: '', messages: '0', serious: '0', offers: '0', first: '', duration: '72', outcome: 'pending', notes: '' })
  const [purchaseId, setPurchaseId] = useState<string>()
  const [purchase, setPurchase] = useState({ acquisitionDate: new Date().toISOString().slice(0, 10), cost: String(observation?.posPrice ?? observation?.systemPrice ?? observation?.shelfPrice ?? ''), quantity: '1', transport: '0', listed: '', listing: '', channel: 'Facebook Marketplace', sold: '', final: '', fees: '0', shipping: '0', packaging: '0' })
  const [personal, setPersonal] = useState({ normal: String(observation?.shelfPrice ?? ''), acquisition: String(observation?.posPrice ?? observation?.systemPrice ?? ''), useful: false, notes: '' })
  const [currentPhotoId, setCurrentPhotoId] = useState(observation?.photoIds[0] ?? product.defaultPhotoId)

  useEffect(() => { void db.resaleResearch.where('productId').equals(product.id).reverse().sortBy('researchedAt').then((rows) => rows[0] && setResearch(rows[0])) }, [product.id])
  useEffect(() => {
    void db.purchases.where('productId').equals(product.id).toArray().then((rows) => {
      const existing = rows.filter((row) => !observation?.id || row.observationId === observation.id).sort((a, b) => b.acquisitionDate.localeCompare(a.acquisitionDate))[0]
      if (!existing) return
      setPurchaseId(existing.id)
      setPurchase({ acquisitionDate: existing.acquisitionDate.slice(0, 10), cost: String(existing.acquisitionCost), quantity: String(existing.quantity), transport: String(existing.transportCost ?? 0), listed: existing.listedAt?.slice(0, 10) ?? '', listing: String(existing.listingPrice ?? ''), channel: existing.saleChannel ?? 'Facebook Marketplace', sold: existing.soldAt?.slice(0, 10) ?? '', final: String(existing.finalSalePrice ?? ''), fees: String(existing.fees ?? 0), shipping: String(existing.shipping ?? 0), packaging: String(existing.packaging ?? 0) })
    })
  }, [product.id, observation?.id])
  useEffect(() => { void db.watchTargets.where('productId').equals(product.id).first().then((saved) => saved && setWatch({ enabled: true, target: String(saved.targetAcquisitionPrice ?? ''), maximum: String(saved.maximumAcquisitionPrice ?? ''), profit: String(saved.targetProfit ?? ''), priority: String(saved.priority), retailers: saved.preferredRetailerIds, locations: saved.preferredStoreLocationIds, notes: saved.notes ?? '' })) }, [product.id])
  const acquisition = purchase.cost === '' ? undefined : Number(purchase.cost)
  const expectedValue = research.expectedLocalValue ?? (research.conservativeLocalValue !== undefined && research.aggressiveLocalValue !== undefined ? (research.conservativeLocalValue + research.aggressiveLocalValue) / 2 : research.conservativeLocalValue)
  const scenarios = useMemo(() => {
    const build = (resaleValue?: number) => buildProfitScenario({ channel: purchase.channel.startsWith('eBay') ? 'ebay' : 'facebook', resaleValue, acquisitionCost: acquisition, fees: purchase.channel.startsWith('eBay') && resaleValue ? resaleValue * settings.ebayFeeRate / 100 : 0, shipping: purchase.channel.startsWith('eBay') ? settings.defaultShipping : 0, packaging: purchase.channel.startsWith('eBay') ? settings.defaultPackaging : 0, transport: Number(purchase.transport || 0) })
    return { Conservative: build(research.conservativeLocalValue), Expected: build(expectedValue), Aggressive: build(research.aggressiveLocalValue) }
  }, [purchase.channel, purchase.transport, acquisition, research.conservativeLocalValue, research.aggressiveLocalValue, expectedValue, settings])

  const number = (value: string) => value === '' ? undefined : Number(value)
  const setResearchNumber = (key: keyof ResaleResearch, value: string) => setResearch((current) => ({ ...current, [key]: number(value) }))

  async function launch(action: SearchAction) {
    const result = await openOrQueue(action, product, observation?.retailerId)
    setNotice(result === 'queued' ? 'Offline: task added to Research Queue.' : 'Opened in a new tab. Enter findings here manually.')
  }

  async function queueVerification(task: 'verify-system-price' | 'verify-pos-price') {
    await queueResearchTask(product.id, task, observation?.retailerId)
    setNotice(`${task === 'verify-pos-price' ? 'POS' : 'Store app / system'} verification added to the Research Queue.`)
  }

  async function saveResearch() {
    const numericFields = ['ebayMedianSold', 'ebayLowSold', 'ebayHighSold', 'ebaySoldExamples', 'ebayActiveListings', 'facebookTypicalAsk', 'facebookLocalLow', 'facebookLocalHigh', 'facebookComparableListings', 'staleListingCount', 'conservativeLocalValue', 'expectedLocalValue', 'aggressiveLocalValue'] as const
    if (numericFields.some((key) => research[key] !== undefined && (!Number.isFinite(research[key]) || research[key]! < 0))) return setNotice('Research values and sample counts must be valid values of zero or greater.')
    const countFields = ['ebaySoldExamples', 'ebayActiveListings', 'facebookComparableListings', 'staleListingCount'] as const
    if (countFields.some((key) => research[key] !== undefined && !Number.isInteger(research[key]))) return setNotice('Research sample and listing counts must be whole numbers.')
    if (!Number.isFinite(research.confidence) || (research.confidence ?? 0) < 0 || (research.confidence ?? 0) > 100) return setNotice('Research confidence must be between 0 and 100.')
    const record: ResaleResearch = {
      id: uid(), productId: product.id, researchedAt: nowIso(),
      ebayMedianSold: research.ebayMedianSold, ebayLowSold: research.ebayLowSold, ebayHighSold: research.ebayHighSold, ebaySoldExamples: research.ebaySoldExamples, ebayActiveListings: research.ebayActiveListings,
      facebookTypicalAsk: research.facebookTypicalAsk, facebookLocalLow: research.facebookLocalLow, facebookLocalHigh: research.facebookLocalHigh, facebookComparableListings: research.facebookComparableListings, staleListingCount: research.staleListingCount,
      conservativeLocalValue: research.conservativeLocalValue, aggressiveLocalValue: research.aggressiveLocalValue,
      expectedLocalValue: research.expectedLocalValue,
      confidence: research.confidence ?? 0, liquidity: research.liquidity ?? 'low', expectedTimeToSale: research.expectedTimeToSale ?? '1-3 weeks', notes: research.notes,
    }
    await db.resaleResearch.add(record); setResearch(record); setNotice('New research snapshot saved locally.')
  }

  async function saveProduct() {
    const upc = productEdit.upc.trim() || undefined
    if (upc) { const duplicate = await db.products.where('upc').equals(upc).first(); if (duplicate && duplicate.id !== product.id) return setNotice('That barcode belongs to another product. Use Duplicate Management to merge records.') }
    if (![productEdit.title, productEdit.manufacturer, productEdit.modelNumber, productEdit.retailerSku, upc, currentPhotoId, product.sourceReferences?.[0]].some(Boolean)) return setNotice('Keep at least one product identifier, source reference, or photo.')
    await db.products.update(product.id, { title: productEdit.title.trim() || undefined, manufacturer: productEdit.manufacturer.trim() || undefined, modelNumber: productEdit.modelNumber.trim() || undefined, upc, retailerSku: productEdit.retailerSku.trim() || undefined, category: productEdit.category.trim() || undefined, subcategory: productEdit.subcategory.trim() || undefined, shippable: productEdit.shippable === 'unknown' ? undefined : productEdit.shippable === 'yes', sizeClass: productEdit.sizeClass === 'unknown' ? undefined : productEdit.sizeClass as SizeClass, notes: productEdit.notes.trim() || undefined, updatedAt: nowIso() })
    setNotice('Product identity updated. Unselected fields remain UNKNOWN.')
  }

  async function mergeDuplicate() {
    if (!mergeTargetId) return setNotice('Choose the product record that should remain.')
    const target = allProducts.find((candidate) => candidate.id === mergeTargetId)
    if (!target || !window.confirm(`Merge ${productLabel(product)} into ${productLabel(target)}? All linked evidence will move to the record that remains.`)) return
    try { await mergeProducts(product.id, mergeTargetId); setNotice('Duplicate merged without deleting linked evidence.'); window.setTimeout(onClose, 400) } catch (error) { setNotice(error instanceof Error ? error.message : 'The duplicate could not be merged.') }
  }

  async function saveWatchTarget() {
    if (!watch.enabled) { const existing = await db.watchTargets.where('productId').equals(product.id).first(); if (existing && window.confirm('Remove this product from the watchlist?')) await db.watchTargets.delete(existing.id); return setNotice('Watch target removed.') }
    const values = [watch.target, watch.maximum, watch.profit].filter((value) => value !== '').map(Number)
    const priority = Number(watch.priority)
    if (values.some((value) => !Number.isFinite(value) || value < 0) || !Number.isFinite(priority) || priority < 0 || priority > 100) return setNotice('Watch prices must be non-negative and priority must be 0–100.')
    const existing = await db.watchTargets.where('productId').equals(product.id).first()
    await db.watchTargets.put({ id: existing?.id ?? uid(), productId: product.id, targetAcquisitionPrice: number(watch.target), maximumAcquisitionPrice: number(watch.maximum), targetProfit: number(watch.profit), preferredRetailerIds: watch.retailers, preferredStoreLocationIds: watch.locations, notes: watch.notes.trim() || undefined, priority, createdAt: existing?.createdAt ?? nowIso(), updatedAt: nowIso() })
    setNotice('Watchlist / Hunt Target saved locally.')
  }

  const toggleChoice = (values: string[], value: string) => values.includes(value) ? values.filter((item) => item !== value) : [...values, value]

  async function saveDemand() {
    const ask = Number(demand.ask); const views = number(demand.views); const messages = Number(demand.messages); const serious = Number(demand.serious); const offers = Number(demand.offers); const first = number(demand.first); const duration = Number(demand.duration)
    const values = [ask, messages, serious, offers, duration, ...(views === undefined ? [] : [views]), ...(first === undefined ? [] : [first])]
    if (demand.ask === '' || !demand.channel.trim() || !demand.outcome.trim() || values.some((value) => !Number.isFinite(value) || value < 0) || duration <= 0 || ![messages, serious, offers, ...(views === undefined ? [] : [views])].every(Number.isInteger)) return setNotice('Enter valid non-negative whole-number counts, a positive duration, channel, and outcome.')
    await db.demandTests.add({ id: uid(), productId: product.id, testDate: nowIso(), proposedAsk: ask, channel: demand.channel.trim(), views, messages, seriousBuyers: serious, offers, firstInquiryHours: first, durationHours: duration, outcome: demand.outcome.trim(), notes: demand.notes.trim() || undefined })
    setNotice('Demand test recorded. Only legitimate, policy-compliant activity should be entered.')
  }

  async function savePurchase() {
    const cost = Number(purchase.cost)
    const quantity = Number(purchase.quantity)
    const costs = [cost, Number(purchase.transport), Number(purchase.fees), Number(purchase.shipping), Number(purchase.packaging)]
    if (!purchase.acquisitionDate || !costs.every((value) => Number.isFinite(value) && value >= 0) || !Number.isInteger(quantity) || quantity < 1) return setNotice('Enter a valid acquisition date, non-negative costs, and whole-number quantity.')
    const soldAt = purchase.sold || undefined
    const final = number(purchase.final)
    if (final !== undefined && (!Number.isFinite(final) || final < 0)) return setNotice('Final sale price must be zero or greater.')
    const netProfit = final === undefined ? undefined : final - cost * quantity - Number(purchase.transport) - Number(purchase.fees) - Number(purchase.shipping) - Number(purchase.packaging)
    const daysToSale = soldAt && purchase.listed ? Math.max(0, Math.ceil((new Date(soldAt).getTime() - new Date(purchase.listed).getTime()) / 86_400_000)) : undefined
    const id = purchaseId ?? uid()
    await db.transaction('rw', db.purchases, db.observations, async () => {
      await db.purchases.put({ id, productId: product.id, observationId: observation?.id, storeLocationId: observation?.storeLocationId, acquisitionDate: purchase.acquisitionDate, acquisitionCost: cost, quantity, transportCost: number(purchase.transport), listedAt: purchase.listed || undefined, listingPrice: number(purchase.listing), saleChannel: purchase.channel, soldAt, finalSalePrice: final, fees: number(purchase.fees), shipping: number(purchase.shipping), packaging: number(purchase.packaging), netProfit, daysToSale })
      if (observation) await db.observations.update(observation.id, { decision: soldAt ? 'sold' : purchase.listed ? 'listed' : 'bought' })
    })
    setPurchaseId(id)
    setNotice('Purchase/outcome saved locally.')
  }

  async function savePersonalDeal() {
    if (!observation || personal.normal === '' || personal.acquisition === '') return setNotice('An observation plus known normal and acquisition prices are required.')
    const known = Number(personal.normal); const acquisitionPrice = Number(personal.acquisition)
    if (![known, acquisitionPrice].every((value) => Number.isFinite(value) && value >= 0)) return setNotice('Personal-use prices must be valid non-negative numbers.')
    await db.observations.update(observation.id, { personalKnownPrice: known, personalAcquisitionPrice: acquisitionPrice, personalUseful: personal.useful, decision: 'personal-deal', notes: [observation.notes, personal.notes].filter(Boolean).join(' ') || undefined })
    setNotice('Personal deal saved separately from resale scoring.')
  }

  async function replacePhoto(file?: File) {
    if (!file) return
    try {
      const next = await preparePhoto(file, product.id, observation?.id)
      await db.transaction('rw', db.photos, db.observations, db.products, async () => {
        await db.photos.add(next)
        if (observation) await db.observations.update(observation.id, { photoIds: [next.id] })
        await db.products.update(product.id, { defaultPhotoId: next.id, updatedAt: nowIso() })
      })
      const previous = currentPhotoId
      setCurrentPhotoId(next.id)
      if (previous) await deletePhotoIfUnreferenced(previous)
      setNotice('Local photo replaced and compressed.')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Photo could not be replaced.') }
  }

  async function deletePhoto() {
    if (!currentPhotoId || !window.confirm('Delete this local photo? This cannot be undone unless it exists in a backup.')) return
    const latestProduct = await db.products.get(product.id)
    await db.transaction('rw', db.observations, db.products, async () => {
      if (observation) await db.observations.update(observation.id, { photoIds: observation.photoIds.filter((id) => id !== currentPhotoId) })
      if (latestProduct?.defaultPhotoId === currentPhotoId) await db.products.update(product.id, { defaultPhotoId: undefined, updatedAt: nowIso() })
    })
    await deletePhotoIfUnreferenced(currentPhotoId)
    setCurrentPhotoId(undefined); setNotice('Local photo deleted.')
  }

  return <div className="drawer-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><aside className="product-drawer" role="dialog" aria-modal="true" aria-label={`Details for ${productLabel(product)}`}>
    <header><div><span className="eyebrow">PRODUCT INTELLIGENCE</span><h2>{productLabel(product)}</h2><p>{product.upc ? `UPC ${product.upc}` : 'UPC UNKNOWN'} {product.modelNumber ? `· ${product.modelNumber}` : ''}{product.retailerSku ? ` · SKU ${product.retailerSku}` : ''}</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X /></button></header>
    <div className="drawer-tabs"><button className={tab === 'research' ? 'active' : ''} onClick={() => setTab('research')}>RESEARCH</button><button className={tab === 'demand' ? 'active' : ''} onClick={() => setTab('demand')}>DEMAND TEST</button><button className={tab === 'outcome' ? 'active' : ''} onClick={() => setTab('outcome')}>PURCHASE / SALE</button><button className={tab === 'personal' ? 'active' : ''} onClick={() => setTab('personal')}>PERSONAL</button></div>
    <div className="drawer-content">
      <div className="drawer-photo-tools"><LocalPhoto photoId={currentPhotoId} alt="Local product photo" /><div><label className="secondary-button file-button"><ImagePlus /> {currentPhotoId ? 'REPLACE PHOTO' : 'ADD PHOTO'}<input type="file" accept="image/*" capture="environment" onChange={(e) => void replacePhoto(e.target.files?.[0])} /></label>{currentPhotoId && <button className="text-link photo-delete" onClick={deletePhoto}><Trash2 /> DELETE PHOTO</button>}</div></div>
      {tab === 'research' && <>
        <h3>Product identity</h3><div className="form-grid"><label>TITLE<input value={productEdit.title} onChange={(e) => setProductEdit({ ...productEdit, title: e.target.value })} placeholder="UNKNOWN" /></label><label>MANUFACTURER<input value={productEdit.manufacturer} onChange={(e) => setProductEdit({ ...productEdit, manufacturer: e.target.value })} placeholder="UNKNOWN" /></label><label>MODEL NUMBER<input value={productEdit.modelNumber} onChange={(e) => setProductEdit({ ...productEdit, modelNumber: e.target.value })} placeholder="UNKNOWN" /></label><label>UPC / BARCODE <span>OPTIONAL</span><input value={productEdit.upc} onChange={(e) => setProductEdit({ ...productEdit, upc: e.target.value })} placeholder="UNKNOWN" /></label><label>RETAILER SKU / ITEM NUMBER<input value={productEdit.retailerSku} onChange={(e) => setProductEdit({ ...productEdit, retailerSku: e.target.value })} placeholder="UNKNOWN" /></label><label>CATEGORY<input value={productEdit.category} onChange={(e) => setProductEdit({ ...productEdit, category: e.target.value })} placeholder="UNKNOWN" /></label><label>SUBCATEGORY<input value={productEdit.subcategory} onChange={(e) => setProductEdit({ ...productEdit, subcategory: e.target.value })} placeholder="UNKNOWN" /></label><label>SHIPPABLE<select value={productEdit.shippable} onChange={(e) => setProductEdit({ ...productEdit, shippable: e.target.value })}><option value="unknown">Unknown</option><option value="yes">Yes</option><option value="no">No</option></select></label><label>SIZE CLASS<select value={productEdit.sizeClass} onChange={(e) => setProductEdit({ ...productEdit, sizeClass: e.target.value })}><option value="unknown">Unknown</option><option value="small">Small</option><option value="car">Car</option><option value="large-car">Large car</option><option value="trailer">Trailer</option></select></label></div><label>PRODUCT NOTES<textarea value={productEdit.notes} onChange={(e) => setProductEdit({ ...productEdit, notes: e.target.value })} /></label><button className="secondary-button full identity-save" onClick={saveProduct}><Check /> SAVE PRODUCT IDENTITY</button>
        <div className="research-links">{([['web', 'Web Search'], ['model', 'Exact Model Search'], ['ebay', 'eBay Sold / Completed'], ['facebook', 'Facebook Marketplace'], ['retailer', 'Retailer Search'], ['site', 'Google Site Search']] as [SearchAction, string][]).map(([action, label]) => <button key={action} onClick={() => void launch(action)}><ExternalLink />{label}<small>INTERNET</small></button>)}<button onClick={() => void queueVerification('verify-system-price')}><Check />Verify app / system price<small>LOCAL TASK</small></button><button onClick={() => void queueVerification('verify-pos-price')}><Check />Verify POS price<small>LOCAL TASK</small></button></div>
        <div className="freshness-line"><span>RESEARCH AGE</span><b className={`age-${researchAge(research.researchedAt).toLowerCase()}`}>{researchAge(research.researchedAt)}</b></div>
        <h3>eBay sold evidence</h3><div className="form-grid three"><label>MEDIAN SOLD<input type="number" min="0" value={research.ebayMedianSold ?? ''} onChange={(e) => setResearchNumber('ebayMedianSold', e.target.value)} /></label><label>LOW SOLD<input type="number" min="0" value={research.ebayLowSold ?? ''} onChange={(e) => setResearchNumber('ebayLowSold', e.target.value)} /></label><label>HIGH SOLD<input type="number" min="0" value={research.ebayHighSold ?? ''} onChange={(e) => setResearchNumber('ebayHighSold', e.target.value)} /></label><label>SOLD EXAMPLES<input type="number" min="0" value={research.ebaySoldExamples ?? ''} onChange={(e) => setResearchNumber('ebaySoldExamples', e.target.value)} /></label><label>ACTIVE LISTINGS<input type="number" min="0" value={research.ebayActiveListings ?? ''} onChange={(e) => setResearchNumber('ebayActiveListings', e.target.value)} /></label></div>
        <h3>Facebook local evidence</h3><div className="form-grid three"><label>TYPICAL ASK<input type="number" min="0" value={research.facebookTypicalAsk ?? ''} onChange={(e) => setResearchNumber('facebookTypicalAsk', e.target.value)} /></label><label>LOCAL LOW<input type="number" min="0" value={research.facebookLocalLow ?? ''} onChange={(e) => setResearchNumber('facebookLocalLow', e.target.value)} /></label><label>LOCAL HIGH<input type="number" min="0" value={research.facebookLocalHigh ?? ''} onChange={(e) => setResearchNumber('facebookLocalHigh', e.target.value)} /></label><label>COMPARABLE LISTINGS<input type="number" min="0" value={research.facebookComparableListings ?? ''} onChange={(e) => setResearchNumber('facebookComparableListings', e.target.value)} /></label><label>STALE-LOOKING<input type="number" min="0" value={research.staleListingCount ?? ''} onChange={(e) => setResearchNumber('staleListingCount', e.target.value)} /></label></div>
        <h3>Conservative decision values</h3><div className="form-grid"><label>CONSERVATIVE LOCAL VALUE<input type="number" min="0" value={research.conservativeLocalValue ?? ''} onChange={(e) => setResearchNumber('conservativeLocalValue', e.target.value)} /></label><label>EXPECTED LOCAL VALUE<input type="number" min="0" value={research.expectedLocalValue ?? ''} onChange={(e) => setResearchNumber('expectedLocalValue', e.target.value)} /></label><label>AGGRESSIVE LOCAL VALUE<input type="number" min="0" value={research.aggressiveLocalValue ?? ''} onChange={(e) => setResearchNumber('aggressiveLocalValue', e.target.value)} /></label><label>CONFIDENCE · {research.confidence ?? 0}/100<input type="range" min="0" max="100" value={research.confidence ?? 0} onChange={(e) => setResearch({ ...research, confidence: Number(e.target.value) })} /></label><label>LIQUIDITY<select value={research.liquidity ?? 'low'} onChange={(e) => setResearch({ ...research, liquidity: e.target.value as Liquidity })}><option value="very-low">Very low</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="very-high">Very high</option></select></label><label>EXPECTED TIME TO SALE<select value={research.expectedTimeToSale ?? '1-3 weeks'} onChange={(e) => setResearch({ ...research, expectedTimeToSale: e.target.value as ResaleResearch['expectedTimeToSale'] })}><option>&lt;24h</option><option>1-3 days</option><option>4-7 days</option><option>1-3 weeks</option><option>3+ weeks</option></select></label></div>
        <label>NOTES<textarea value={research.notes ?? ''} onChange={(e) => setResearch({ ...research, notes: e.target.value })} /></label>
        <div className="scenario-preview scenario-cases">{Object.entries(scenarios).map(([label, scenario]) => <div key={label}><span>{label.toUpperCase()} CASE</span><strong>{money(scenario.netProfit)}</strong><small>{scenario.roi === undefined ? 'ROI UNKNOWN' : `${Math.round(scenario.roi)}% ROI`} · per item</small></div>)}<p>Facebook Marketplace remains the primary channel. eBay is a secondary option only when the product is known to be shippable and margin supports its added costs.</p></div>
        <button className="primary-button full" onClick={saveResearch}><Check /> SAVE RESEARCH</button>
        <div className={`watch-builder ${watch.enabled ? 'active' : ''}`}><label className="watch-toggle"><input type="checkbox" checked={watch.enabled} onChange={(event) => setWatch({ ...watch, enabled: event.target.checked })} /><span>WATCHLIST / HUNT TARGET</span></label>{watch.enabled && <><div className="form-grid"><label>TARGET ACQUISITION ≤<input type="number" min="0" value={watch.target} onChange={(event) => setWatch({ ...watch, target: event.target.value })} /></label><label>MAXIMUM ACQUISITION<input type="number" min="0" value={watch.maximum} onChange={(event) => setWatch({ ...watch, maximum: event.target.value })} /></label><label>TARGET PROFIT<input type="number" min="0" value={watch.profit} onChange={(event) => setWatch({ ...watch, profit: event.target.value })} /></label><label>PRIORITY · {watch.priority}<input type="range" min="0" max="100" value={watch.priority} onChange={(event) => setWatch({ ...watch, priority: event.target.value })} /></label></div><fieldset><legend>PREFERRED RETAILERS</legend><div className="choice-grid">{retailers.map((retailer) => <label key={retailer.id}><input type="checkbox" checked={watch.retailers.includes(retailer.id)} onChange={() => setWatch({ ...watch, retailers: toggleChoice(watch.retailers, retailer.id) })} /><span>{retailer.name}</span></label>)}</div></fieldset><fieldset><legend>PREFERRED SAVED LOCATIONS</legend><div className="choice-grid">{allLocations.map((location) => <label key={location.id}><input type="checkbox" checked={watch.locations.includes(location.id)} onChange={() => setWatch({ ...watch, locations: toggleChoice(watch.locations, location.id) })} /><span>{location.nickname} · {location.city}</span></label>)}</div></fieldset><label>WATCH NOTES<textarea value={watch.notes} onChange={(event) => setWatch({ ...watch, notes: event.target.value })} /></label></>}<button className="secondary-button full" onClick={() => void saveWatchTarget()}>{watch.enabled ? 'SAVE WATCH TARGET' : 'REMOVE FROM WATCHLIST'}</button></div>
        <div className="duplicate-manager"><h3>Duplicate management</h3><p>Choose the record that should remain. Observations, research, photos, demand tests, sales, source records, and watchlist preferences will be preserved.</p><label>MERGE THIS PRODUCT INTO<select value={mergeTargetId} onChange={(event) => setMergeTargetId(event.target.value)}><option value="">Choose another product</option>{allProducts.filter((candidate) => candidate.id !== product.id).map((candidate) => <option key={candidate.id} value={candidate.id}>{productLabel(candidate)}</option>)}</select></label><button className="danger-button full" onClick={() => void mergeDuplicate()}>MERGE DUPLICATE RECORDS</button></div>
      </>}
      {tab === 'demand' && <><div className="safety-note"><strong>LEGITIMATE DEMAND TESTING ONLY</strong><p>ANOMALY records market interest. Never claim possession or availability of inventory you do not own, and follow the platform’s rules and seller practices.</p></div><div className="form-grid"><label>PROPOSED ASK<input type="number" min="0" value={demand.ask} onChange={(e) => setDemand({ ...demand, ask: e.target.value })} /></label><label>CHANNEL<input value={demand.channel} onChange={(e) => setDemand({ ...demand, channel: e.target.value })} /></label><label>VIEWS <span>OPTIONAL</span><input type="number" min="0" value={demand.views} onChange={(e) => setDemand({ ...demand, views: e.target.value })} /></label><label>MESSAGES<input type="number" min="0" value={demand.messages} onChange={(e) => setDemand({ ...demand, messages: e.target.value })} /></label><label>SERIOUS BUYERS<input type="number" min="0" value={demand.serious} onChange={(e) => setDemand({ ...demand, serious: e.target.value })} /></label><label>OFFERS<input type="number" min="0" value={demand.offers} onChange={(e) => setDemand({ ...demand, offers: e.target.value })} /></label><label>FIRST INQUIRY HOURS<input type="number" min="0" value={demand.first} onChange={(e) => setDemand({ ...demand, first: e.target.value })} /></label><label>TEST DURATION HOURS<input type="number" min="1" value={demand.duration} onChange={(e) => setDemand({ ...demand, duration: e.target.value })} /></label><label>OUTCOME<input value={demand.outcome} onChange={(e) => setDemand({ ...demand, outcome: e.target.value })} /></label></div><label>NOTES<textarea value={demand.notes} onChange={(e) => setDemand({ ...demand, notes: e.target.value })} /></label><button className="primary-button full" onClick={saveDemand}>SAVE DEMAND TEST</button></>}
      {tab === 'outcome' && <><div className="form-grid"><label>ACQUISITION DATE<input type="date" value={purchase.acquisitionDate} onChange={(e) => setPurchase({ ...purchase, acquisitionDate: e.target.value })} /></label><label>ACQUISITION COST <span>PER UNIT</span><input type="number" min="0" value={purchase.cost} onChange={(e) => setPurchase({ ...purchase, cost: e.target.value })} /></label><label>QUANTITY<input type="number" min="1" step="1" value={purchase.quantity} onChange={(e) => setPurchase({ ...purchase, quantity: e.target.value })} /></label><label>TRANSPORT COST <span>TOTAL</span><input type="number" min="0" value={purchase.transport} onChange={(e) => setPurchase({ ...purchase, transport: e.target.value })} /></label><label>LISTED DATE<input type="date" value={purchase.listed} onChange={(e) => setPurchase({ ...purchase, listed: e.target.value })} /></label><label>LISTING PRICE<input type="number" min="0" value={purchase.listing} onChange={(e) => setPurchase({ ...purchase, listing: e.target.value })} /></label><label>CHANNEL<select value={purchase.channel} onChange={(e) => setPurchase({ ...purchase, channel: e.target.value })}><option>Facebook Marketplace</option><option>eBay</option><option>Other local</option></select></label><label>SALE DATE<input type="date" value={purchase.sold} onChange={(e) => setPurchase({ ...purchase, sold: e.target.value })} /></label><label>FINAL SALE PRICE <span>TOTAL</span><input type="number" min="0" value={purchase.final} onChange={(e) => setPurchase({ ...purchase, final: e.target.value })} /></label><label>FEES <span>TOTAL</span><input type="number" min="0" value={purchase.fees} onChange={(e) => setPurchase({ ...purchase, fees: e.target.value })} /></label><label>SHIPPING <span>TOTAL</span><input type="number" min="0" value={purchase.shipping} onChange={(e) => setPurchase({ ...purchase, shipping: e.target.value })} /></label><label>PACKAGING <span>TOTAL</span><input type="number" min="0" value={purchase.packaging} onChange={(e) => setPurchase({ ...purchase, packaging: e.target.value })} /></label></div><div className="scenario-preview"><div><span>CALCULATED NET PROFIT</span><strong>{purchase.final !== '' ? money(Number(purchase.final) - Number(purchase.cost) * Number(purchase.quantity) - Number(purchase.transport) - Number(purchase.fees) - Number(purchase.shipping) - Number(purchase.packaging)) : 'NOT SOLD'}</strong><small>Sale total minus all units and entered costs</small></div></div><button className="primary-button full" onClick={savePurchase}>{purchaseId ? 'UPDATE PURCHASE / SALE' : 'SAVE PURCHASE / SALE'}</button></>}
      {tab === 'personal' && <><div className="safety-note personal-note"><strong>PERSONAL USE · SEPARATE SCORE</strong><p>Usefulness and savings matter here. Resale margin is intentionally ignored.</p></div><div className="form-grid"><label>NORMAL KNOWN PRICE<input type="number" min="0" value={personal.normal} onChange={(e) => setPersonal({ ...personal, normal: e.target.value })} placeholder="UNKNOWN" /></label><label>ACQUISITION PRICE<input type="number" min="0" value={personal.acquisition} onChange={(e) => setPersonal({ ...personal, acquisition: e.target.value })} placeholder="UNKNOWN" /></label><label className="useful-check"><input type="checkbox" checked={personal.useful} onChange={(e) => setPersonal({ ...personal, useful: e.target.checked })} /><span>GENUINELY USEFUL TO ME</span></label></div><div className="scenario-preview"><div><span>PERSONAL SAVINGS</span><strong>{personal.normal !== '' && personal.acquisition !== '' ? money(Number(personal.normal) - Number(personal.acquisition)) : 'UNKNOWN'}</strong><small>{personal.normal !== '' && Number(personal.normal) > 0 && personal.acquisition !== '' ? `${Math.round(((Number(personal.normal) - Number(personal.acquisition)) / Number(personal.normal)) * 100)}% savings` : 'Needs two known prices'}</small></div></div><label>WHY IT IS USEFUL / NOTES<textarea value={personal.notes} onChange={(e) => setPersonal({ ...personal, notes: e.target.value })} /></label><button className="primary-button full" onClick={savePersonalDeal}>SAVE PERSONAL DEAL</button></>}
      {notice && <div className="status-message" role="status">{notice}</div>}
    </div>
  </aside></div>
}
