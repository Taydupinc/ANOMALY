import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { db } from '../src/db'
import { createBackupBlob, restoreBackup } from '../src/services/backup'

const emptyBackup = (overrides: Record<string, unknown> = {}) => ({
  format: 'ANOMALY_BACKUP', version: 1, products: [], observations: [], storeLocations: [], resaleResearch: [], researchQueue: [], demandTests: [], purchases: [], huntSessions: [], photos: [], settings: [], drafts: [], ...overrides,
})

async function backupFile(data: unknown, photo?: { path: string; bytes: Uint8Array }) {
  const zip = new JSZip()
  zip.file('anomaly.json', JSON.stringify(data))
  if (photo) zip.file(photo.path, photo.bytes)
  const bytes = await zip.generateAsync({ type: 'uint8array' })
  return new File([bytes], 'backup.zip', { type: 'application/zip' })
}

afterEach(async () => Promise.all(db.tables.map((table) => table.clear())))

describe('portable backup restore', () => {
  it('restores a valid versioned product record', async () => {
    await restoreBackup(await backupFile(emptyBackup({ products: [{ id: 'p1', upc: '123', shippable: true, sizeClass: 'small', createdAt: '2026-01-01', updatedAt: '2026-01-01' }] })))
    expect(await db.products.get('p1')).toMatchObject({ upc: '123' })
    expect(await db.settings.get('main')).toBeTruthy()
  })

  it('rejects an unknown format', async () => {
    await expect(restoreBackup(await backupFile({ format: 'OTHER', version: 1 }))).rejects.toThrow('Unsupported backup format')
  })

  it('rejects broken references before replacing existing data', async () => {
    await db.products.add({ id: 'safe', upc: 'SAFE', createdAt: '2026-01-01', updatedAt: '2026-01-01' })
    const corrupt = emptyBackup({ observations: [{ id: 'o', productId: 'missing', retailerId: 'lowes', timestamp: '2026-01-01', condition: 'unknown', flags: {}, photoIds: [], scanPriorityScore: 0, decision: 'research' }] })
    await expect(restoreBackup(await backupFile(corrupt))).rejects.toThrow('missing product')
    expect(await db.products.get('safe')).toBeTruthy()
  })

  it('rejects a missing photo file without touching the current database', async () => {
    await db.products.add({ id: 'safe', upc: 'SAFE', createdAt: '2026-01-01', updatedAt: '2026-01-01' })
    const corrupt = emptyBackup({
      products: [{ id: 'p', upc: 'PHOTO', defaultPhotoId: 'photo', createdAt: '2026-01-01', updatedAt: '2026-01-01' }],
      photos: [{ id: 'photo', productId: 'p', mimeType: 'image/webp', width: 10, height: 10, createdAt: '2026-01-01' }],
    })
    await expect(restoreBackup(await backupFile(corrupt))).rejects.toThrow('is missing')
    expect(await db.products.get('safe')).toBeTruthy()
  })

  it('round-trips photo bytes and MIME type', async () => {
    await db.products.add({ id: 'p', upc: 'PHOTO', defaultPhotoId: 'photo', createdAt: '2026-01-01', updatedAt: '2026-01-01' })
    await db.photos.add({ id: 'photo', productId: 'p', blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }), mimeType: 'image/webp', width: 10, height: 10, createdAt: '2026-01-01' })
    const backup = await createBackupBlob()
    await Promise.all(db.tables.map((table) => table.clear()))
    await restoreBackup(new File([backup], 'roundtrip.zip', { type: 'application/zip' }))
    const restored = await db.photos.get('photo')
    expect(restored?.blob.type).toBe('image/webp')
    expect([...new Uint8Array(await restored!.blob.arrayBuffer())]).toEqual([1, 2, 3])
  })

  it('round-trips manual products, discovery evidence and watch targets without a UPC', async () => {
    await db.products.add({ id: 'manual', title: 'Manual-only product', retailerSku: 'SKU-9', createdAt: '2026-01-01', updatedAt: '2026-01-01' })
    await db.productDiscoveries.add({ id: 'source', productId: 'manual', retailerId: 'lowes', discoveredAt: '2026-01-02', referencePrice: 299, salePrice: 119, photoIds: [] })
    await db.watchTargets.add({ id: 'watch', productId: 'manual', targetAcquisitionPrice: 100, preferredRetailerIds: ['lowes'], preferredStoreLocationIds: [], priority: 88, createdAt: '2026-01-02', updatedAt: '2026-01-02' })
    const backup = await createBackupBlob()
    await Promise.all(db.tables.map((table) => table.clear()))
    await restoreBackup(new File([backup], 'manual-roundtrip.zip', { type: 'application/zip' }))
    const restoredProduct = await db.products.get('manual')
    expect(restoredProduct).toMatchObject({ retailerSku: 'SKU-9' })
    expect(restoredProduct?.upc).toBeUndefined()
    expect(await db.productDiscoveries.get('source')).toMatchObject({ referencePrice: 299, salePrice: 119 })
    expect(await db.watchTargets.get('watch')).toMatchObject({ priority: 88, targetAcquisitionPrice: 100 })
  })
})
