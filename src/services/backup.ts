import JSZip from 'jszip'
import { db, ensureDefaults } from '../db'
import type { PhotoRecord } from '../types'

const TABLES = ['products', 'observations', 'storeLocations', 'resaleResearch', 'researchQueue', 'demandTests', 'purchases', 'huntSessions', 'settings', 'drafts', 'productDiscoveries', 'watchTargets', 'manualDrafts'] as const
const V2_TABLES = new Set<string>(['productDiscoveries', 'watchTargets', 'manualDrafts'])
const MAX_BACKUP_BYTES = 1024 * 1024 * 1024
const MAX_RECORDS_PER_TABLE = 100_000

type BackupData = Record<string, unknown> & { format: 'ANOMALY_BACKUP'; version: 1 | 2; photos: Array<Omit<PhotoRecord, 'blob'>> }
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isNonNegative = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0
const hasString = (row: Record<string, unknown>, key: string) => typeof row[key] === 'string' && row[key] !== ''
const optionalNonNegative = (row: Record<string, unknown>, keys: string[]) => keys.every((key) => row[key] === undefined || isNonNegative(row[key]))
const inRange = (value: unknown, min: number, max: number) => isFiniteNumber(value) && value >= min && value <= max

function validateUniqueRows(name: string, value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) throw new Error(`Backup is corrupt: ${name} is not a record list.`)
  if (value.length > MAX_RECORDS_PER_TABLE) throw new Error(`Backup is too large: ${name} exceeds the V1 safety limit.`)
  const rows = value.map((row) => {
    if (!isRecord(row) || !hasString(row, 'id')) throw new Error(`Backup is corrupt: ${name} contains a record without an ID.`)
    return row
  })
  if (new Set(rows.map((row) => row.id)).size !== rows.length) throw new Error(`Backup is corrupt: ${name} contains duplicate IDs.`)
  return rows
}

