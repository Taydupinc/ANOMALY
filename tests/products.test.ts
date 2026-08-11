import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { db } from '../src/db'
import { findLinkCandidates, linkBarcodeToProduct, mergeProducts } from '../src/logic/products'
import { emptyFlags, type Product } from '../src/types'

const stamp = '2026-08-11T12:00:00.000Z'
const product = (id: string, values: Partial<Product> = {}): Product => ({ id, createdAt: stamp, updatedAt: stamp, ...values })

afterEach(async () => Promise.all(db.tables.map((table) => table.clear())))

describe('manual products and scanned barcode linking', () => {
  it('finds only exact model/SKU matches unless the owner searches explicitly', () => {
    const products = [
      product('exact', { modelNumber: 'ABC-100', retailerSku: 'SKU 77', title: 'Cordless Tool' }),
      product('fuzzy', { modelNumber: 'ABC-101', title: 'Cordless Toolkit' }),
      product('linked', { upc: '123', modelNumber: 'ABC-100' }),
    ]
    expect(findLinkCandidates(products, 'abc 100').map((item) => item.product.id)).toEqual(['exact'])
    expect(findLinkCandidates(products, undefined, 'sku-77').map((item) => item.product.id)).toEqual(['exact'])
    expect(findLinkCandidates(products, undefined, undefined, 'toolkit').map((item) => item.product.id)).toEqual(['fuzzy'])
  })

  it('links a scanned barcode only after an explicit product choice and rejects collisions', async () => {
    await db.products.bulkAdd([product('manual', { title: 'Manual product' }), product('other', { upc: '999', title: 'Other' })])
    await linkBarcodeToProduct('manual', '123456789012')
    expect((await db.products.get('manual'))?.upc).toBe('123456789012')
    await expect(linkBarcodeToProduct('manual', '999')).rejects.toThrow('already linked')
  })
})

describe('duplicate product merge', () => {
  it('preserves history, photos, discoveries, research and watch data', async () => {
    await db.products.bulkAdd([
      product('target', { upc: '111', title: 'Keep title', retailerSku: 'A', sourceReferences: ['https://a.example'] }),
      product('source', { upc: '222', modelNumber: 'M-2', retailerSku: 'B', notes: 'Source notes', sourceReferences: ['https://b.example'], defaultPhotoId: 'photo' }),
    ])
    await db.observations.add({ id: 'observation', productId: 'source', retailerId: 'lowes', timestamp: stamp, condition: 'unknown', flags: emptyFlags(), photoIds: ['photo'], scanPriorityScore: 50, decision: 'research' })
    await db.resaleResearch.add({ id: 'research', productId: 'source', researchedAt: stamp, conservativeLocalValue: 210, confidence: 60, liquidity: 'medium', expectedTimeToSale: '1-3 weeks' })
    await db.productDiscoveries.add({ id: 'discovery', productId: 'source', retailerId: 'lowes', discoveredAt: stamp, referencePrice: 299, photoIds: ['photo'] })
    await db.photos.add({ id: 'photo', productId: 'source', blob: new Blob([new Uint8Array([1, 2])], { type: 'image/webp' }), mimeType: 'image/webp', width: 10, height: 10, createdAt: stamp })
    await db.purchases.add({ id: 'sale', productId: 'source', acquisitionDate: stamp, acquisitionCost: 100, quantity: 1, soldAt: stamp, finalSalePrice: 200, netProfit: 100 })
    await db.watchTargets.bulkAdd([
      { id: 'target-watch', productId: 'target', targetAcquisitionPrice: 119, preferredRetailerIds: ['lowes'], preferredStoreLocationIds: [], priority: 80, createdAt: stamp, updatedAt: stamp },
      { id: 'source-watch', productId: 'source', maximumAcquisitionPrice: 130, targetProfit: 90, preferredRetailerIds: ['home-depot'], preferredStoreLocationIds: ['store'], notes: 'Look in aisle 4', priority: 88, createdAt: stamp, updatedAt: stamp },
    ])

    await mergeProducts('source', 'target')

    const merged = await db.products.get('target')
    expect(await db.products.get('source')).toBeUndefined()
    expect(merged).toMatchObject({ upc: '111', modelNumber: 'M-2', retailerSku: 'A', defaultPhotoId: 'photo' })
    expect(merged?.alternateBarcodes).toContain('222')
    expect(merged?.alternateRetailerSkus).toContain('B')
    expect(merged?.sourceReferences).toEqual(['https://a.example', 'https://b.example'])
    expect((await db.observations.get('observation'))?.productId).toBe('target')
    expect((await db.resaleResearch.get('research'))?.productId).toBe('target')
    expect((await db.productDiscoveries.get('discovery'))?.productId).toBe('target')
    expect((await db.photos.get('photo'))?.productId).toBe('target')
    expect((await db.purchases.get('sale'))?.productId).toBe('target')
    expect(await db.watchTargets.count()).toBe(1)
    expect(await db.watchTargets.where('productId').equals('target').first()).toMatchObject({ targetAcquisitionPrice: 119, maximumAcquisitionPrice: 130, targetProfit: 90, priority: 88, preferredRetailerIds: ['lowes', 'home-depot'], preferredStoreLocationIds: ['store'] })
  })
})
