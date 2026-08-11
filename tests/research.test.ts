import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db'
import { openOrQueue, queueResearchTask, searchUrl } from '../src/services/research'
import type { Product } from '../src/types'

const product: Product = { id: 'p', upc: '012345678905', manufacturer: 'Acme', modelNumber: 'ABC 100', title: 'Widget', createdAt: '2026-01-01', updatedAt: '2026-01-01' }

afterEach(async () => {
  vi.unstubAllGlobals()
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('external research links', () => {
  it('builds encoded sold, marketplace, and direct retailer searches', () => {
    expect(searchUrl('ebay', product)).toContain('_nkw=012345678905&LH_Sold=1&LH_Complete=1')
    expect(searchUrl('facebook', product)).toBe('https://www.facebook.com/marketplace/search/?query=012345678905')
    expect(searchUrl('retailer', product, 'lowes')).toBe('https://www.lowes.com/search?searchTerm=012345678905')
  })

  it('uses a generic site-search fallback for retailers without durable templates', () => {
    expect(searchUrl('retailer', product, 'ross')).toContain(encodeURIComponent('site:rossstores.com 012345678905'))
  })

  it('falls back from missing UPC to exact model and then exact title', () => {
    const withoutUpc = { ...product, upc: undefined }
    expect(searchUrl('web', withoutUpc)).toBe('https://www.google.com/search?q=ABC%20100')
    expect(searchUrl('web', { ...withoutUpc, modelNumber: undefined })).toBe('https://www.google.com/search?q=Widget')
  })

  it('queues exactly one task while offline', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    await expect(openOrQueue('ebay', product, 'lowes')).resolves.toBe('queued')
    await expect(openOrQueue('ebay', product, 'lowes')).resolves.toBe('queued')
    expect(await db.researchQueue.count()).toBe(1)
  })

  it('supports deduplicated local price-verification tasks', async () => {
    await queueResearchTask(product.id, 'verify-system-price', 'lowes')
    await queueResearchTask(product.id, 'verify-system-price', 'lowes')
    await queueResearchTask(product.id, 'verify-pos-price', 'lowes')
    expect(await db.researchQueue.count()).toBe(2)
  })

  it('queues when a browser blocks the popup', async () => {
    vi.stubGlobal('navigator', { onLine: true })
    vi.stubGlobal('window', { open: vi.fn(() => null) })
    await expect(openOrQueue('facebook', product)).resolves.toBe('queued')
    expect(await db.researchQueue.count()).toBe(1)
  })

  it('opens a secured blank tab before navigating to an online search', async () => {
    const replace = vi.fn()
    const opened = { opener: {} as unknown, location: { replace } }
    const open = vi.fn(() => opened)
    vi.stubGlobal('navigator', { onLine: true })
    vi.stubGlobal('window', { open })
    await expect(openOrQueue('upc', product)).resolves.toBe('opened')
    expect(open).toHaveBeenCalledWith('about:blank', '_blank')
    expect(opened.opener).toBeNull()
    expect(replace).toHaveBeenCalledWith('https://www.google.com/search?q=012345678905')
  })
})
