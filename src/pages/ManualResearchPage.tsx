import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, ExternalLink, ImagePlus, Save, Star, Trash2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { db, defaultSettings, nowIso, uid } from '../db'
import { retailers } from '../data/retailers'
import { useDbQuery } from '../hooks/useDbQuery'
import { buildProfitScenario, money, pct } from '../logic/calculations'
import { productLabel } from '../logic/products'
import { deletePhotoIfUnreferenced, preparePhoto } from '../services/photos'
import { openOrQueue, type SearchAction } from '../services/research'
import type { AppSettings, Liquidity, ManualProductDraft, Product, ProductDiscovery, ResaleResearch, SizeClass, WatchTarget } from '../types'
import { LocalPhoto } from '../components/LocalPhoto'
import { PageHeading } from '../components/Primitives'

type FormState = {
  mode: 'quick' | 'full'
  title: string; manufacturer: string; modelNumber: string; upc: string; retailerSku: string; category: string; subcategory: string; sizeClass: SizeClass | 'unknown'; shippable: 'unknown' | 'yes' | 'no'; productNotes: string
  retailerId: string; locationId: string; sourceUrl: string; researchedDate: string; referencePrice: string; salePrice: string; sourceNotes: string
  ebayMedian: string; ebayLow: string; ebayHigh: string; ebaySold: string; ebayActive: string; facebookTypical: string; facebookLow: string; facebookHigh: string; facebookComparable: string
  conservative: string; expected: string; aggressive: string; confidence: string; liquidity: Liquidity; timeToSale: ResaleResearch['expectedTimeToSale']; researchNotes: string
  watchlisted: boolean; targetAcquisition: string; maximumAcquisition: string; targetProfit: string; preferredRetailers: string[]; preferredLocations: string[]; watchNotes: string; priority: string
}

const initialForm = (): FormState => ({
  mode: 'full', title: '', manufacturer: '', modelNumber: '', upc: '', retailerSku: '', category: '', subcategory: '', sizeClass: 'unknown', shippable: 'unknown', productNotes: '',
  retailerId: '', locationId: '', sourceUrl: '', researchedDate: new Date().toISOString().slice(0, 10), referencePrice: '', salePrice: '', sourceNotes: '',
  ebayMedian: '', ebayLow: '', ebayHigh: '', ebaySold: '', ebayActive: '', facebookTypical: '', facebookLow: '', facebookHigh: '', facebookComparable: '', conservative: '', expected: '', aggressive: '', confidence: '0', liquidity: 'low', timeToSale: '1-3 weeks', researchNotes: '',
  watchlisted: false, targetAcquisition: '', maximumAcquisition: '', targetProfit: '', preferredRetailers: [], preferredLocations: [], watchNotes: '', priority: '50',
})

const number = (value: string) => value === '' ? undefined : Number(value)
const dateIso = (value: string) => new Date(`${value}T12:00:00`).toISOString()
const validNonNegative = (value: string) => value === '' || (Number.isFinite(Number(value)) && Number(value) >= 0)
const toggle = (values: string[], value: string) => values.includes(value) ? values.filter((item) => item !== value) : [...values, value]

