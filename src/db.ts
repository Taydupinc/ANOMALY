import Dexie, { type EntityTable } from 'dexie'
import type { AppSettings, DemandTest, DraftObservation, HuntSession, ManualProductDraft, Observation, PhotoRecord, Product, ProductDiscovery, Purchase, ResearchQueueItem, ResaleResearch, StoreLocation, WatchTarget } from './types'

export const defaultSettings: AppSettings = {
  id: 'main',
  maxExposure: 300,
  lowPriceProfitTarget: 20,
  lowPriceRoiTarget: 75,
  highPriceThreshold: 150,
  highPriceProfitTarget: 75,
  healthyRoi: 40,
  searchRadiusMiles: 35,
  transport: 'large-car',
  facebookFeeRate: 0,
  ebayFeeRate: 13.25,
  defaultShipping: 0,
  defaultPackaging: 0,
  minSamples: 5,
}

const nonNegative = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback

export function sanitizeSettings(value?: Partial<AppSettings>): AppSettings {
  return {
    ...defaultSettings,
    ...value,
    id: 'main',
    maxExposure: nonNegative(value?.maxExposure, defaultSettings.maxExposure),
    lowPriceProfitTarget: nonNegative(value?.lowPriceProfitTarget, defaultSettings.lowPriceProfitTarget),
    lowPriceRoiTarget: nonNegative(value?.lowPriceRoiTarget, defaultSettings.lowPriceRoiTarget),
    highPriceThreshold: nonNegative(value?.highPriceThreshold, defaultSettings.highPriceThreshold),
    highPriceProfitTarget: nonNegative(value?.highPriceProfitTarget, defaultSettings.highPriceProfitTarget),
    healthyRoi: nonNegative(value?.healthyRoi, defaultSettings.healthyRoi),
    searchRadiusMiles: nonNegative(value?.searchRadiusMiles, defaultSettings.searchRadiusMiles),
    facebookFeeRate: Math.min(100, nonNegative(value?.facebookFeeRate, defaultSettings.facebookFeeRate)),
    ebayFeeRate: Math.min(100, nonNegative(value?.ebayFeeRate, defaultSettings.ebayFeeRate)),
    defaultShipping: nonNegative(value?.defaultShipping, defaultSettings.defaultShipping),
    defaultPackaging: nonNegative(value?.defaultPackaging, defaultSettings.defaultPackaging),
    minSamples: Math.max(5, Math.floor(nonNegative(value?.minSamples, defaultSettings.minSamples))),
    transport: value?.transport === 'small-trailer' ? 'small-trailer' : 'large-car',
  }
}

class AnomalyDatabase extends Dexie {
  products!: EntityTable<Product, 'id'>
  observations!: EntityTable<Observation, 'id'>
  storeLocations!: EntityTable<StoreLocation, 'id'>
  resaleResearch!: EntityTable<ResaleResearch, 'id'>
  researchQueue!: EntityTable<ResearchQueueItem, 'id'>
  demandTests!: EntityTable<DemandTest, 'id'>
  purchases!: EntityTable<Purchase, 'id'>
  huntSessions!: EntityTable<HuntSession, 'id'>
  photos!: EntityTable<PhotoRecord, 'id'>
  settings!: EntityTable<AppSettings, 'id'>
  drafts!: EntityTable<DraftObservation, 'id'>
  productDiscoveries!: EntityTable<ProductDiscovery, 'id'>
  watchTargets!: EntityTable<WatchTarget, 'id'>
  manualDrafts!: EntityTable<ManualProductDraft, 'id'>

  constructor() {
    super('anomaly-local-v1')
    this.version(1).stores({
      products: 'id, &upc, title, category, updatedAt',
      observations: 'id, productId, retailerId, storeLocationId, timestamp, decision',
      storeLocations: 'id, retailerId, active',
      resaleResearch: 'id, productId, researchedAt',
      researchQueue: 'id, productId, task, completedAt, createdAt',
      demandTests: 'id, productId, testDate',
      purchases: 'id, productId, storeLocationId, acquisitionDate, soldAt',
      huntSessions: 'id, retailerId, storeLocationId, startedAt, endedAt',
      photos: 'id, productId, observationId, createdAt',
      settings: 'id',
      drafts: 'id, updatedAt',
    })
    this.version(2).stores({
      products: 'id, &upc, title, category, updatedAt',
    }).upgrade(async (transaction) => {
      await transaction.table<Product>('products').toCollection().modify((product) => {
        if (!product.notes?.startsWith('DEMO DATA')) {
          delete product.shippable
          delete product.sizeClass
        }
      })
    })
    this.version(3).stores({
      products: 'id, &upc, retailerSku, title, category, updatedAt',
      productDiscoveries: 'id, productId, retailerId, storeLocationId, discoveredAt',
      watchTargets: 'id, &productId, priority, updatedAt',
      manualDrafts: 'id, productId, updatedAt',
    })
  }
}

export const db = new AnomalyDatabase()

export async function ensureDefaults() {
  const saved = await db.settings.get('main')
  const safe = sanitizeSettings(saved)
  if (!saved || JSON.stringify(saved) !== JSON.stringify(safe)) await db.settings.put(safe)
}

export const uid = () => crypto.randomUUID()
export const nowIso = () => new Date().toISOString()

export async function databaseHealth() {
  const [products, observations, photos, queue] = await Promise.all([
    db.products.count(), db.observations.count(), db.photos.count(), db.researchQueue.filter((item) => !item.completedAt).count(),
  ])
  const photoBytes = (await db.photos.toArray()).reduce((sum, photo) => sum + photo.blob.size, 0)
  return { products, observations, photos, queue, photoBytes }
}
