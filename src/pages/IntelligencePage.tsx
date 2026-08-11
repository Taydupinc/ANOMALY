import { BarChart3, Database, Gauge, Timer } from 'lucide-react'
import { db, defaultSettings } from '../db'
import { retailerById } from '../data/retailers'
import { useDbQuery } from '../hooks/useDbQuery'
import { confidenceBand, money, pct, researchAge } from '../logic/calculations'
import { flagAnomalyStats, groupAnomalyStats, summarize } from '../logic/statistics'
import { EmptyState, Metric, PageHeading, SectionTitle } from '../components/Primitives'
import type { AppSettings } from '../types'

export function IntelligencePage() {
  const products = useDbQuery(() => db.products.toArray(), [], [])
  const observations = useDbQuery(() => db.observations.toArray(), [], [])
  const purchases = useDbQuery(() => db.purchases.toArray(), [], [])
  const research = useDbQuery(() => db.resaleResearch.toArray(), [], [])
  const demandTests = useDbQuery(() => db.demandTests.toArray(), [], [])
  const locations = useDbQuery(() => db.storeLocations.toArray(), [], [])
  const huntSessions = useDbQuery(() => db.huntSessions.toArray(), [], [])
  const settings = useDbQuery(() => db.settings.get('main'), [], defaultSettings) as AppSettings
  const summary = summarize(products, observations, purchases)
  const retailerStats = groupAnomalyStats(observations, (item) => item.retailerId)
  const storeStats = groupAnomalyStats(observations, (item) => item.storeLocationId)
  const categoryStats = groupAnomalyStats(observations, (item) => products.find((p) => p.id === item.productId)?.category)
  const flagStats = flagAnomalyStats(observations)
  const personalDeals = observations.filter((o) => o.decision === 'personal-deal' && o.personalKnownPrice !== undefined && o.personalAcquisitionPrice !== undefined)
  const personalSavings = personalDeals.length ? personalDeals.reduce((sum, o) => sum + o.personalKnownPrice! - o.personalAcquisitionPrice!, 0) : undefined
  const unrealizedValues = purchases.filter((p) => !p.soldAt && p.listingPrice !== undefined).map((p) => p.listingPrice! - p.acquisitionCost * p.quantity - (p.transportCost ?? 0) - (p.fees ?? 0) - (p.shipping ?? 0) - (p.packaging ?? 0))
  const unrealized = unrealizedValues.length ? unrealizedValues.reduce((sum, value) => sum + value, 0) : undefined
  const demandWithViews = demandTests.filter((test) => (test.views ?? 0) > 0)
  const totalDemandViews = demandWithViews.reduce((sum, test) => sum + test.views!, 0)
  const demandResponse = demandWithViews.length >= settings.minSamples && totalDemandViews ? demandWithViews.reduce((sum, test) => sum + test.messages, 0) / totalDemandViews : undefined
  const inquiryHours = demandTests.filter((test) => test.firstInquiryHours !== undefined).map((test) => test.firstInquiryHours!)
  const fresh = research.filter((item) => researchAge(item.researchedAt) === 'FRESH').length
  const completedSessions = huntSessions.filter((session) => session.endedAt)
  const completedSessionIds = new Set(completedSessions.map((session) => session.id))
  const observationById = new Map(observations.map((observation) => [observation.id, observation]))
  const completedVisitSales = purchases.filter((purchase) => purchase.soldAt && purchase.observationId && completedSessionIds.has(observationById.get(purchase.observationId)?.huntSessionId ?? ''))
  const visitProfitComplete = completedVisitSales.every((purchase) => typeof purchase.netProfit === 'number' && Number.isFinite(purchase.netProfit))
  const visitProfit = visitProfitComplete ? completedVisitSales.reduce((sum, purchase) => sum + purchase.netProfit!, 0) : undefined
  const guarded = (samples: number, value: number | undefined, format: (known: number) => string) => samples === 0 ? 'UNKNOWN' : samples < settings.minSamples ? 'INSUFFICIENT' : value === undefined ? 'UNKNOWN' : format(value)

  const Ranking = ({ title, rows, label }: { title: string; rows: ReturnType<typeof groupAnomalyStats>; label: (id: string) => string }) => <section className="glass ranking-card"><SectionTitle title={title} meta="ANOMALY HIT RATE" />{rows.length ? <div className="ranking-list">{rows.slice(0, 6).map((row, index) => { const sufficient = row.samples >= settings.minSamples; return <div key={row.id}><b>{String(index + 1).padStart(2, '0')}</b><span><strong>{label(row.id)}</strong><small>{row.samples} scored samples · {sufficient ? `${row.confidence} confidence` : 'insufficient data'}</small></span><div className="bar"><i style={{ width: sufficient ? `${row.rate * 100}%` : '0%' }} /></div><em>{sufficient ? pct(row.rate * 100) : '—'}</em></div> })}</div> : <EmptyState title="Insufficient data" body={`Rankings appear after observations with two comparable prices. Fewer than ${settings.minSamples} scored samples never receive a rate claim.`} />}</section>

  return <>
    <PageHeading eyebrow="LOCAL LEARNING" title="Intelligence Desk" description="Transparent statistics from your own observations. Correlation is never presented as certainty." />
    <div className="metric-grid intelligence-metrics"><Metric label="TOTAL SCANS" value={summary.observations} note={`${summary.products} products`} /><Metric label="EXTREME ANOMALIES" value={summary.extremeAnomalies} note="recorded score 50+" tone="hot" /><Metric label="REALIZED PROFIT" value={money(summary.realizedProfit)} note={`${summary.profitableBuys} profitable sales`} tone="good" /><Metric label="UNREALIZED POTENTIAL" value={money(unrealized)} note="known listing spread" /><Metric label="PERSONAL SAVINGS" value={money(personalSavings)} note="recorded personal deals" /><Metric label="CAPITAL TIED UP" value={money(summary.capitalTiedUp)} note="unsold acquisition cost" /></div>
    <div className="metric-grid learning-metrics"><Metric label="PROFITABLE BUY RATE" value={guarded(summary.profitableBuySamples, summary.profitableBuyRate === undefined ? undefined : summary.profitableBuyRate * 100, pct)} note={`${summary.profitableBuySamples} completed outcomes`} /><Metric label="MEDIAN GROSS PROFIT" value={guarded(summary.grossProfitSamples, summary.medianGrossProfit, money)} note={`${summary.grossProfitSamples} known sale totals`} /><Metric label="MEDIAN NET PROFIT" value={guarded(summary.netProfitSamples, summary.medianNetProfit, money)} note={`${summary.netProfitSamples} known net outcomes`} /><Metric label="SCANS / PROFITABLE FIND" value={guarded(summary.profitableBuySamples, summary.profitableBuys ? summary.observations / summary.profitableBuys : undefined, (value) => value.toFixed(1))} note="after enough outcomes" /><Metric label="PROFIT / STORE VISIT" value={guarded(completedSessions.length, completedSessions.length && visitProfit !== undefined ? visitProfit / completedSessions.length : undefined, money)} note={`${completedSessions.length} completed hunt sessions`} /><Metric label="KNOWN VISIT PROFIT" value={completedSessions.length ? money(visitProfit) : 'UNKNOWN'} note="sales linked to hunt sessions" /></div>
    <div className="insight-strip"><div><Gauge /><span><small>ANOMALY HIT RATE</small><strong>{summary.anomalyRate === undefined ? 'UNKNOWN' : confidenceBand(summary.anomalySamples) === 'insufficient' ? 'INSUFFICIENT' : pct(summary.anomalyRate * 100)}</strong><em>{summary.anomalySamples} scored samples · {confidenceBand(summary.anomalySamples)} confidence</em></span></div><div><BarChart3 /><span><small>MEDIAN ROI</small><strong>{summary.roiSamples === 0 ? 'UNKNOWN' : summary.roiSamples < settings.minSamples ? 'INSUFFICIENT' : pct(summary.averageRoi)}</strong><em>{summary.roiSamples} realized sales with known profit</em></span></div><div><Timer /><span><small>MEDIAN TIME TO SALE</small><strong>{summary.saleTimeSamples === 0 ? 'UNKNOWN' : summary.saleTimeSamples < settings.minSamples ? 'INSUFFICIENT' : `${summary.averageDaysToSale} DAYS`}</strong><em>{summary.saleTimeSamples} sales with known duration</em></span></div><div><Database /><span><small>RESEARCH FRESHNESS</small><strong>{research.length ? `${fresh}/${research.length} FRESH` : 'UNKNOWN'}</strong><em>fresh means 7 days or less</em></span></div></div>
    <div className="ranking-grid four"><Ranking title="Retailer ranking" rows={retailerStats} label={(id) => retailerById(id)?.name ?? id} /><Ranking title="Store ranking" rows={storeStats} label={(id) => locations.find((location) => location.id === id)?.nickname ?? 'Unknown store'} /><Ranking title="Category ranking" rows={categoryStats} label={(id) => id} /><Ranking title="Signal ranking" rows={flagStats} label={(id) => id} /></div>
    <div className="two-column intelligence-lower"><section className="glass panel"><SectionTitle title="Demand test performance" meta={`${demandTests.length} TESTS`} />{demandTests.length ? <div className="demand-summary"><div><span>MESSAGE RESPONSE</span><strong>{demandWithViews.length < settings.minSamples ? 'INSUFFICIENT' : demandResponse === undefined ? 'UNKNOWN' : pct(demandResponse * 100)}</strong></div><div><span>AVG. FIRST INQUIRY</span><strong>{inquiryHours.length === 0 ? 'UNKNOWN' : inquiryHours.length < settings.minSamples ? 'INSUFFICIENT' : `${Math.round(inquiryHours.reduce((a, b) => a + b, 0) / inquiryHours.length)}H`}</strong></div><div><span>SERIOUS BUYERS</span><strong>{demandTests.reduce((sum, test) => sum + test.seriousBuyers, 0)}</strong></div></div> : <EmptyState title="No demand evidence yet" body="Record legitimate demand tests from a product’s intelligence drawer." />}</section><section className="glass panel"><SectionTitle title="Confidence guardrails" meta="MINIMUM SAMPLES" /><div className="confidence-scale"><div><b>&lt;5</b><span>Insufficient data</span></div><div><b>5–14</b><span>Low confidence</span></div><div><b>15–39</b><span>Moderate confidence</span></div><div><b>40+</b><span>Stronger confidence</span></div></div><p className="fine-print">ANOMALY uses descriptive statistics, not causal claims. A pattern can guide where to look; it cannot guarantee a future outcome.</p></section></div>
  </>
}
