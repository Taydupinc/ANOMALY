import { db, nowIso } from '../db'
import type { Product, WatchTarget } from '../types'

const normalized = (value?: string) => value?.trim().toLocaleLowerCase().replace(/[^a-z0-9]+/g, '') ?? ''
const unique = (values: Array<string | undefined>) => [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))]

export function productLabel(product: Product) {
  return product.title?.trim() || product.modelNumber?.trim() || product.retailerSku?.trim() || (product.upc ? `Barcode ${product.upc}` : 'Unidentified product')
}

export function bestProductIdentifier(product: Product) {
  const upc = product.upc?.trim()
  const model = product.modelNumber?.trim()
  const brandModel = product.manufacturer?.trim() && model ? `${product.manufacturer.trim()} ${model}` : ''
  const title = product.title?.trim()
  return upc || model || brandModel || title || product.retailerSku?.trim() || ''
}

export function findLinkCandidates(products: Product[], modelNumber?: string, retailerSku?: string, search?: string) {
  const model = normalized(modelNumber)
  const sku = normalized(retailerSku)
  const query = normalized(search)
  return products.filter((product) => !product.upc).map((product) => {
    const exactModel = Boolean(model && normalized(product.modelNumber) === model)
    const exactSku = Boolean(sku && normalized(product.retailerSku) === sku)
    const searchable = normalized([product.title, product.manufacturer, product.modelNumber, product.retailerSku].filter(Boolean).join(' '))
    const selectedBySearch = Boolean(query && searchable.includes(query))
    return { product, exactModel, exactSku, selectedBySearch }
  }).filter((candidate) => candidate.exactModel || candidate.exactSku || candidate.selectedBySearch).sort((a, b) => Number(b.exactModel || b.exactSku) - Number(a.exactModel || a.exactSku))
}

function mergeWatchTargets(target: WatchTarget | undefined, source: WatchTarget | undefined): WatchTarget | undefined {
  if (!target) return source
  if (!source) return target
  return {
    ...target,
    targetAcquisitionPrice: target.targetAcquisitionPrice ?? source.targetAcquisitionPrice,
    maximumAcquisitionPrice: target.maximumAcquisitionPrice ?? source.maximumAcquisitionPrice,
    targetProfit: target.targetProfit ?? source.targetProfit,
    preferredRetailerIds: unique([...target.preferredRetailerIds, ...source.preferredRetailerIds]),
    preferredStoreLocationIds: unique([...target.preferredStoreLocationIds, ...source.preferredStoreLocationIds]),
    notes: unique([target.notes, source.notes]).join('\n') || undefined,
    priority: Math.max(target.priority, source.priority),
    createdAt: target.createdAt < source.createdAt ? target.createdAt : source.createdAt,
    updatedAt: nowIso(),
  }
}

export async function linkBarcodeToProduct(productId: string, barcode: string) {
  const clean = barcode.trim()
  if (!clean) throw new Error('A scanned barcode is required.')
  const existing = await db.products.where('upc').equals(clean).first()
  if (existing && existing.id !== productId) throw new Error('That barcode is already linked to another product.')
  const updated = await db.products.update(productId, { upc: clean, updatedAt: nowIso() })
  if (!updated) throw new Error('The selected product no longer exists.')
}

export async function mergeProducts(sourceId: string, targetId: string) {
  if (sourceId === targetId) throw new Error('Choose two different products.')
  await db.transaction('rw', db.tables, async () => {
    const [source, target, sourceWatch, targetWatch] = await Promise.all([
      db.products.get(sourceId), db.products.get(targetId), db.watchTargets.where('productId').equals(sourceId).first(), db.watchTargets.where('productId').equals(targetId).first(),
    ])
    if (!source || !target) throw new Error('One of the selected products no longer exists.')

    const primaryUpc = target.upc ?? source.upc
    const alternateBarcodes = unique([...(target.alternateBarcodes ?? []), ...(source.alternateBarcodes ?? []), target.upc, source.upc]).filter((value) => value !== primaryUpc)
    const primarySku = target.retailerSku ?? source.retailerSku
    const alternateRetailerSkus = unique([...(target.alternateRetailerSkus ?? []), ...(source.alternateRetailerSkus ?? []), target.retailerSku, source.retailerSku]).filter((value) => value !== primarySku)
    const mergedProduct: Product = {
      ...target,
      upc: primaryUpc,
      alternateBarcodes: alternateBarcodes.length ? alternateBarcodes : undefined,
      retailerSku: primarySku,
      alternateRetailerSkus: alternateRetailerSkus.length ? alternateRetailerSkus : undefined,
      sourceReferences: unique([...(target.sourceReferences ?? []), ...(source.sourceReferences ?? [])]),
      manufacturer: target.manufacturer ?? source.manufacturer,
      modelNumber: target.modelNumber ?? source.modelNumber,
      title: target.title ?? source.title,
      category: target.category ?? source.category,
      subcategory: target.subcategory ?? source.subcategory,
      defaultPhotoId: target.defaultPhotoId ?? source.defaultPhotoId,
      shippable: target.shippable ?? source.shippable,
      sizeClass: target.sizeClass ?? source.sizeClass,
      notes: unique([target.notes, source.notes]).join('\n') || undefined,
      createdAt: target.createdAt < source.createdAt ? target.createdAt : source.createdAt,
      updatedAt: nowIso(),
    }

    if (source.upc) await db.products.update(sourceId, { upc: undefined })
    const scannerDraft = await db.drafts.get('scanner')
    await Promise.all([
      db.observations.where('productId').equals(sourceId).modify({ productId: targetId }),
      db.resaleResearch.where('productId').equals(sourceId).modify({ productId: targetId }),
      db.researchQueue.where('productId').equals(sourceId).modify({ productId: targetId }),
      db.demandTests.where('productId').equals(sourceId).modify({ productId: targetId }),
      db.purchases.where('productId').equals(sourceId).modify({ productId: targetId }),
      db.photos.where('productId').equals(sourceId).modify({ productId: targetId }),
      db.productDiscoveries.where('productId').equals(sourceId).modify({ productId: targetId }),
      scannerDraft?.productId === sourceId ? db.drafts.update('scanner', { productId: targetId }) : Promise.resolve(0),
      db.manualDrafts.where('productId').equals(sourceId).modify({ productId: targetId }),
    ])

    const mergedWatch = mergeWatchTargets(targetWatch, sourceWatch)
    if (targetWatch && sourceWatch) {
      await db.watchTargets.delete(sourceWatch.id)
      await db.watchTargets.put({ ...mergedWatch!, id: targetWatch.id, productId: targetId })
    } else if (sourceWatch) {
      await db.watchTargets.put({ ...sourceWatch, productId: targetId, updatedAt: nowIso() })
    }
    await db.products.put(mergedProduct)
    await db.products.delete(sourceId)
  })
}