export function ManualResearchPage() {
  const navigate = useNavigate()
  const [form, setForm] = useState<FormState>(initialForm)
  const [productId, setProductId] = useState<string>()
  const [sourceId, setSourceId] = useState<string>()
  const [researchId, setResearchId] = useState<string>()
  const [photoId, setPhotoId] = useState<string>()
  const [draftLoaded, setDraftLoaded] = useState(false)
  const [notice, setNotice] = useState('')
  const completedRef = useRef(false)
  const photoCaptureRef = useRef(false)
  const locations = useDbQuery(() => db.storeLocations.toArray(), [], [])
  const settings = useDbQuery(() => db.settings.get('main'), [], defaultSettings) as AppSettings

  useEffect(() => {
    void db.manualDrafts.get('research').then((draft) => {
      if (draft) {
        setForm({ ...initialForm(), ...(draft.payload as Partial<FormState>) })
        setProductId(draft.productId); setSourceId(draft.sourceId); setResearchId(draft.researchId); setPhotoId(draft.photoId)
      }
      setDraftLoaded(true)
    })
  }, [])

  useEffect(() => {
    if (!draftLoaded || completedRef.current) return
    const timer = window.setTimeout(() => {
      if (completedRef.current || photoCaptureRef.current) return
      const draft: ManualProductDraft = { id: 'research', updatedAt: nowIso(), productId, sourceId, researchId, photoId, payload: form }
      void db.manualDrafts.put(draft).catch(() => setNotice('The local research draft could not be saved. Check available storage.'))
    }, 250)
    return () => window.clearTimeout(timer)
  }, [draftLoaded, form, productId, sourceId, researchId, photoId])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }))
  const sourceLocations = form.retailerId ? locations.filter((location) => location.retailerId === form.retailerId && location.active) : []
  const acquisition = number(form.targetAcquisition) ?? number(form.salePrice) ?? number(form.referencePrice)
  const scenarioValues = { Conservative: number(form.conservative), Expected: number(form.expected), Aggressive: number(form.aggressive) }
  const scenarios = useMemo(() => Object.fromEntries(Object.entries(scenarioValues).map(([label, resaleValue]) => [label, buildProfitScenario({ channel: 'facebook', resaleValue, acquisitionCost: acquisition, fees: 0, shipping: 0, packaging: 0, transport: 0 })])), [form.conservative, form.expected, form.aggressive, acquisition]) as Record<string, ReturnType<typeof buildProfitScenario>>

  function identityIsUsable() {
    return Boolean(form.upc.trim() || form.manufacturer.trim() || form.title.trim() || form.modelNumber.trim() || form.retailerSku.trim() || form.sourceUrl.trim() || photoId)
  }

  function validate(quick = false) {
    if (quick && (!form.title.trim() && !form.modelNumber.trim())) return 'Quick Product requires a title or model number.'
    if (quick && !form.retailerId) return 'Quick Product requires a retailer.'
    if (quick && form.referencePrice === '') return 'Quick Product requires a reference price.'
    if (!identityIsUsable()) return 'Enter at least one identity: brand, title, model, retailer SKU, barcode, source URL, or photo.'
    if (!form.researchedDate || Number.isNaN(new Date(`${form.researchedDate}T12:00:00`).getTime())) return 'Choose a valid research date.'
    const numeric = [form.referencePrice, form.salePrice, form.ebayMedian, form.ebayLow, form.ebayHigh, form.ebaySold, form.ebayActive, form.facebookTypical, form.facebookLow, form.facebookHigh, form.facebookComparable, form.conservative, form.expected, form.aggressive, form.targetAcquisition, form.maximumAcquisition, form.targetProfit]
    if (numeric.some((value) => !validNonNegative(value))) return 'Prices and research values must be valid values of zero or greater.'
    if ([form.ebaySold, form.ebayActive, form.facebookComparable].some((value) => value !== '' && !Number.isInteger(Number(value)))) return 'Listing and sold counts must be whole numbers.'
    const priority = Number(form.priority); const confidence = Number(form.confidence)
    if (!Number.isFinite(priority) || priority < 0 || priority > 100 || !Number.isFinite(confidence) || confidence < 0 || confidence > 100) return 'Priority and confidence must be between 0 and 100.'
    if (form.sourceUrl) { try { const parsed = new URL(form.sourceUrl); if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error() } catch { return 'Source URL must be a complete http:// or https:// address.' } }
  }

  async function persistIdentity() {
    const error = validate(form.mode === 'quick')
    if (error) throw new Error(error)
    const id = productId ?? uid()
    const existing = await db.products.get(id)
    const cleanUpc = form.upc.trim() || undefined
    if (cleanUpc) {
      const duplicate = await db.products.where('upc').equals(cleanUpc).first()
      if (duplicate && duplicate.id !== id) throw new Error('That barcode is already linked to another product. Use Duplicate Management instead.')
    }
    const references = [...new Set([...(existing?.sourceReferences ?? []), form.sourceUrl.trim() || undefined].filter((value): value is string => Boolean(value)))]
    const record: Product = {
      id, upc: cleanUpc, retailerSku: form.retailerSku.trim() || undefined, manufacturer: form.manufacturer.trim() || undefined, modelNumber: form.modelNumber.trim() || undefined, title: form.title.trim() || undefined, category: form.category.trim() || undefined, subcategory: form.subcategory.trim() || undefined,
      defaultPhotoId: photoId ?? existing?.defaultPhotoId, shippable: form.shippable === 'unknown' ? undefined : form.shippable === 'yes', sizeClass: form.sizeClass === 'unknown' ? undefined : form.sizeClass, notes: form.productNotes.trim() || undefined, sourceReferences: references.length ? references : undefined,
      alternateBarcodes: existing?.alternateBarcodes, alternateRetailerSkus: existing?.alternateRetailerSkus, createdAt: existing?.createdAt ?? nowIso(), updatedAt: nowIso(),
    }
    await db.products.put(record)
    if (!productId) setProductId(id)
    return record
  }

  async function saveAll() {
    try {
      completedRef.current = true
      const product = await persistIdentity()
      const nextSourceId = sourceId ?? uid()
      const nextResearchId = researchId ?? uid()
      const hasDiscovery = Boolean(form.retailerId || form.locationId || form.sourceUrl || form.referencePrice !== '' || form.salePrice !== '' || photoId || form.sourceNotes.trim())
      const hasResearch = Boolean([form.ebayMedian, form.ebayLow, form.ebayHigh, form.ebaySold, form.ebayActive, form.facebookTypical, form.facebookLow, form.facebookHigh, form.facebookComparable, form.conservative, form.expected, form.aggressive].some((value) => value !== '') || form.researchNotes.trim())
      await db.transaction('rw', db.productDiscoveries, db.resaleResearch, db.watchTargets, db.manualDrafts, async () => {
        if (hasDiscovery) {
          const source: ProductDiscovery = { id: nextSourceId, productId: product.id, retailerId: form.retailerId || undefined, storeLocationId: form.locationId || undefined, sourceUrl: form.sourceUrl.trim() || undefined, discoveredAt: dateIso(form.researchedDate), referencePrice: number(form.referencePrice), salePrice: number(form.salePrice), photoIds: photoId ? [photoId] : [], notes: form.sourceNotes.trim() || undefined }
          await db.productDiscoveries.put(source)
        }
        if (hasResearch) {
          const research: ResaleResearch = { id: nextResearchId, productId: product.id, researchedAt: dateIso(form.researchedDate), ebayMedianSold: number(form.ebayMedian), ebayLowSold: number(form.ebayLow), ebayHighSold: number(form.ebayHigh), ebaySoldExamples: number(form.ebaySold), ebayActiveListings: number(form.ebayActive), facebookTypicalAsk: number(form.facebookTypical), facebookLocalLow: number(form.facebookLow), facebookLocalHigh: number(form.facebookHigh), facebookComparableListings: number(form.facebookComparable), conservativeLocalValue: number(form.conservative), expectedLocalValue: number(form.expected), aggressiveLocalValue: number(form.aggressive), confidence: Number(form.confidence), liquidity: form.liquidity, expectedTimeToSale: form.timeToSale, notes: form.researchNotes.trim() || undefined }
          await db.resaleResearch.put(research)
        }
        if (form.watchlisted) {
          const existing = await db.watchTargets.where('productId').equals(product.id).first()
          const watch: WatchTarget = { id: existing?.id ?? uid(), productId: product.id, targetAcquisitionPrice: number(form.targetAcquisition), maximumAcquisitionPrice: number(form.maximumAcquisition), targetProfit: number(form.targetProfit), preferredRetailerIds: form.preferredRetailers, preferredStoreLocationIds: form.preferredLocations, notes: form.watchNotes.trim() || undefined, priority: Number(form.priority), createdAt: existing?.createdAt ?? nowIso(), updatedAt: nowIso() }
          await db.watchTargets.put(watch)
        }
        await db.manualDrafts.delete('research')
      })
      setSourceId(nextSourceId); setResearchId(nextResearchId)
      setNotice(`${productLabel(product)} saved to the local research library.`)
      window.setTimeout(() => navigate('/finds'), 450)
    } catch (error) {
      completedRef.current = false
      setNotice(error instanceof Error ? error.message : 'The product could not be saved.')
    }
  }

  async function capturePhoto(file?: File) {
    if (!file) return
    photoCaptureRef.current = true
    try {
      let product: Product
      if (identityIsUsable()) product = await persistIdentity()
      else {
        const id = productId ?? uid(); const stamp = nowIso()
        product = { id, createdAt: stamp, updatedAt: stamp }
        if (!productId) setProductId(id)
      }
      const photo = await preparePhoto(file, product.id)
      const previousPhotoId = photoId
      await db.transaction('rw', db.photos, db.products, db.manualDrafts, async () => {
        await db.photos.add(photo)
        await db.products.put({ ...product, defaultPhotoId: photo.id, updatedAt: nowIso() })
        const currentDraft = await db.manualDrafts.get('research')
        await db.manualDrafts.put({ ...(currentDraft ?? { id: 'research', payload: form }), id: 'research', updatedAt: nowIso(), productId: product.id, sourceId, researchId, photoId: photo.id, payload: form })
      })
      setPhotoId(photo.id)
      if (previousPhotoId) await deletePhotoIfUnreferenced(previousPhotoId)
      setNotice('Screenshot/photo compressed and stored locally.')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'The photo could not be saved.') }
    finally { photoCaptureRef.current = false }
  }

  async function launch(action: SearchAction) {
    try {
      const product = await persistIdentity()
      const result = await openOrQueue(action, product, form.retailerId || undefined)
      setNotice(result === 'queued' ? 'Offline: research task added to the queue.' : 'Search opened. Enter findings here manually.')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Search could not be prepared.') }
  }

  async function discard() {
    if (!window.confirm('Discard this form draft? Any product or photo already saved for offline research will remain in the library.')) return
    completedRef.current = true
    await db.manualDrafts.delete('research'); setForm(initialForm()); setProductId(undefined); setSourceId(undefined); setResearchId(undefined); setPhotoId(undefined); navigate('/')
  }

  return <>
    <PageHeading eyebrow="DESKTOP + MOBILE WORKBENCH" title="Add / Research Product" description="Build the local product and resale library before entering a store. Barcode remains optional and can be linked later." action={<Link to="/" className="secondary-button"><ArrowLeft /> BACK TO HUNT</Link>} />
    <div className="research-mode-switch" role="group" aria-label="Research entry mode"><button className={form.mode === 'full' ? 'active' : ''} onClick={() => set('mode', 'full')}>FULL RESEARCH</button><button className={form.mode === 'quick' ? 'active' : ''} onClick={() => set('mode', 'quick')}>QUICK PRODUCT</button></div>
    {form.mode === 'quick' ? <section className="glass quick-product-card"><div><span className="eyebrow">MINIMUM CAPTURE</span><h2>Quick Product</h2><p>Only title or model, retailer, and reference price are required. Everything else remains UNKNOWN.</p></div><div className="form-grid"><label>PRODUCT TITLE <span>TITLE OR MODEL REQUIRED</span><input value={form.title} onChange={(event) => set('title', event.target.value)} placeholder="Unknown" /></label><label>MODEL NUMBER <span>TITLE OR MODEL REQUIRED</span><input value={form.modelNumber} onChange={(event) => set('modelNumber', event.target.value)} placeholder="Unknown" /></label><label>RETAILER<select value={form.retailerId} onChange={(event) => { set('retailerId', event.target.value); set('locationId', '') }}><option value="">Choose retailer</option>{retailers.map((retailer) => <option key={retailer.id} value={retailer.id}>{retailer.name}</option>)}</select></label><label>REFERENCE PRICE<input type="number" min="0" step="0.01" value={form.referencePrice} onChange={(event) => set('referencePrice', event.target.value)} placeholder="Required" /></label></div><label className="watch-toggle"><input type="checkbox" checked={form.watchlisted} onChange={(event) => set('watchlisted', event.target.checked)} /><span><Star /> ADD AS WATCHLIST / HUNT TARGET</span></label><button className="primary-button full" onClick={() => void saveAll()}><Save /> SAVE QUICK PRODUCT</button></section> :
    <div className="manual-workbench">
      <section className="glass workbench-column identity-column">
        <div className="workbench-heading"><span className="eyebrow">LEFT DESK</span><h2>Identity & source</h2><p>Add only evidence you know. No barcode is required.</p></div>
        <h3>Identity</h3><div className="form-grid"><label>PRODUCT TITLE<input value={form.title} onChange={(event) => set('title', event.target.value)} placeholder="UNKNOWN" /></label><label>BRAND / MANUFACTURER<input value={form.manufacturer} onChange={(event) => set('manufacturer', event.target.value)} placeholder="UNKNOWN" /></label><label>MODEL NUMBER<input value={form.modelNumber} onChange={(event) => set('modelNumber', event.target.value)} placeholder="UNKNOWN" /></label><label>UPC / BARCODE <span>OPTIONAL · ADD LATER</span><input inputMode="text" value={form.upc} onChange={(event) => set('upc', event.target.value)} placeholder="UNKNOWN" /></label><label>RETAILER SKU / ITEM NUMBER<input value={form.retailerSku} onChange={(event) => set('retailerSku', event.target.value)} placeholder="UNKNOWN" /></label><label>CATEGORY<input value={form.category} onChange={(event) => set('category', event.target.value)} placeholder="UNKNOWN" /></label><label>SUBCATEGORY<input value={form.subcategory} onChange={(event) => set('subcategory', event.target.value)} placeholder="UNKNOWN" /></label><label>SIZE / TRANSPORT CLASS<select value={form.sizeClass} onChange={(event) => set('sizeClass', event.target.value as FormState['sizeClass'])}><option value="unknown">Unknown</option><option value="small">Small</option><option value="car">Car</option><option value="large-car">Large car</option><option value="trailer">Trailer</option></select></label><label>SHIPPABLE<select value={form.shippable} onChange={(event) => set('shippable', event.target.value as FormState['shippable'])}><option value="unknown">Unknown</option><option value="yes">Yes</option><option value="no">No</option></select></label></div><label>PRODUCT NOTES<textarea value={form.productNotes} onChange={(event) => set('productNotes', event.target.value)} placeholder="Identity notes only" /></label>
        <h3>Source / discovery</h3><div className="form-grid"><label>DISCOVERED AT RETAILER<select value={form.retailerId} onChange={(event) => { set('retailerId', event.target.value); set('locationId', '') }}><option value="">Unknown / other source</option>{retailers.map((retailer) => <option key={retailer.id} value={retailer.id}>{retailer.name}</option>)}</select></label><label>STORE LOCATION <span>OPTIONAL</span><select value={form.locationId} onChange={(event) => set('locationId', event.target.value)}><option value="">Unspecified</option>{sourceLocations.map((location) => <option key={location.id} value={location.id}>{location.nickname} · {location.city}</option>)}</select></label><label>DATE RESEARCHED<input type="date" value={form.researchedDate} onChange={(event) => set('researchedDate', event.target.value)} /></label><label>CURRENT REFERENCE PRICE<input type="number" min="0" step="0.01" value={form.referencePrice} onChange={(event) => set('referencePrice', event.target.value)} placeholder="UNKNOWN" /></label><label>SALE / CLEARANCE PRICE<input type="number" min="0" step="0.01" value={form.salePrice} onChange={(event) => set('salePrice', event.target.value)} placeholder="UNKNOWN" /></label></div><label>SOURCE URL / REFERENCE<input type="url" value={form.sourceUrl} onChange={(event) => set('sourceUrl', event.target.value)} placeholder="https://…" /></label><label>SOURCE NOTES<textarea value={form.sourceNotes} onChange={(event) => set('sourceNotes', event.target.value)} /></label><div className="manual-photo"><LocalPhoto photoId={photoId} alt="Manual research screenshot or product photo" /><div className="manual-photo-actions"><label className="secondary-button file-button"><ImagePlus /> UPLOAD SCREENSHOT / PHOTO<input type="file" accept="image/*" onChange={(event) => void capturePhoto(event.target.files?.[0])} /></label><label className="secondary-button file-button"><ImagePlus /> TAKE PRODUCT PHOTO<input type="file" accept="image/*" capture="environment" onChange={(event) => void capturePhoto(event.target.files?.[0])} /></label></div></div>
      </section>
      <section className="glass workbench-column resale-column">
        <div className="workbench-heading"><span className="eyebrow">RIGHT DESK</span><h2>Resale intelligence</h2><p>Manual evidence, research actions, and transparent economics.</p></div>
        <div className="research-links manual-links">{([['web', 'Web Search'], ['model', 'Exact Model Search'], ['ebay', 'eBay Sold / Completed'], ['facebook', 'Facebook Marketplace'], ['retailer', 'Retailer Search']] as [SearchAction, string][]).map(([action, label]) => <button key={action} onClick={() => void launch(action)}><ExternalLink /> {label}<small>INTERNET</small></button>)}</div>
        <h3>eBay sold evidence</h3><div className="form-grid three"><label>MEDIAN SOLD<input type="number" min="0" value={form.ebayMedian} onChange={(event) => set('ebayMedian', event.target.value)} /></label><label>LOW SOLD<input type="number" min="0" value={form.ebayLow} onChange={(event) => set('ebayLow', event.target.value)} /></label><label>HIGH SOLD<input type="number" min="0" value={form.ebayHigh} onChange={(event) => set('ebayHigh', event.target.value)} /></label><label>NUMBER SOLD OBSERVED<input type="number" min="0" step="1" value={form.ebaySold} onChange={(event) => set('ebaySold', event.target.value)} /></label><label>ACTIVE LISTINGS OBSERVED<input type="number" min="0" step="1" value={form.ebayActive} onChange={(event) => set('ebayActive', event.target.value)} /></label></div>
        <h3>Facebook Marketplace</h3><div className="form-grid three"><label>TYPICAL ASK<input type="number" min="0" value={form.facebookTypical} onChange={(event) => set('facebookTypical', event.target.value)} /></label><label>FB LOW<input type="number" min="0" value={form.facebookLow} onChange={(event) => set('facebookLow', event.target.value)} /></label><label>FB HIGH<input type="number" min="0" value={form.facebookHigh} onChange={(event) => set('facebookHigh', event.target.value)} /></label><label>COMPARABLE LISTINGS<input type="number" min="0" step="1" value={form.facebookComparable} onChange={(event) => set('facebookComparable', event.target.value)} /></label></div>
        <h3>Decision values</h3><div className="form-grid three"><label>CONSERVATIVE RESALE<input type="number" min="0" value={form.conservative} onChange={(event) => set('conservative', event.target.value)} /></label><label>EXPECTED RESALE<input type="number" min="0" value={form.expected} onChange={(event) => set('expected', event.target.value)} /></label><label>AGGRESSIVE RESALE<input type="number" min="0" value={form.aggressive} onChange={(event) => set('aggressive', event.target.value)} /></label><label>LIQUIDITY<select value={form.liquidity} onChange={(event) => set('liquidity', event.target.value as Liquidity)}><option value="very-low">Very low</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="very-high">Very high</option></select></label><label>EXPECTED TIME TO SALE<select value={form.timeToSale} onChange={(event) => set('timeToSale', event.target.value as ResaleResearch['expectedTimeToSale'])}><option>&lt;24h</option><option>1-3 days</option><option>4-7 days</option><option>1-3 weeks</option><option>3+ weeks</option></select></label><label>CONFIDENCE · {form.confidence}/100<input type="range" min="0" max="100" value={form.confidence} onChange={(event) => set('confidence', event.target.value)} /></label></div><label>RESEARCH NOTES<textarea value={form.researchNotes} onChange={(event) => set('researchNotes', event.target.value)} /></label>
        <div className="scenario-preview scenario-cases">{Object.entries(scenarios).map(([label, scenario]) => <div key={label}><span>{label.toUpperCase()} CASE</span><strong>{money(scenario.netProfit)}</strong><small>{scenario.roi === undefined ? 'ROI UNKNOWN' : `${pct(scenario.roi)} ROI`} · using {money(acquisition)} acquisition</small></div>)}</div>
        <div className={`watch-builder ${form.watchlisted ? 'active' : ''}`}><label className="watch-toggle"><input type="checkbox" checked={form.watchlisted} onChange={(event) => set('watchlisted', event.target.checked)} /><span><Star /> WATCHLIST / HUNT TARGET</span></label>{form.watchlisted && <><div className="form-grid"><label>TARGET ACQUISITION ≤<input type="number" min="0" value={form.targetAcquisition} onChange={(event) => set('targetAcquisition', event.target.value)} placeholder="UNKNOWN" /></label><label>MAXIMUM ACQUISITION<input type="number" min="0" value={form.maximumAcquisition} onChange={(event) => set('maximumAcquisition', event.target.value)} placeholder="UNKNOWN" /></label><label>TARGET PROFIT<input type="number" min="0" value={form.targetProfit} onChange={(event) => set('targetProfit', event.target.value)} placeholder="UNKNOWN" /></label><label>PRIORITY · {form.priority}<input type="range" min="0" max="100" value={form.priority} onChange={(event) => set('priority', event.target.value)} /></label></div><fieldset><legend>PREFERRED RETAILERS</legend><div className="choice-grid">{retailers.map((retailer) => <label key={retailer.id}><input type="checkbox" checked={form.preferredRetailers.includes(retailer.id)} onChange={() => set('preferredRetailers', toggle(form.preferredRetailers, retailer.id))} /><span>{retailer.name}</span></label>)}</div></fieldset><fieldset><legend>PREFERRED SAVED LOCATIONS</legend><div className="choice-grid">{locations.map((location) => <label key={location.id}><input type="checkbox" checked={form.preferredLocations.includes(location.id)} onChange={() => set('preferredLocations', toggle(form.preferredLocations, location.id))} /><span>{location.nickname} · {location.city}</span></label>)}{!locations.length && <small>No saved locations yet. Add them in Settings & Data.</small>}</div></fieldset><label>WATCH NOTES<textarea value={form.watchNotes} onChange={(event) => set('watchNotes', event.target.value)} /></label></>}</div>
        <button className="primary-button full workbench-save" onClick={() => void saveAll()}><Check /> SAVE PRODUCT + RESEARCH</button>
      </section>
    </div>}
    <div className="manual-form-footer"><span>{draftLoaded ? 'Draft autosaves to this device.' : 'Opening local draft…'}</span><button className="text-link danger-text" onClick={() => void discard()}><Trash2 /> DISCARD DRAFT</button></div>
    {notice && <div className="status-message floating-status" role="status">{notice}</div>}
  </>
}
