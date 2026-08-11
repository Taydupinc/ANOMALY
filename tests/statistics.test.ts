import { describe, expect, it } from 'vitest'
import { emptyFlags, type Observation, type Product, type Purchase } from '../src/types'
import { flagAnomalyStats, groupAnomalyStats, summarize } from '../src/logic/statistics'

const product: Product = { id: 'p', upc: '1', createdAt: '2026-01-01', updatedAt: '2026-01-01' }
const observation = (id: string, anomalyScore?: number): Observation => ({ id, productId: 'p', retailerId: 'lowes', timestamp: '2026-01-01', condition: 'unknown', flags: emptyFlags(), photoIds: [], scanPriorityScore: 50, anomalyScore, decision: 'research' })

describe('intelligence statistics guardrails', () => {
  it('excludes unscored UNKNOWN observations from hit-rate samples', () => {
    const result = summarize([product], [observation('unknown'), observation('hit', 60), observation('miss', 20)], [])
    expect(result.anomalySamples).toBe(2)
    expect(result.anomalyRate).toBe(0.5)
  })

  it('keeps small groups visibly insufficient', () => {
    const result = groupAnomalyStats([observation('hit', 80)], (row) => row.retailerId)
    expect(result[0]).toMatchObject({ samples: 1, rate: 1, confidence: 'insufficient' })
  })

  it('does not fabricate zero ROI or zero sale time from missing values', () => {
    const purchase: Purchase = { id: 'sale', productId: 'p', acquisitionDate: '2026-01-01', acquisitionCost: 10, quantity: 1, soldAt: '2026-01-02' }
    const result = summarize([product], [], [purchase])
    expect(result.averageRoi).toBeUndefined()
    expect(result.averageDaysToSale).toBeUndefined()
  })

  it('uses total quantity exposure when calculating realized ROI', () => {
    const purchase: Purchase = { id: 'sale', productId: 'p', acquisitionDate: '2026-01-01', acquisitionCost: 10, quantity: 3, transportCost: 5, soldAt: '2026-01-02', netProfit: 35, daysToSale: 1 }
    expect(summarize([product], [], [purchase]).averageRoi).toBe(100)
  })

  it('separates gross profit, net profit, and profitable-buy rate', () => {
    const sale: Purchase = { id: 'sale', productId: 'p', acquisitionDate: '2026-01-01', acquisitionCost: 20, quantity: 2, finalSalePrice: 100, soldAt: '2026-01-02', netProfit: 45 }
    const loss: Purchase = { id: 'loss', productId: 'p', acquisitionDate: '2026-01-01', acquisitionCost: 20, quantity: 1, finalSalePrice: 10, soldAt: '2026-01-02', netProfit: -15 }
    const result = summarize([product], [], [sale, loss])
    expect(result.medianGrossProfit).toBe(25)
    expect(result.medianNetProfit).toBe(15)
    expect(result.profitableBuyRate).toBe(0.5)
    expect(result.profitableBuySamples).toBe(2)
  })

  it('builds flag statistics only from scored observations', () => {
    const hit = { ...observation('hit', 80), flags: { ...emptyFlags(), clearanceTag: true } }
    const unknown = { ...observation('unknown'), flags: { ...emptyFlags(), clearanceTag: true } }
    expect(flagAnomalyStats([hit, unknown])[0]).toMatchObject({ id: 'Clearance tag', samples: 1, hits: 1 })
  })
})
