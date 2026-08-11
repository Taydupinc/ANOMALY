import { useEffect, useMemo, useRef, useState } from 'react'
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser'
import { BarcodeFormat, DecodeHintType, NotFoundException } from '@zxing/library'
import { Camera, Check, ChevronDown, ImagePlus, Keyboard, ScanLine, Square, X } from 'lucide-react'
import { db, defaultSettings, nowIso, uid } from '../db'
import { retailers, retailerById } from '../data/retailers'
import { useDbQuery } from '../hooks/useDbQuery'
import { discountFromBaseline, discountFromShelf, median, money, pct } from '../logic/calculations'
import { scoreScan } from '../logic/scoring'
import { deletePhotoIfUnreferenced, preparePhoto } from '../services/photos'
import type { AppSettings, DraftObservation, ItemCondition, ObservationFlags, Product } from '../types'
import { emptyFlags } from '../types'
import { EmptyState, PageHeading, SectionTitle, Unknown } from '../components/Primitives'
import { ScoreCard } from '../components/ScoreCard'
import { LocalPhoto } from '../components/LocalPhoto'
import { findLinkCandidates, linkBarcodeToProduct, productLabel } from '../logic/products'

const hints = new Map<DecodeHintType, unknown>([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.CODE_128]]])

export function ScannerPage() {
  const [upc, setUpc] = useState('')
  const [product, setProduct] = useState<Product | undefined>()
  const [unknown, setUnknown] = useState(false)
  const [title, setTitle] = useState('')
  const [model, setModel] = useState('')
  const [retailerSku, setRetailerSku] = useState('')
  const [category, setCategory] = useState('')
  const [linkSearch, setLinkSearch] = useState('')
  const [linkCandidateId, setLinkCandidateId] = useState('')
  const [retailerId, setRetailerId] = useState('')
  const [locationId, setLocationId] = useState('')
  const [shelfPrice, setShelfPrice] = useState<number | undefined>()
  const [systemPrice, setSystemPrice] = useState<number | undefined>()
  const [posPrice, setPosPrice] = useState<number | undefined>()
  const [quantitySeen, setQuantitySeen] = useState<number | undefined>()
  const [condition, setCondition] = useState<ItemCondition>('unknown')
  const [flags, setFlags] = useState<ObservationFlags>(emptyFlags)
  const [notes, setNotes] = useState('')
  const [scanning, setScanning] = useState(false)
  const [message, setMessage] = useState('')
  const [showSignals, setShowSignals] = useState(false)
  const [draftPhotoId, setDraftPhotoId] = useState<string | undefined>()
  const [draftLoaded, setDraftLoaded] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const controlsRef = useRef<IScannerControls | null>(null)
  const resettingRef = useRef(false)
  const settings = useDbQuery(() => db.settings.get('main'), [], defaultSettings) as AppSettings
  const allProducts = useDbQuery(() => db.products.toArray(), [], [])
  const locations = useDbQuery(() => retailerId ? db.storeLocations.where('retailerId').equals(retailerId).filter((item) => item.active).toArray() : Promise.resolve([]), [retailerId], [])
  const history = useDbQuery(() => product ? db.observations.where('productId').equals(product.id).reverse().sortBy('timestamp') : Promise.resolve([]), [product?.id], [])
  const research = useDbQuery(() => product ? db.resaleResearch.where('productId').equals(product.id).reverse().sortBy('researchedAt').then((rows) => rows[0]) : Promise.resolve(undefined), [product?.id], undefined)
  const activeSession = useDbQuery(() => db.huntSessions.filter((session) => !session.endedAt).first(), [], undefined)
  const currentLocation = locations.find((item) => item.id === locationId)

  const draftObservation = useMemo(() => ({ shelfPrice, systemPrice, posPrice, quantitySeen, condition, flags }), [shelfPrice, systemPrice, posPrice, quantitySeen, condition, flags])
  const historicalAnomalies = history.filter((item) => typeof item.anomalyScore === 'number' && Number.isFinite(item.anomalyScore))
  const historicalAnomalyRate = historicalAnomalies.length ? historicalAnomalies.filter((item) => item.anomalyScore! >= 50).length / historicalAnomalies.length : undefined
  const score = useMemo(() => scoreScan({ product, observation: draftObservation, research, location: currentLocation, settings, historicalSamples: historicalAnomalies.length, historicalAnomalyRate }), [product, draftObservation, research, currentLocation, settings, historicalAnomalies.length, historicalAnomalyRate])
  const currentPrice = posPrice ?? systemPrice
  const anomaly = discountFromShelf(shelfPrice, currentPrice)
  const marketAnomaly = discountFromBaseline(research?.conservativeLocalValue, currentPrice)
  const otherStorePrices = history.filter((item) => item.storeLocationId && item.storeLocationId !== locationId).flatMap((item) => {
    const price = item.posPrice ?? item.systemPrice
    return price === undefined ? [] : [price]
  })
  const otherStoreBaseline = median(otherStorePrices)
  const storeAnomaly = discountFromBaseline(otherStoreBaseline, currentPrice)
  const priorAtStore = locationId ? history.find((item) => item.storeLocationId === locationId && (item.posPrice ?? item.systemPrice) !== undefined) : undefined
  const priorStorePrice = priorAtStore?.posPrice ?? priorAtStore?.systemPrice
  const temporalAnomaly = discountFromBaseline(priorStorePrice, currentPrice)
  const knownAnomalies = [anomaly, marketAnomaly, storeAnomaly, temporalAnomaly].filter((value): value is number => value !== undefined)
  const anomalyScore = knownAnomalies.length ? Math.max(0, Math.min(100, ...knownAnomalies)) : undefined

  useEffect(() => {
    void db.drafts.get('scanner').then((draft) => {
      if (!draft) { setDraftLoaded(true); return }
      setUpc(draft.upc ?? '')
      setUnknown(Boolean(draft.isUnknown))
      setTitle(draft.title ?? '')
      setModel(draft.modelNumber ?? '')
      setRetailerSku(draft.retailerSku ?? '')
      setCategory(draft.category ?? '')
      setRetailerId(draft.retailerId ?? '')
      setLocationId(draft.storeLocationId ?? '')
      setShelfPrice(draft.shelfPrice)
      setSystemPrice(draft.systemPrice)
      setPosPrice(draft.posPrice)
      setQuantitySeen(draft.quantitySeen)
      setCondition(draft.condition ?? 'unknown')
      setFlags(draft.flags ?? emptyFlags())
      setDraftPhotoId(draft.photoId)
      setNotes(draft.notes ?? '')
      if (draft.productId) void db.products.get(draft.productId).then((saved) => { setProduct(saved); setDraftLoaded(true) })
      else setDraftLoaded(true)
    })
  }, [])

  useEffect(() => {
    if (draftLoaded && activeSession && !retailerId) {
      setRetailerId(activeSession.retailerId)
      setLocationId(activeSession.storeLocationId ?? '')
    }
  }, [activeSession, draftLoaded, retailerId])

  const makeDraft = (photoId = draftPhotoId): DraftObservation => ({ id: 'scanner', updatedAt: nowIso(), upc: upc || undefined, isUnknown: unknown || undefined, productId: product?.id, title: title || undefined, modelNumber: model || undefined, retailerSku: retailerSku || undefined, category: category || undefined, retailerId: retailerId || undefined, storeLocationId: locationId || undefined, shelfPrice, systemPrice, posPrice, quantitySeen, condition, flags, photoId, notes: notes || undefined })

  useEffect(() => {
    if (!draftLoaded || resettingRef.current) return
    const timer = window.setTimeout(() => void db.drafts.put(makeDraft()).catch(() => setMessage('Draft could not be saved. Export a backup and check available storage.')), 250)
    return () => window.clearTimeout(timer)
  }, [draftLoaded, upc, unknown, product?.id, title, model, retailerSku, category, retailerId, locationId, shelfPrice, systemPrice, posPrice, quantitySeen, condition, flags, draftPhotoId, notes])

  useEffect(() => () => controlsRef.current?.stop(), [])

  function normalizeBarcode(raw: string) {
    const trimmed = raw.trim()
    if (/^[\d\s-]+$/.test(trimmed)) return trimmed.replace(/[\s-]/g, '')
    return trimmed
  }

  async function resolveCode(raw: string) {
    const code = normalizeBarcode(raw)
    if (!code || code.length > 128 || /[\u0000-\u001f\u007f]/.test(code)) return setMessage('Enter or scan a valid barcode.')
    controlsRef.current?.stop(); setScanning(false); setUpc(code); setMessage('')
    try {
      const found = await db.products.where('upc').equals(code).first()
      if (found) { setProduct(found); setUnknown(false); setTitle(found.title ?? ''); setModel(found.modelNumber ?? ''); setRetailerSku(found.retailerSku ?? ''); setCategory(found.category ?? '') }
      else { setProduct(undefined); setUnknown(true); setTitle(''); setModel(''); setRetailerSku(''); setCategory(''); setLinkSearch(''); setLinkCandidateId('') }
    } catch { setMessage('The local product database could not be read. Your draft remains saved.') }
  }

  async function startScanner() {
    setMessage('')
    try {
      setScanning(true)
      const reader = new BrowserMultiFormatReader(hints)
      controlsRef.current = await reader.decodeFromConstraints({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } }, videoRef.current!, (result, error) => {
        if (result) void resolveCode(result.getText())
        else if (error && !(error instanceof NotFoundException)) setMessage('Camera could not read that barcode. Try the photo or manual fallback.')
      })
    } catch {
      setScanning(false)
      setMessage('Live camera scanning is unavailable. Use Photograph Barcode or Manual Entry below.')
    }
  }

  async function decodeBarcodePhoto(file?: File) {
    if (!file) return
    const url = URL.createObjectURL(file)
    try {
      const reader = new BrowserMultiFormatReader(hints)
      const result = await reader.decodeFromImageUrl(url)
      await resolveCode(result.getText())
    } catch { setMessage('No supported barcode was found in that photo. You can type or paste the number.') }
    finally { URL.revokeObjectURL(url) }
  }

  async function createShell() {
    if (!upc) return
    const stamp = nowIso()
    const shell: Product = { id: uid(), upc, title: title.trim() || undefined, modelNumber: model.trim() || undefined, retailerSku: retailerSku.trim() || undefined, category: category.trim() || undefined, createdAt: stamp, updatedAt: stamp }
    try { await db.products.add(shell); setProduct(shell); setUnknown(false); setMessage('Product shell saved locally. Unknown fields remain unknown.') }
    catch { setMessage('The product shell could not be saved. Check storage and try again; your draft remains local.') }
  }

  const linkCandidates = findLinkCandidates(allProducts, model, retailerSku, linkSearch)

  async function linkExistingProduct() {
    const candidate = allProducts.find((item) => item.id === linkCandidateId)
    if (!candidate) return setMessage('Choose the existing product record to link.')
    try {
      await linkBarcodeToProduct(candidate.id, upc)
      const linked = { ...candidate, upc, updatedAt: nowIso() }
      setProduct(linked); setUnknown(false); setTitle(linked.title ?? ''); setModel(linked.modelNumber ?? ''); setRetailerSku(linked.retailerSku ?? ''); setCategory(linked.category ?? ''); setMessage('Scanned barcode linked to the selected existing product. No automatic merge was performed.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'The barcode could not be linked.') }
  }

  async function captureDraftPhoto(file?: File) {
    if (!file || !product) return
    try {
      const next = await preparePhoto(file, product.id)
      await db.transaction('rw', db.photos, db.drafts, async () => {
        await db.photos.add(next)
        await db.drafts.put(makeDraft(next.id))
      })
      const previous = draftPhotoId
      setDraftPhotoId(next.id)
      if (previous) await deletePhotoIfUnreferenced(previous)
      setMessage('Photo compressed and attached to the local draft.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Photo could not be stored.') }
  }

  async function saveObservation() {
    if (!product) return setMessage('Save the product shell first.')
    if (!retailerId) return setMessage('Choose the retailer before saving this observation.')
    const prices = [shelfPrice, systemPrice, posPrice].filter((value): value is number => value !== undefined)
    if (prices.some((value) => !Number.isFinite(value) || value < 0)) return setMessage('Prices must be valid values of zero or greater.')
    if (quantitySeen !== undefined && (!Number.isInteger(quantitySeen) || quantitySeen < 0)) return setMessage('Quantity seen must be a whole number of zero or greater.')
    const observationId = uid()
    const photoIds = draftPhotoId ? [draftPhotoId] : []
    try {
      await db.transaction('rw', db.observations, db.photos, db.products, db.drafts, async () => {
        await db.observations.add({
          id: observationId, productId: product.id, retailerId, storeLocationId: locationId || undefined, huntSessionId: activeSession?.id, timestamp: nowIso(), shelfPrice, systemPrice, posPrice, quantitySeen,
          condition, flags, photoIds, scanPriorityScore: score.score, anomalyScore,
          decision: score.action === 'BUY CANDIDATE' ? 'buy-candidate' : score.action === 'SCAN STORE APP' ? 'scan-store-app' : score.action === 'WATCH' ? 'watch' : 'research', notes: notes.trim() || undefined,
        })
        if (draftPhotoId) {
          await db.photos.update(draftPhotoId, { observationId })
          if (!product.defaultPhotoId) await db.products.update(product.id, { defaultPhotoId: draftPhotoId, updatedAt: nowIso() })
        }
        await db.drafts.delete('scanner')
      })
      setShelfPrice(undefined); setSystemPrice(undefined); setPosPrice(undefined); setQuantitySeen(undefined); setNotes(''); setFlags(emptyFlags()); setCondition('unknown'); setDraftPhotoId(undefined)
      setMessage('Observation saved offline-first.')
    } catch { setMessage('Observation could not be saved. Nothing was partially committed; your draft remains available.') }
  }

  async function reset() {
    resettingRef.current = true
    controlsRef.current?.stop(); setScanning(false)
    const previousPhoto = draftPhotoId
    await db.drafts.delete('scanner')
    if (previousPhoto) await deletePhotoIfUnreferenced(previousPhoto)
    setUpc(''); setProduct(undefined); setUnknown(false); setTitle(''); setModel(''); setRetailerSku(''); setCategory(''); setLinkSearch(''); setLinkCandidateId(''); setRetailerId(activeSession?.retailerId ?? ''); setLocationId(activeSession?.storeLocationId ?? ''); setShelfPrice(undefined); setSystemPrice(undefined); setPosPrice(undefined); setQuantitySeen(undefined); setCondition('unknown'); setFlags(emptyFlags()); setDraftPhotoId(undefined); setNotes(''); setMessage('')
    queueMicrotask(() => { resettingRef.current = false })
  }

  return <>
    <PageHeading eyebrow="FAST CAPTURE" title="Scanner" description="Camera, barcode photo, paste, or type. You will never be stranded." />
    <div className="scanner-layout">
      <section className="glass scanner-card">
        {!product && !unknown && <>
          <div className={`camera-target ${scanning ? 'live' : ''}`}>
            <video ref={videoRef} muted playsInline />
            {!scanning && <div className="camera-placeholder"><div className="scan-glyph"><ScanLine /></div><strong>SCAN UPC / BARCODE</strong><span>UPC-A · UPC-E · EAN-13 · EAN-8 · CODE 128</span></div>}
            {scanning && <div className="scan-frame"><i /></div>}
          </div>
          <button className="scan-button" onClick={scanning ? () => { controlsRef.current?.stop(); setScanning(false) } : startScanner}>{scanning ? <Square fill="currentColor" /> : <Camera />}{scanning ? 'STOP CAMERA' : 'START REAR CAMERA'}</button>
          <div className="fallback-row">
            <label className="secondary-button file-button"><ImagePlus /> PHOTOGRAPH BARCODE<input type="file" accept="image/*" capture="environment" onChange={(event) => void decodeBarcodePhoto(event.target.files?.[0])} /></label>
          </div>
          <div className="manual-entry"><label><Keyboard size={18} /> MANUAL / PASTE BARCODE<input inputMode="text" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="Enter UPC, EAN, or Code 128" value={upc} onChange={(event) => setUpc(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && void resolveCode(upc)} /></label><button onClick={() => void resolveCode(upc)}>LOOK UP</button></div>
        </>}

        {unknown && <div className="unknown-product"><div className="product-state"><span>NEW BARCODE</span><strong>{upc}</strong><button className="icon-button" onClick={() => void reset()} aria-label="Clear"><X /></button></div><h2>Unknown barcode. Existing product?</h2><p>Add only what you know, or explicitly link this scan to a manual product. ANOMALY never merges on a fuzzy guess.</p><div className="form-grid"><label>PRODUCT TITLE <span>OPTIONAL</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Unknown" /></label><label>MODEL NUMBER <span>OPTIONAL · EXACT MATCH SIGNAL</span><input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Unknown" /></label><label>RETAILER SKU / ITEM <span>OPTIONAL · EXACT MATCH SIGNAL</span><input value={retailerSku} onChange={(e) => setRetailerSku(e.target.value)} placeholder="Unknown" /></label><label>CATEGORY <span>OPTIONAL</span><input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Unknown" /></label></div><div className="link-existing"><span className="eyebrow">LINK TO MANUAL PRODUCT</span><label>SEARCH UNLINKED PRODUCTS<input value={linkSearch} onChange={(event) => setLinkSearch(event.target.value)} placeholder="Type title, brand, model, or SKU" /></label><label>EXPLICIT PRODUCT SELECTION<select value={linkCandidateId} onChange={(event) => setLinkCandidateId(event.target.value)}><option value="">Choose a product</option>{linkCandidates.map(({ product: candidate, exactModel, exactSku }) => <option key={candidate.id} value={candidate.id}>{productLabel(candidate)}{exactModel ? ' · EXACT MODEL' : exactSku ? ' · EXACT SKU' : ''}</option>)}</select></label><button className="secondary-button full" onClick={() => void linkExistingProduct()}>LINK SCANNED UPC TO EXISTING PRODUCT</button><small>Likely records appear only for an exact model/SKU match. Search results still require your selection.</small></div><button className="primary-button full" onClick={createShell}><Check /> CREATE NEW PRODUCT FOR THIS BARCODE</button></div>}

        {product && <div className="observation-form">
          <div className="product-state"><span>PRODUCT FOUND</span><strong>{product.title || product.modelNumber || <Unknown />}</strong><small>{product.upc ? `BARCODE ${product.upc}` : 'BARCODE UNKNOWN'} {product.modelNumber ? `· ${product.modelNumber}` : ''}{product.retailerSku ? ` · SKU ${product.retailerSku}` : ''}</small><button className="icon-button" onClick={() => void reset()} aria-label="Scan another item"><X /></button></div>
          {history.length > 0 && <div className="history-chip">{history.length} prior observation{history.length === 1 ? '' : 's'} · last {new Date(history[0].timestamp).toLocaleDateString()}</div>}
          <div className="form-grid"><label>RETAILER<select value={retailerId} onChange={(e) => { setRetailerId(e.target.value); setLocationId('') }}><option value="">Choose retailer</option>{retailers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>LOCATION<select value={locationId} onChange={(e) => setLocationId(e.target.value)}><option value="">Unspecified</option>{locations.map((item) => <option key={item.id} value={item.id}>{item.nickname} · {item.city}</option>)}</select></label><label>SHELF PRICE<input type="number" min="0" step="0.01" inputMode="decimal" value={shelfPrice ?? ''} onChange={(e) => setShelfPrice(e.target.value === '' ? undefined : Number(e.target.value))} placeholder="UNKNOWN" /></label><label className="system-price">STORE APP / SYSTEM PRICE<input type="number" min="0" step="0.01" inputMode="decimal" value={systemPrice ?? ''} onChange={(e) => setSystemPrice(e.target.value === '' ? undefined : Number(e.target.value))} placeholder="UNKNOWN" /></label><label>POS CONFIRMED <span>OPTIONAL</span><input type="number" min="0" step="0.01" inputMode="decimal" value={posPrice ?? ''} onChange={(e) => setPosPrice(e.target.value === '' ? undefined : Number(e.target.value))} placeholder="Not confirmed" /></label><label>QUANTITY SEEN <span>OPTIONAL</span><input type="number" min="0" step="1" inputMode="numeric" value={quantitySeen ?? ''} onChange={(e) => setQuantitySeen(e.target.value === '' ? undefined : Number(e.target.value))} placeholder="UNKNOWN" /></label><label>CONDITION<select value={condition} onChange={(e) => setCondition(e.target.value as ItemCondition)}><option value="unknown">Unknown</option><option value="new">New</option><option value="open-box">Open box</option><option value="display">Display</option><option value="damaged-box">Damaged box</option><option value="other">Other</option></select></label></div>
          <div className="anomaly-strip"><span>SHELF → {posPrice !== undefined ? 'POS' : 'SYSTEM'} ANOMALY</span><strong>{pct(anomaly)}</strong><small>{anomaly === undefined ? 'Needs two known prices' : `${money(shelfPrice)} → ${money(posPrice ?? systemPrice)}`}</small></div>
          <div className="anomaly-grid"><div className="anomaly-strip"><span>STORE → KNOWN LOCAL MARKET</span><strong>{pct(marketAnomaly)}</strong><small>{marketAnomaly === undefined ? 'Needs researched value and store price' : `${money(research?.conservativeLocalValue)} → ${money(currentPrice)}`}</small></div><div className="anomaly-strip"><span>OTHER SAVED STORES → HERE</span><strong>{pct(storeAnomaly)}</strong><small>{storeAnomaly === undefined ? 'Needs another saved-store price' : `${money(otherStoreBaseline)} median → ${money(currentPrice)}`}</small></div><div className="anomaly-strip"><span>PRIOR PRICE → CURRENT</span><strong>{pct(temporalAnomaly)}</strong><small>{temporalAnomaly === undefined ? 'Needs a prior price at this store' : `${money(priorStorePrice)} → ${money(currentPrice)}`}</small></div></div>
          <button className="signal-toggle" onClick={() => setShowSignals(!showSignals)}>OBSERVED SIGNALS <ChevronDown className={showSignals ? 'rotate' : ''} /></button>
          {showSignals && <div className="flag-grid">{Object.entries({ lastUnit: 'Last unit', oldPackaging: 'Old packaging', clearanceTag: 'Clearance tag', discontinuedSuspected: 'Discontinued suspected', displayModel: 'Display model', absentOnlineSuspected: 'Absent online suspected', unusualShelfPlacement: 'Unusual shelf placement', seasonal: 'Seasonal', replacementModelSuspected: 'Replacement model suspected' }).map(([key, label]) => <label key={key}><input type="checkbox" checked={flags[key as keyof ObservationFlags]} onChange={(e) => setFlags({ ...flags, [key]: e.target.checked })} /><span>{label}</span></label>)}</div>}
          {draftPhotoId && <LocalPhoto photoId={draftPhotoId} alt="Draft item photo" />}
          <label className="photo-capture"><ImagePlus /><span><strong>{draftPhotoId ? 'REPLACE DRAFT PHOTO' : 'ITEM PHOTO'}</strong><small>{draftPhotoId ? 'Compressed and autosaved locally' : 'Optional · stored only on this device'}</small></span><input type="file" accept="image/*" capture="environment" onChange={(e) => void captureDraftPhoto(e.target.files?.[0])} /></label>
          <label>NOTES<textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Only record what you observed." /></label>
          <button className="primary-button full" onClick={saveObservation}>SAVE OBSERVATION</button>
          <small className="autosave-note"><Check size={14} /> Draft autosaves locally as you type.</small>
        </div>}
        {message && <div className="status-message" role="status">{message}</div>}
      </section>
      <aside className="scanner-aside">
        {product ? <ScoreCard result={score} /> : <section className="glass panel"><SectionTitle title="Scan priority" meta="AWAITING PRODUCT" /><EmptyState icon={<ScanLine />} title="No signal yet" body="Scan a barcode to calculate a transparent priority using only known data." /></section>}
        {product && retailerId && <section className="glass context-card"><span className="eyebrow">RETAILER MODE</span><h3>{retailerById(retailerId)?.mode.replaceAll('-', ' ')}</h3><p>{retailerById(retailerId)?.mode === 'off-price-flip' ? 'Evaluate market value opportunity; do not assume a pricing error.' : retailerById(retailerId)?.mode === 'hybrid-decor' ? 'Use decor/seasonal market value plus observed store pricing.' : 'Compare visible shelf, store system and known market values separately.'}</p></section>}
      </aside>
    </div>
  </>
}
