import { describe, expect, it } from 'vitest'
import { buildProfitScenario, calculateNetProfit, calculateRoi, confidenceBand, discountFromBaseline, discountFromShelf, median, money, pct, percentDifference, researchAge } from '../src/logic/calculations'

describe('pricing and anomaly calculations', () => {
  it('calculates shelf-to-system discount', () => expect(discountFromShelf(100, 25)).toBe(75))
  it('calculates baseline-to-acquisition discount', () => expect(discountFromBaseline(200, 50)).toBe(75))
  it('allows a known zero current price', () => expect(percentDifference(100, 0)).toBe(100))
  it('returns unknown for a zero reference', () => expect(percentDifference(0, 0)).toBeUndefined())
  it('returns unknown for missing inputs', () => expect(discountFromShelf(undefined, 25)).toBeUndefined())
  it('rejects invalid and negative inputs', () => {
    expect(percentDifference(-1, 1)).toBeUndefined()
    expect(percentDifference(Number.NaN, 1)).toBeUndefined()
  })
})

describe('profit and ROI', () => {
  it('deducts every cost from resale value', () => expect(calculateNetProfit(200, 50, 20, 15, 5, 10)).toBe(100))
  it('calculates ROI from net profit', () => expect(calculateRoi(75, 50)).toBe(150))
  it('retains a loss instead of fabricating UNKNOWN', () => {
    expect(calculateRoi(-25, 100)).toBe(-25)
    expect(money(-25)).toBe('-$25.00')
    expect(pct(-25)).toBe('-25%')
  })
  it('does not divide by a zero acquisition cost', () => expect(calculateRoi(50, 0)).toBeUndefined())
  it('preserves unknown when resale value is missing', () => expect(calculateNetProfit(undefined, 40)).toBeUndefined())
  it('builds a complete channel scenario', () => expect(buildProfitScenario({ channel: 'ebay', resaleValue: 250, acquisitionCost: 100, fees: 30, shipping: 15, packaging: 5, transport: 0 })).toMatchObject({ netProfit: 100, roi: 100 }))
})

describe('research age and sample confidence', () => {
  const now = new Date('2026-08-11T12:00:00Z')
  it('marks 7 days as fresh', () => expect(researchAge('2026-08-04T12:00:00Z', now)).toBe('FRESH'))
  it('marks 8 through 21 days as aging', () => expect(researchAge('2026-07-22T12:00:00Z', now)).toBe('AGING'))
  it('marks over 21 days as stale', () => expect(researchAge('2026-07-20T12:00:00Z', now)).toBe('STALE'))
  it('preserves unknown dates', () => expect(researchAge(undefined, now)).toBe('UNKNOWN'))
  it('rejects a research timestamp from the future', () => expect(researchAge('2026-08-12T12:00:00Z', now)).toBe('UNKNOWN'))
  it.each([[0, 'insufficient'], [4, 'insufficient'], [5, 'low'], [14, 'low'], [15, 'moderate'], [39, 'moderate'], [40, 'stronger']])('maps %i samples to %s', (samples, expected) => expect(confidenceBand(samples as number)).toBe(expected))
  it('calculates a robust median', () => { expect(median([100, 2, 10])).toBe(10); expect(median([2, 4, 6, 8])).toBe(5); expect(median([])).toBeUndefined() })
})
