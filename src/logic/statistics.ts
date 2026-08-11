import type { Observation, Product, Purchase } from '../types'
import { calculateRoi, confidenceBand, median } from './calculations'

const hasKnownAnomaly = (observation: Observation) => typeof observation.anomalyScore === 'number' && Number.isFinite(observation.anomalyScore)

export function anomalyHit(observation: Observation) {
  return hasKnownAnomaly(observation) && observation.anomalyScore! >= 50
}

export function summarize(products: Product[], observations: Observation[], purchases: Purchase[]) {
  const sold = purchases.filter((item) => item.soldAt)
  const open = purchases.filter((item) => !item.soldAt)
  const scoredObservations = observations.filter(hasKnownAnomaly)
  const roiValues = sold.flatMap((item) => {
    if (typeof item.netProfit !== 'number' || !Number.isFinite(item.netProfit)) return []
    const exposure = item.acquisitionCost * item.quantity + (item.transportCost ?? 0)
    const roi = calculateRoi(item.netProfit, exposure)
    return roi === undefined ? [] : [roi]
  })
  const saleDays = sold.flatMap((item) => typeof item.daysToSale === 'number' && Number.isFinite(item.daysToSale) && item.daysToSale >= 0 ? [item.daysToSale] : [])
  const knownNetProfits = sold.flatMap((item) => typeof item.netProfit === 'number' && Number.isFinite(item.netProfit) ? [item.netProfit] : [])
  const grossProfitValues = sold.flatMap((item) => typeof item.finalSalePrice === 'number' && Number.isFinite(item.finalSalePrice) ? [item.finalSalePrice - item.acquisitionCost * item.quantity] : [])
  const realized = sold.length === 0 ? 0 : knownNetProfits.length === sold.length ? knownNetProfits.reduce((sum, value) => sum + value, 0) : undefined
  const capital = open.reduce((sum, item) => sum + item.acquisitionCost * item.quantity, 0)
  const hits = scoredObservations.filter(anomalyHit).length
  return {
    products: products.length,
    observations: observations.length,
    extremeAnomalies: hits,
    profitableBuys: sold.filter((item) => (item.netProfit ?? 0) > 0).length,
    profitableBuyRate: knownNetProfits.length ? knownNetProfits.filter((value) => value > 0).length / knownNetProfits.length : undefined,
    profitableBuySamples: knownNetProfits.length,
    realizedProfit: realized,
    capitalTiedUp: capital,
    averageRoi: median(roiValues),
    roiSamples: roiValues.length,
    medianGrossProfit: median(grossProfitValues),
    grossProfitSamples: grossProfitValues.length,
    medianNetProfit: median(knownNetProfits),
    netProfitSamples: knownNetProfits.length,
    averageDaysToSale: median(saleDays),
    saleTimeSamples: saleDays.length,
    anomalyRate: scoredObservations.length ? hits / scoredObservations.length : undefined,
    anomalySamples: scoredObservations.length,
  }
}

export function groupAnomalyStats(observations: Observation[], key: (item: Observation) => string | undefined) {
  const groups = new Map<string, Observation[]>()
  observations.filter(hasKnownAnomaly).forEach((item) => {
    const group = key(item)
    if (group) groups.set(group, [...(groups.get(group) ?? []), item])
  })
  return [...groups].map(([id, rows]) => ({ id, samples: rows.length, hits: rows.filter(anomalyHit).length, rate: rows.filter(anomalyHit).length / rows.length, confidence: confidenceBand(rows.length) })).sort((a, b) => {
    const aSufficient = a.samples >= 5 ? 1 : 0
    const bSufficient = b.samples >= 5 ? 1 : 0
    return bSufficient - aSufficient || b.rate - a.rate || b.samples - a.samples
  })
}

export function flagAnomalyStats(observations: Observation[]) {
  const labels: Array<[keyof Observation['flags'], string]> = [
    ['lastUnit', 'Last unit'], ['oldPackaging', 'Old packaging'], ['clearanceTag', 'Clearance tag'], ['discontinuedSuspected', 'Discontinued suspected'], ['displayModel', 'Display model'], ['absentOnlineSuspected', 'Absent online suspected'], ['unusualShelfPlacement', 'Unusual shelf placement'], ['seasonal', 'Seasonal'], ['replacementModelSuspected', 'Replacement model suspected'],
  ]
  return labels.flatMap(([key, id]) => {
    const rows = observations.filter((observation) => hasKnownAnomaly(observation) && observation.flags[key])
    return rows.length ? [{ id, samples: rows.length, hits: rows.filter(anomalyHit).length, rate: rows.filter(anomalyHit).length / rows.length, confidence: confidenceBand(rows.length) }] : []
  }).sort((a, b) => {
    const aSufficient = a.samples >= 5 ? 1 : 0
    const bSufficient = b.samples >= 5 ? 1 : 0
    return bSufficient - aSufficient || b.rate - a.rate || b.samples - a.samples
  })
}