function validateBackupData(value: unknown): BackupData {
  if (!isRecord(value) || value.format !== 'ANOMALY_BACKUP' || (value.version !== 1 && value.version !== 2)) throw new Error('Unsupported backup format.')
  const rows = Object.fromEntries(TABLES.map((name) => [name, validateUniqueRows(name, value[name] ?? (V2_TABLES.has(name) ? [] : undefined))])) as Record<(typeof TABLES)[number], Array<Record<string, unknown>>>
  const photoRows = validateUniqueRows('photos', value.photos)
  const products = rows.products
  products.forEach((row) => {
    if (!hasString(row, 'createdAt') || !hasString(row, 'updatedAt')) throw new Error('Backup is corrupt: a product is incomplete.')
    if (row.upc !== undefined && !hasString(row, 'upc')) throw new Error('Backup is corrupt: a product has an invalid barcode.')
    if (![row.upc, row.manufacturer, row.modelNumber, row.title, row.retailerSku, row.defaultPhotoId].some((field) => typeof field === 'string' && field.trim()) && !(Array.isArray(row.sourceReferences) && row.sourceReferences.length)) throw new Error('Backup is corrupt: a product has no usable identity.')
    if (row.shippable !== undefined && typeof row.shippable !== 'boolean') throw new Error('Backup is corrupt: a product has an invalid shippable value.')
    if (row.sizeClass !== undefined && !['small', 'car', 'large-car', 'trailer'].includes(row.sizeClass as string)) throw new Error('Backup is corrupt: a product has an invalid size class.')
    for (const key of ['alternateBarcodes', 'alternateRetailerSkus', 'sourceReferences']) if (row[key] !== undefined && (!Array.isArray(row[key]) || (row[key] as unknown[]).some((entry) => typeof entry !== 'string' || !entry.trim()))) throw new Error(`Backup is corrupt: a product has invalid ${key}.`)
  })
  const productUpcs = products.flatMap((row) => typeof row.upc === 'string' ? [row.upc] : [])
  if (new Set(productUpcs).size !== productUpcs.length) throw new Error('Backup is corrupt: product UPCs are not unique.')
  const productIds = new Set(products.map((row) => row.id as string))
  const photoIds = new Set(photoRows.map((row) => row.id as string))
  const photoById = new Map(photoRows.map((row) => [row.id as string, row]))
  const observationIds = new Set(rows.observations.map((row) => row.id as string))
  const locationIds = new Set(rows.storeLocations.map((row) => row.id as string))
  const sessionIds = new Set(rows.huntSessions.map((row) => row.id as string))
  const linkedTables = ['observations', 'resaleResearch', 'researchQueue', 'demandTests', 'purchases', 'productDiscoveries', 'watchTargets'] as const
  linkedTables.forEach((name) => rows[name].forEach((row) => {
    if (!hasString(row, 'productId') || !productIds.has(row.productId as string)) throw new Error(`Backup is corrupt: ${name} references a missing product.`)
  }))
  rows.observations.forEach((row) => {
    if (!hasString(row, 'retailerId') || !hasString(row, 'timestamp') || !Array.isArray(row.photoIds) || !isRecord(row.flags) || !['unknown', 'new', 'open-box', 'display', 'damaged-box', 'other'].includes(row.condition as string) || !['research', 'scan-store-app', 'pass', 'watch', 'buy-candidate', 'bought', 'listed', 'sold', 'personal-deal'].includes(row.decision as string) || !inRange(row.scanPriorityScore, 0, 100) || (row.anomalyScore !== undefined && !inRange(row.anomalyScore, 0, 100))) throw new Error('Backup is corrupt: an observation is incomplete or invalid.')
    const flagKeys = ['lastUnit', 'oldPackaging', 'clearanceTag', 'discontinuedSuspected', 'displayModel', 'absentOnlineSuspected', 'unusualShelfPlacement', 'seasonal', 'replacementModelSuspected']
    if (flagKeys.some((key) => typeof (row.flags as Record<string, unknown>)[key] !== 'boolean')) throw new Error('Backup is corrupt: an observation has invalid signal flags.')
    if ((row.photoIds as unknown[]).some((id) => typeof id !== 'string' || !photoIds.has(id))) throw new Error('Backup is corrupt: an observation references a missing photo.')
    if ((row.photoIds as string[]).some((id) => photoById.get(id)?.productId !== row.productId)) throw new Error('Backup is corrupt: an observation references another product’s photo.')
    for (const key of ['shelfPrice', 'systemPrice', 'posPrice', 'quantitySeen']) if (row[key] !== undefined && !isNonNegative(row[key])) throw new Error(`Backup is corrupt: an observation has an invalid ${key}.`)
    if (row.quantitySeen !== undefined && !Number.isInteger(row.quantitySeen)) throw new Error('Backup is corrupt: an observation has an invalid quantity.')
    if (row.storeLocationId !== undefined && !locationIds.has(row.storeLocationId as string)) throw new Error('Backup is corrupt: an observation references a missing location.')
    if (row.huntSessionId !== undefined && !sessionIds.has(row.huntSessionId as string)) throw new Error('Backup is corrupt: an observation references a missing hunt session.')
  })
  rows.storeLocations.forEach((row) => {
    if (!hasString(row, 'retailerId') || !hasString(row, 'nickname') || !hasString(row, 'city') || typeof row.active !== 'boolean' || !optionalNonNegative(row, ['distanceMiles'])) throw new Error('Backup is corrupt: a store location is incomplete or invalid.')
  })
  const locationsPerRetailer = new Map<string, number>()
  rows.storeLocations.forEach((row) => locationsPerRetailer.set(row.retailerId as string, (locationsPerRetailer.get(row.retailerId as string) ?? 0) + 1))
  if ([...locationsPerRetailer.values()].some((count) => count > 3)) throw new Error('Backup is corrupt: a retailer has more than 3 saved locations.')
  rows.resaleResearch.forEach((row) => {
    if (!hasString(row, 'researchedAt') || !inRange(row.confidence, 0, 100) || !['very-low', 'low', 'medium', 'high', 'very-high'].includes(row.liquidity as string) || !['<24h', '1-3 days', '4-7 days', '1-3 weeks', '3+ weeks'].includes(row.expectedTimeToSale as string) || !optionalNonNegative(row, ['ebayMedianSold', 'ebayLowSold', 'ebayHighSold', 'ebaySoldExamples', 'ebayActiveListings', 'facebookTypicalAsk', 'facebookLocalLow', 'facebookLocalHigh', 'facebookComparableListings', 'staleListingCount', 'conservativeLocalValue', 'expectedLocalValue', 'aggressiveLocalValue'])) throw new Error('Backup is corrupt: a research record is incomplete or invalid.')
    if (['ebaySoldExamples', 'ebayActiveListings', 'facebookComparableListings', 'staleListingCount'].some((key) => row[key] !== undefined && !Number.isInteger(row[key]))) throw new Error('Backup is corrupt: a research record has invalid sample counts.')
  })
  rows.researchQueue.forEach((row) => {
    if (!hasString(row, 'createdAt') || !['identify-item', 'retailer-lookup', 'ebay-comps', 'facebook-comps', 'verify-system-price', 'verify-pos-price'].includes(row.task as string)) throw new Error('Backup is corrupt: a research task is incomplete or invalid.')
  })
  rows.demandTests.forEach((row) => {
    if (!hasString(row, 'testDate') || !hasString(row, 'channel') || !hasString(row, 'outcome') || !isNonNegative(row.proposedAsk) || !isNonNegative(row.messages) || !isNonNegative(row.seriousBuyers) || !isNonNegative(row.offers) || !isFiniteNumber(row.durationHours) || row.durationHours <= 0 || !optionalNonNegative(row, ['views', 'firstInquiryHours']) || ![row.messages, row.seriousBuyers, row.offers, ...(row.views === undefined ? [] : [row.views])].every(Number.isInteger)) throw new Error('Backup is corrupt: a demand test is incomplete or invalid.')
  })
  rows.purchases.forEach((row) => {
    if (!hasString(row, 'acquisitionDate') || !isNonNegative(row.acquisitionCost) || !Number.isInteger(row.quantity) || (row.quantity as number) < 1 || !optionalNonNegative(row, ['transportCost', 'listingPrice', 'finalSalePrice', 'shipping', 'fees', 'packaging', 'daysToSale']) || (row.netProfit !== undefined && !isFiniteNumber(row.netProfit))) throw new Error('Backup is corrupt: a purchase is incomplete or invalid.')
    if (row.observationId !== undefined && !observationIds.has(row.observationId as string)) throw new Error('Backup is corrupt: a purchase references a missing observation.')
    if (row.storeLocationId !== undefined && !locationIds.has(row.storeLocationId as string)) throw new Error('Backup is corrupt: a purchase references a missing location.')
  })
  rows.huntSessions.forEach((row) => {
    if (!hasString(row, 'retailerId') || !hasString(row, 'startedAt') || (row.storeLocationId !== undefined && !locationIds.has(row.storeLocationId as string))) throw new Error('Backup is corrupt: a hunt session is incomplete or invalid.')
  })
  rows.productDiscoveries.forEach((row) => {
    if (!hasString(row, 'discoveredAt') || !Array.isArray(row.photoIds) || !optionalNonNegative(row, ['referencePrice', 'salePrice']) || (row.storeLocationId !== undefined && !locationIds.has(row.storeLocationId as string)) || (row.photoIds as unknown[]).some((id) => typeof id !== 'string' || !photoIds.has(id))) throw new Error('Backup is corrupt: a discovery record is incomplete or invalid.')
    if ((row.photoIds as string[]).some((id) => photoById.get(id)?.productId !== row.productId)) throw new Error('Backup is corrupt: a discovery record references another product’s photo.')
  })
  rows.watchTargets.forEach((row) => {
    if (!Array.isArray(row.preferredRetailerIds) || !Array.isArray(row.preferredStoreLocationIds) || (row.preferredRetailerIds as unknown[]).some((id) => typeof id !== 'string') || (row.preferredStoreLocationIds as unknown[]).some((id) => typeof id !== 'string' || !locationIds.has(id)) || !optionalNonNegative(row, ['targetAcquisitionPrice', 'maximumAcquisitionPrice', 'targetProfit']) || !inRange(row.priority, 0, 100) || !hasString(row, 'createdAt') || !hasString(row, 'updatedAt')) throw new Error('Backup is corrupt: a watch target is incomplete or invalid.')
  })
  if (rows.settings.length > 1) throw new Error('Backup is corrupt: multiple settings records were found.')
  rows.settings.forEach((row) => {
    const numeric = ['maxExposure', 'lowPriceProfitTarget', 'lowPriceRoiTarget', 'highPriceThreshold', 'highPriceProfitTarget', 'healthyRoi', 'searchRadiusMiles', 'facebookFeeRate', 'ebayFeeRate', 'defaultShipping', 'defaultPackaging', 'minSamples']
    if (row.id !== 'main' || !numeric.every((key) => isNonNegative(row[key])) || !['large-car', 'small-trailer'].includes(row.transport as string) || (row.facebookFeeRate as number) > 100 || (row.ebayFeeRate as number) > 100 || !Number.isInteger(row.minSamples) || (row.minSamples as number) < 5) throw new Error('Backup is corrupt: settings are incomplete or invalid.')
  })
  photoRows.forEach((row) => {
    if (!hasString(row, 'productId') || !productIds.has(row.productId as string) || !hasString(row, 'mimeType') || !(row.mimeType as string).startsWith('image/') || !hasString(row, 'createdAt') || !isNonNegative(row.width) || !isNonNegative(row.height) || row.width === 0 || row.height === 0 || (row.observationId !== undefined && !observationIds.has(row.observationId as string))) throw new Error('Backup is corrupt: invalid photo metadata.')
  })
  products.forEach((row) => {
    if (row.defaultPhotoId !== undefined && (typeof row.defaultPhotoId !== 'string' || !photoIds.has(row.defaultPhotoId))) throw new Error('Backup is corrupt: a product references a missing default photo.')
    if (typeof row.defaultPhotoId === 'string' && photoById.get(row.defaultPhotoId)?.productId !== row.id) throw new Error('Backup is corrupt: a product references another product’s photo.')
  })
  rows.drafts.forEach((row) => {
    if (row.id !== 'scanner' || !hasString(row, 'updatedAt') || !optionalNonNegative(row, ['shelfPrice', 'systemPrice', 'posPrice', 'quantitySeen']) || (row.quantitySeen !== undefined && !Number.isInteger(row.quantitySeen))) throw new Error('Backup is corrupt: the scanner draft is incomplete or invalid.')
    if (row.productId !== undefined && (typeof row.productId !== 'string' || !productIds.has(row.productId))) throw new Error('Backup is corrupt: a draft references a missing product.')
    if (row.photoId !== undefined && (typeof row.photoId !== 'string' || !photoIds.has(row.photoId))) throw new Error('Backup is corrupt: a draft references a missing photo.')
  })
  rows.manualDrafts.forEach((row) => {
    if (row.id !== 'research' || !hasString(row, 'updatedAt') || !isRecord(row.payload) || (row.productId !== undefined && !productIds.has(row.productId as string)) || (row.photoId !== undefined && !photoIds.has(row.photoId as string))) throw new Error('Backup is corrupt: a manual product draft is incomplete or invalid.')
  })
  return value as BackupData
}

