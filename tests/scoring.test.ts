import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../src/db'
import { meetsPurchaseThreshold, scoreScan } from '../src/logic/scoring'
import { emptyFlags, type Product, type ResaleResearch } from '../src/types'

const product: Product = { id: 'p', upc: '012345678905', title: 'Known item', shippable: true, sizeClass: 'small', createdAt: '2026-08-11', updatedAt: '2026-08-11' }
const research: ResaleResearch = { id: 'r', productId: 'p', researchedAt: new Date().toISOString(), conservativeLocalValue: 200, aggressiveLocalValue: 250, confidence: 80, liquidity: 'high', expectedTimeToSale: '1-3 days' }

describe('transparent scan scoring', () => {
  it('uses only known components and exposes every contribution', () => {
    const result = scoreScan({ product, research, observation: { systemPrice: 50, flags: { ...emptyFlags(), clearanceTag: true } }, settings: defaultSettings, historicalSamples: 0 })
    expect(result.score).toBeGreaterThan(68)
    expect(result.components.length).toBeGreaterThan(4)
    expect(result.components.find((item) => item.label === 'Local anomaly history')?.points).toBe(0)
  })
  it('does not invent resale economics when research is missing', () => {
    const result = scoreScan({ product, observation: { shelfPrice: 30, flags: emptyFlags() }, settings: defaultSettings })
    expect(result.components.find((item) => item.label === 'Purchase economics')?.detail).toContain('UNKNOWN')
    expect(result.action).not.toBe('BUY CANDIDATE')
  })
  it('penalizes exposure above the configured maximum', () => {
    const result = scoreScan({ product, research: { ...research, conservativeLocalValue: 700 }, observation: { systemPrice: 350, flags: emptyFlags() }, settings: defaultSettings })
    expect(result.components.find((item) => item.label === 'Capital exposure')?.points).toBeLessThan(0)
  })
  it('does not use historical rate below minimum samples', () => {
    const result = scoreScan({ product, observation: { flags: emptyFlags() }, settings: defaultSettings, historicalSamples: 2, historicalAnomalyRate: 1 })
    expect(result.components.find((item) => item.label === 'Local anomaly history')?.points).toBe(0)
  })
  it('uses historical rate once sample minimum is met', () => {
    const result = scoreScan({ product, observation: { flags: emptyFlags() }, settings: defaultSettings, historicalSamples: 5, historicalAnomalyRate: .8 })
    expect(result.components.find((item) => item.label === 'Local anomaly history')?.points).toBeGreaterThan(0)
  })
  it('does not use an out-of-range historical rate', () => {
    const result = scoreScan({ product, observation: { flags: emptyFlags() }, settings: defaultSettings, historicalSamples: 50, historicalAnomalyRate: 4 })
    expect(result.components.find((item) => item.label === 'Local anomaly history')?.points).toBe(0)
  })
  it('does not turn unknown liquidity or future research into evidence', () => {
    const result = scoreScan({ product, research: { ...research, liquidity: 'invented' as never, confidence: Number.NaN, researchedAt: '2999-01-01' }, observation: { flags: emptyFlags() }, settings: defaultSettings })
    expect(result.components.find((item) => item.label === 'Liquidity')?.points).toBe(0)
    expect(result.components.find((item) => item.label === 'Research confidence')?.detail).toBe('0/100 user-entered confidence.')
    expect(result.components.find((item) => item.label === 'Research freshness')?.points).toBe(0)
  })
})

describe('editable purchase thresholds', () => {
  it('accepts a low-price item meeting both targets', () => expect(meetsPurchaseThreshold(40, 30, 75, defaultSettings)).toBe(true))
  it('rejects a low-price item missing ROI', () => expect(meetsPurchaseThreshold(40, 30, 50, defaultSettings)).toBe(false))
  it('requires high-price profit and healthy ROI', () => {
    expect(meetsPurchaseThreshold(200, 75, 40, defaultSettings)).toBe(true)
    expect(meetsPurchaseThreshold(200, 70, 80, defaultSettings)).toBe(false)
  })
  it('rejects exposure over maximum', () => expect(meetsPurchaseThreshold(301, 200, 80, defaultSettings)).toBe(false))
})
