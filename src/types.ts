export type UUID = string
export type SizeClass = 'small' | 'car' | 'large-car' | 'trailer'
export type ItemCondition = 'unknown' | 'new' | 'open-box' | 'display' | 'damaged-box' | 'other'
export type Decision = 'research' | 'scan-store-app' | 'pass' | 'watch' | 'buy-candidate' | 'bought' | 'listed' | 'sold' | 'personal-deal'
export type RetailerMode = 'anomaly-hunt' | 'off-price-flip' | 'hybrid-decor'
export type Liquidity = 'very-low' | 'low' | 'medium' | 'high' | 'very-high'
export type ConfidenceBand = 'insufficient' | 'low' | 'moderate' | 'stronger'

export interface Product {
  id: UUID
  upc?: string
  alternateBarcodes?: string[]
  retailerSku?: string
  alternateRetailerSkus?: string[]
  sourceReferences?: string[]
  manufacturer?: string
  modelNumber?: string
  title?: string
  category?: string
  subcategory?: string
  defaultPhotoId?: UUID
  shippable?: boolean
  sizeClass?: SizeClass
  notes?: string
  createdAt: string
  updatedAt: string
}

export interface ProductDiscovery {
  id: UUID
  productId: UUID
  retailerId?: string
  storeLocationId?: UUID
  sourceUrl?: string
  discoveredAt: string
  referencePrice?: number
  salePrice?: number
  photoIds: UUID[]
  notes?: string
}

export interface WatchTarget {
  id: UUID
  productId: UUID
  targetAcquisitionPrice?: number
  maximumAcquisitionPrice?: number
  targetProfit?: number
  preferredRetailerIds: string[]
  preferredStoreLocationIds: UUID[]
  notes?: string
  priority: number
  createdAt: string
  updatedAt: string
}

export interface ObservationFlags {
  lastUnit: boolean
  oldPackaging: boolean
  clearanceTag: boolean
  discontinuedSuspected: boolean
  displayModel: boolean
  absentOnlineSuspected: boolean
  unusualShelfPlacement: boolean
  seasonal: boolean
  replacementModelSuspected: boolean
}

export interface Observation {
  id: UUID
  productId: UUID
  retailerId: string
  storeLocationId?: UUID
  huntSessionId?: UUID
  timestamp: string
  shelfPrice?: number
  systemPrice?: number
  posPrice?: number
  quantitySeen?: number
  condition: ItemCondition
  flags: ObservationFlags
  photoIds: UUID[]
  scanPriorityScore: number
  anomalyScore?: number
  decision: Decision
  passReason?: string
  personalUseful?: boolean
  personalKnownPrice?: number
  personalAcquisitionPrice?: number
  notes?: string
}

export interface Retailer {
  id: string
  name: string
  mode: RetailerMode
  domain?: string
}

export interface StoreLocation {
  id: UUID
  retailerId: string
  nickname: string
  storeNumber?: string
  city: string
  distanceMiles?: number
  notes?: string
  active: boolean
}

export interface ResaleResearch {
  id: UUID
  productId: UUID
  researchedAt: string
  ebayMedianSold?: number
  ebayLowSold?: number
  ebayHighSold?: number
  ebaySoldExamples?: number
  ebayActiveListings?: number
  facebookTypicalAsk?: number
  facebookLocalLow?: number
  facebookLocalHigh?: number
  facebookComparableListings?: number
  staleListingCount?: number
  conservativeLocalValue?: number
  expectedLocalValue?: number
  aggressiveLocalValue?: number
  confidence: number
  liquidity: Liquidity
  expectedTimeToSale: '<24h' | '1-3 days' | '4-7 days' | '1-3 weeks' | '3+ weeks'
  notes?: string
}

export interface ManualProductDraft {
  id: 'research'
  updatedAt: string
  productId?: UUID
  sourceId?: UUID
  researchId?: UUID
  photoId?: UUID
  payload: Record<string, unknown>
}

export type ResearchTaskType = 'identify-item' | 'retailer-lookup' | 'ebay-comps' | 'facebook-comps' | 'verify-system-price' | 'verify-pos-price'
export interface ResearchQueueItem {
  id: UUID
  productId: UUID
  task: ResearchTaskType
  retailerId?: string
  createdAt: string
  completedAt?: string
}

export interface DemandTest {
  id: UUID
  productId: UUID
  testDate: string
  proposedAsk: number
  channel: string
  views?: number
  messages: number
  seriousBuyers: number
  offers: number
  firstInquiryHours?: number
  durationHours: number
  outcome: string
  notes?: string
}

export interface Purchase {
  id: UUID
  productId: UUID
  observationId?: UUID
  storeLocationId?: UUID
  acquisitionDate: string
  acquisitionCost: number
  quantity: number
  transportCost?: number
  listedAt?: string
  listingPrice?: number
  saleChannel?: string
  soldAt?: string
  finalSalePrice?: number
  shipping?: number
  fees?: number
  packaging?: number
  netProfit?: number
  daysToSale?: number
}

export interface HuntSession {
  id: UUID
  retailerId: string
  storeLocationId?: UUID
  startedAt: string
  endedAt?: string
}

export interface PhotoRecord {
  id: UUID
  productId: UUID
  observationId?: UUID
  blob: Blob
  mimeType: string
  width: number
  height: number
  createdAt: string
}

export interface AppSettings {
  id: 'main'
  maxExposure: number
  lowPriceProfitTarget: number
  lowPriceRoiTarget: number
  highPriceThreshold: number
  highPriceProfitTarget: number
  healthyRoi: number
  searchRadiusMiles: number
  transport: 'large-car' | 'small-trailer'
  facebookFeeRate: number
  ebayFeeRate: number
  defaultShipping: number
  defaultPackaging: number
  minSamples: number
}

export interface DraftObservation {
  id: 'scanner'
  updatedAt: string
  upc?: string
  isUnknown?: boolean
  productId?: UUID
  title?: string
  modelNumber?: string
  retailerSku?: string
  category?: string
  retailerId?: string
  storeLocationId?: UUID
  shelfPrice?: number
  systemPrice?: number
  posPrice?: number
  quantitySeen?: number
  condition?: ItemCondition
  flags?: ObservationFlags
  photoId?: UUID
  notes?: string
}

export interface ScoreComponent {
  label: string
  points: number
  detail: string
}

export interface ScoreResult {
  score: number
  action: 'RESEARCH' | 'SCAN STORE APP' | 'WATCH' | 'BUY CANDIDATE'
  components: ScoreComponent[]
}

export interface ProfitScenario {
  channel: 'facebook' | 'ebay'
  resaleValue?: number
  acquisitionCost?: number
  fees: number
  shipping: number
  packaging: number
  transport: number
  netProfit?: number
  roi?: number
}

export const emptyFlags = (): ObservationFlags => ({
  lastUnit: false,
  oldPackaging: false,
  clearanceTag: false,
  discontinuedSuspected: false,
  displayModel: false,
  absentOnlineSuspected: false,
  unusualShelfPlacement: false,
  seasonal: false,
  replacementModelSuspected: false,
})