function download(blob: Blob, filename: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.style.display = 'none'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

export async function createBackupBlob() {
  const zip = new JSZip()
  const { data, photos } = await db.transaction('r', db.tables, async () => {
    const snapshot: Record<string, unknown> = { format: 'ANOMALY_BACKUP', version: 2, exportedAt: new Date().toISOString() }
    for (const name of TABLES) snapshot[name] = await db.table(name).toArray()
    return { data: snapshot, photos: await db.photos.toArray() }
  })
  data.photos = photos.map(({ blob, ...meta }) => meta)
  zip.file('anomaly.json', JSON.stringify(data, null, 2))
  for (const photo of photos) {
    zip.file(`photos/${photo.id}.${photo.mimeType.includes('webp') ? 'webp' : 'jpg'}`, await photo.blob.arrayBuffer())
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}

export async function exportBackup() {
  download(await createBackupBlob(), `anomaly-backup-${new Date().toISOString().slice(0, 10)}.zip`)
}

export async function restoreBackup(file: File) {
  if (file.size > MAX_BACKUP_BYTES) throw new Error('Backup is too large to restore safely on this device.')
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const jsonFile = zip.file('anomaly.json')
  if (!jsonFile) throw new Error('This file is not an ANOMALY backup.')
  let parsed: unknown
  try { parsed = JSON.parse(await jsonFile.async('text')) } catch { throw new Error('Backup is corrupt: anomaly.json is not valid JSON.') }
  const data = validateBackupData(parsed)
  const photoMeta = data.photos
  const photoRecords: PhotoRecord[] = []
  for (const meta of photoMeta) {
    const entry = zip.file(`photos/${meta.id}.webp`) ?? zip.file(`photos/${meta.id}.jpg`)
    if (!entry) throw new Error(`Backup is corrupt: photo ${meta.id} is missing.`)
    const bytes = await entry.async('uint8array')
    if (!bytes.length) throw new Error(`Backup is corrupt: photo ${meta.id} is empty.`)
    const copy = new Uint8Array(bytes.byteLength)
    copy.set(bytes)
    photoRecords.push({ ...meta, blob: new Blob([copy.buffer], { type: meta.mimeType }) })
  }
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
    for (const name of TABLES) {
      const rows = data[name] as unknown[] | undefined
      if (rows?.length) await db.table(name).bulkAdd(rows)
    }
    if (photoRecords.length) await db.photos.bulkAdd(photoRecords)
  })
  await ensureDefaults()
}

const csvEscape = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
export async function exportCsv() {
  const products = await db.products.toArray()
  const observations = await db.observations.toArray()
  const header = ['observation_id', 'timestamp', 'upc', 'title', 'category', 'retailer', 'store_id', 'shelf_price', 'system_price', 'pos_price', 'decision', 'priority_score', 'anomaly_score', 'notes']
  const rows = observations.map((observation) => {
    const product = products.find((item) => item.id === observation.productId)
    return [observation.id, observation.timestamp, product?.upc, product?.title, product?.category, observation.retailerId, observation.storeLocationId, observation.shelfPrice, observation.systemPrice, observation.posPrice, observation.decision, observation.scanPriorityScore, observation.anomalyScore, observation.notes].map(csvEscape).join(',')
  })
  download(new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' }), `anomaly-observations-${new Date().toISOString().slice(0, 10)}.csv`)
}
