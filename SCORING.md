# ANOMALY scoring, in plain English

ANOMALY does not use an AI service or a hidden model. `src/logic/scoring.ts` returns a score, a suggested next action and the complete list of point adjustments. The **WHY?** panel shows those exact components.

## Starting point and range

The scan-priority score starts at **48** and is clamped from 0 to 100. A missing signal normally contributes zero points. Unknown data can create a **research opportunity** but never a fabricated fact.

## Score components

| Component | What it means | How it affects the score |
|---|---|---|
| Known resale ceiling | User-entered researched market value exists | Adds a bounded amount based on that known value |
| Liquidity | User’s very-low through very-high estimate | Low liquidity subtracts; high liquidity adds |
| Research confidence | User-entered 0–100 confidence | Below 50 subtracts; above 50 adds gradually |
| Research freshness | Age of the newest research | Fresh adds; aging is nearly neutral; stale subtracts |
| Price knowledge gap | No resale research exists | Adds research priority, not buy confidence |
| Expected profit | Conservative value minus known acquisition price | Adds or subtracts in bounded $5 steps |
| ROI | Conservative gross profit divided by acquisition price | Compared with the editable healthy-ROI setting |
| Capital exposure | Known acquisition price exceeds the setting | Subtracts 18 points |
| Last unit | Owner observed the last-unit signal | Adds 5 points as a clue |
| Old packaging | Owner observed old packaging | Adds 5 points; never claims discontinuation |
| Clearance tag | Owner recorded a visible clearance tag | Adds 7 points |
| Seasonal | Owner marked the item seasonal | Adds 3 points |
| Condition friction | Display or open-box condition | Subtracts 7 points |
| Lifecycle suspicion | Owner marked discontinued/replacement suspicion | Adds only 3 because it is unverified |
| Local anomaly history | Relevant historical hit rate | Applies only at the configured minimum sample size; otherwise zero |
| Demand-test signal | Historical message response exists | Adds a bounded response-rate signal |
| Transport friction | Product is large-car or trailer size | Subtracts based on the owner’s transport setting |
| Travel distance | Saved store exceeds the search radius | Subtracts 10 points |

Every component has a human-readable detail sentence. Suspicion flags are always described as suspicions, not facts.

## Suggested actions

- **WATCH** — score below 48
- **RESEARCH** — score 48–67
- **SCAN STORE APP** — score 68–81, or a high score without enough known price/value evidence to become a buy candidate
- **BUY CANDIDATE** — score 82+ and both a known acquisition price and conservative researched value exist

“Buy candidate” is a triage label, not a guarantee or instruction to purchase.

## Price anomalies

Shelf-to-system discount:

```text
(shelf price - system price) / shelf price × 100
```

Baseline-to-acquisition discount:

```text
(known baseline - acquisition price) / known baseline × 100
```

No baseline is invented. A zero or missing reference price produces `UNKNOWN` because division would not be meaningful. The scanner separately shows shelf-to-system, store-to-user-researched market, same-SKU other-store, and same-store temporal comparisons. The saved anomaly score uses the strongest known positive comparison; if none can be calculated it remains unknown.

## Profit and ROI

```text
net profit = resale - acquisition - fees - shipping - packaging - transport
ROI = net profit / acquisition × 100
```

Facebook Marketplace defaults to local-pickup-style zero platform shipping unless the owner changes costs. eBay scenarios use the editable fee, shipping and packaging defaults. Sold purchases store realized net profit separately from a researched gross spread.

## Editable purchase thresholds

- Low-price default: about $20 profit and 75% ROI
- High-price default starting at $150: at least $75 profit and healthy ROI
- Maximum normal exposure: $300
- Mid-price: meaningful dollar profit and healthy ROI

These defaults live in Settings & Data. Items above maximum exposure fail the threshold. The score can still tell the owner why an item is interesting.

## Personal-use score

Personal Deal mode is separate from resale. It uses only:

- known normal price;
- acquisition price;
- dollar and percent savings;
- the owner’s explicit “genuinely useful” check.

It does not require resale margin.

## Statistical confidence

- fewer than 5 samples: insufficient data; no rate claim
- 5–14: low confidence
- 15–39: moderate confidence
- 40+: stronger confidence

The Intelligence Desk labels sample counts and confidence. Rates, medians, and per-visit ratios remain `INSUFFICIENT` until the configured minimum sample count is met. Exact record totals can still be shown. These are descriptive correlations from one local dataset, never promises or causal conclusions.
