import type { AppSettings, Observation, Product, ResaleResearch, ScoreComponent, ScoreResult, StoreLocation } from '../types'
import { calculateNetProfit, calculateRoi, researchAge } from './calculations'

const liquidityPoints: Record<string, number> = { 'very-low': -8, low: -3, medium: 5, high: 10, 'very-high': 14 }

interface ScoreInput {
  product?: Product
  observation?: Partial<Observation>
  research?: ResaleResearch
  location?: StoreLocation
  settings: AppSettings
  historicalAnomalyRate?: number
  historicalSamples?: number
  demandResponseRate?: number
}

export function scoreScan(input: ScoreInput): ScoreResult {
  const components: ScoreComponent[] = []
  const add = (label: string, points: number, detail: string) => components.push({ label, points, detail })
  const { observation, research, product, location, settings } = input
  const price = observation?.posPrice ?? observation?.systemPrice ?? observation?.shelfPrice

  if (research?.aggressiveLocalValue !== undefined && Number.isFinite(research.aggressiveLocalValue) && research.aggressiveLocalValue >= 0) {
    const value = research.conservativeLocalValue ?? research.aggressiveLocalValue
    add('Known resale ceiling', Math.min(18, Math.round(value / 25)), `User research records a market-value range up to $${research.aggressiveLocalValue.toFixed(0)}.`)
  } else add('Resale value', 0, 'UNKNOWN — no value was inferred.')

  if (research) {
    const confidence = Math.max(0, Math.min(100, Number.isFinite(research.confidence) ? research.confidence : 0))
    add('Liquidity', liquidityPoints[research.liquidity] ?? 0, `User-rated ${research.liquidity?.replace('-', ' ') || 'unknown'} liquidity.`)
    add('Research confidence', Math.round((confidence - 50) / 8), `${confidence}/100 user-entered confidence.`)
    const age = researchAge(research.researchedAt)
    add('Research freshness', age === 'FRESH' ? 6 : age === 'AGING' ? 1 : age === 'STALE' ? -6 : 0, `${age} research.`)
  } else {
    add('Price knowledge gap', 12, 'No resale research exists; outside research could reduce uncertainty.')
  }

  if (price !== undefined && research?.conservativeLocalValue !== undefined) {
    const profit = calculateNetProfit(research.conservativeLocalValue, price)
    const roi = calculateRoi(profit, price)
    if (profit !== undefined) add('Expected profit', Math.max(-15, Math.min(20, Math.round(profit / 5))), `$${profit.toFixed(0)} conservative gross profit before channel costs.`)
    if (roi !== undefined) add('ROI', Math.max(-10, Math.min(14, Math.round((roi - settings.healthyRoi) / 8))), `${Math.round(roi)}% conservative ROI before channel costs.`)
    if (price > settings.maxExposure) add('Capital exposure', -18, `$${price.toFixed(0)} exceeds the $${settings.maxExposure} normal exposure setting.`)
  } else add('Purchase economics', 0, 'UNKNOWN until both acquisition price and researched value are entered.')

  const flags = observation?.flags
  if (flags?.lastUnit) add('Last unit', 5, 'Observed last-unit flag.')
  if (flags?.oldPackaging) add('Old packaging', 5, 'Observed old-packaging flag; this is a clue, not proof of lifecycle status.')
  if (flags?.clearanceTag) add('Clearance tag', 7, 'Visible clearance tag recorded.')
  if (flags?.seasonal) add('Seasonal', 3, 'Seasonal flag recorded; timing may matter.')
  if (flags?.displayModel || observation?.condition === 'display' || observation?.condition === 'open-box') add('Condition friction', -7, 'Display/open-box condition can reduce resale value.')
  if (flags?.discontinuedSuspected || flags?.replacementModelSuspected) add('Lifecycle suspicion', 3, 'User marked a suspicion; it remains unverified.')

  if ((input.historicalSamples ?? 0) >= Math.max(5, settings.minSamples) && input.historicalAnomalyRate !== undefined && Number.isFinite(input.historicalAnomalyRate) && input.historicalAnomalyRate >= 0 && input.historicalAnomalyRate <= 1) {
    add('Local anomaly history', Math.round((input.historicalAnomalyRate - 0.2) * 20), `${Math.round(input.historicalAnomalyRate * 100)}% across ${input.historicalSamples} relevant observations.`)
  } else add('Local anomaly history', 0, 'Insufficient samples; no statistical boost applied.')

  if (input.demandResponseRate !== undefined) add('Demand-test signal', Math.round(input.demandResponseRate * 8), `${Math.round(input.demandResponseRate * 100)}% historical message rate.`)
  if (product?.sizeClass === 'large-car') add('Transport friction', settings.transport === 'small-trailer' ? -2 : -7, 'Large-car item adds handling friction.')
  if (product?.sizeClass === 'trailer') add('Transport friction', settings.transport === 'small-trailer' ? -8 : -18, 'Trailer-size item conflicts with normal transport.')
  if ((location?.distanceMiles ?? 0) > settings.searchRadiusMiles) add('Travel distance', -10, `${location!.distanceMiles} miles exceeds the ${settings.searchRadiusMiles}-mile radius.`)

  const raw = 48 + components.reduce((sum, component) => sum + component.points, 0)
  const score = Math.max(0, Math.min(100, Math.round(raw)))
  const action = score >= 82 && price !== undefined && research?.conservativeLocalValue !== undefined ? 'BUY CANDIDATE' : score >= 68 ? 'SCAN STORE APP' : score >= 48 ? 'RESEARCH' : 'WATCH'
  return { score, action, components }
}

export function meetsPurchaseThreshold(acquisition: number, profit: number, roi: number, settings: AppSettings) {
  if (![acquisition, profit, roi].every((n) => Number.isFinite(n) && n >= 0)) return false
  if (acquisition > settings.maxExposure) return false
  if (acquisition >= settings.highPriceThreshold) return profit >= settings.highPriceProfitTarget && roi >= settings.healthyRoi
  if (acquisition < 75) return profit >= settings.lowPriceProfitTarget && roi >= settings.lowPriceRoiTarget
  return profit >= settings.lowPriceProfitTarget * 2 && roi >= settings.healthyRoi
}
