import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { db } from '../src/db'
import { deletePhotoIfUnreferenced } from '../src/services/photos'

const stamp = '2026-08-11T12:00:00.000Z'

afterEach(async () => Promise.all(db.tables.map((table) => table.clear())))

describe('local photo reference safety', () => {
  it('preserves blobs referenced by manual discovery evidence', async () => {
    await db.products.add({ id: 'product', title: 'Manual product', createdAt: stamp, updatedAt: stamp })
    await db.photos.add({ id: 'photo', productId: 'product', blob: new Blob([new Uint8Array([1])], { type: 'image/webp' }), mimeType: 'image/webp', width: 1, height: 1, createdAt: stamp })
    await db.productDiscoveries.add({ id: 'source', productId: 'product', discoveredAt: stamp, photoIds: ['photo'] })
    await deletePhotoIfUnreferenced('photo')
    expect(await db.photos.get('photo')).toBeTruthy()
  })

  it('preserves a manual-draft photo and removes a truly orphaned blob', async () => {
    await db.products.add({ id: 'product', title: 'Manual product', createdAt: stamp, updatedAt: stamp })
    await db.photos.add({ id: 'photo', productId: 'product', blob: new Blob([new Uint8Array([1])], { type: 'image/webp' }), mimeType: 'image/webp', width: 1, height: 1, createdAt: stamp })
    await db.manualDrafts.add({ id: 'research', productId: 'product', photoId: 'photo', updatedAt: stamp, payload: {} })
    await deletePhotoIfUnreferenced('photo')
    expect(await db.photos.get('photo')).toBeTruthy()
    await db.manualDrafts.delete('research')
    await deletePhotoIfUnreferenced('photo')
    expect(await db.photos.get('photo')).toBeUndefined()
  })
})
