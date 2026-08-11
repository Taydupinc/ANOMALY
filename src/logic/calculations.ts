import type { ConfidenceBand, ProfitScenario } from '../types'

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const nonNegative = (value: unknown): value is number => finite(value) && value >= 0

export function percentDifference(reference?: number, current?: number): number | undefined {
  if (!nonNegative(reference) || reference === 0 || !nonNegative(current)) return undefined
  return ((reference - current) / reference) * 100
}

export const discountFromShelf = (shelf?: number, system?: number) => percentDifference(shelf, system)
export const discountFromBaseline = (baseline?: number, acquisition?: number) => percentDifference(baseline, acquisition)

export function calculateNetProfit(resale?: number, acquisition?: number, fees = 0, shipping = 0, packaging = 0, transport = 0) {
  if (![resale, acquisition, fees, shipping, packaging, transport].every(nonNegative)) return undefined
  return resale! - acquisition! - fees - shipping - packaging - transport
}

export function calculateRoi(netProfit?: number, acquisition?: number) {
  if (!finite(netProfit) || !nonNegative(acquisition) || acquisition === 0) return undefined
  return (netProfit / acquisition) * 100
}

export function buildProfitScenario(args: Omit<ProfitScenario, 'netProfit' | 'roi'>): ProfitScenario {
  const netProfit = calculateNetProfit(args.resaleValue, args.acquisitionCost, args.fees, args.shipping, args.packaging, args.transport)
  return { ...args, netProfit, roi: calculateRoi(netProfit, args.acquisitionCost) }
}

export function researchAge(researchedAt?: string, now = new Date()): 'FRESH' | 'AGING' | 'STALE' | 'UNKNOWN' {
  if (!researchedAt) return 'UNKNOWN'
  const then = new Date(researchedAt)
  if (Number.isNaN(then.getTime())) return 'UNKNOWN'
  const days = (now.getTime() - then.getTime()) / 86_400_000
  if (days < -1 / 24) return 'UNKNOWN'
  if (days <= 7) return 'FRESH'
  if (days <= 21) return 'AGING'
  return 'STALE'
}

export function confidenceBand(samples: number): ConfidenceBand {
  if (!Number.isFinite(samples) || samples < 5) return 'insufficient'
  if (samples < 15) return 'low'
  if (samples < 40) return 'moderate'
  return 'stronger'
}

export const median = (values: number[]): number | undefined => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!sorted.length) return undefined
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export const money = (value?: number) => finite(value) ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value) : 'UNKNOWN'
export const pct = (value?: number) => finite(value) ? `${Math.round(value)}%` : 'UNKNOWN'
