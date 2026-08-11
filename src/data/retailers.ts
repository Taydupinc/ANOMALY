import type { Retailer } from '../types'

export const retailers: Retailer[] = [
  { id: 'lowes', name: "Lowe's", mode: 'anomaly-hunt', domain: 'lowes.com' },
  { id: 'sams-club', name: "Sam's Club", mode: 'anomaly-hunt', domain: 'samsclub.com' },
  { id: 'walmart', name: 'Walmart', mode: 'anomaly-hunt', domain: 'walmart.com' },
  { id: 'home-depot', name: 'Home Depot', mode: 'anomaly-hunt', domain: 'homedepot.com' },
  { id: 'target', name: 'Target', mode: 'anomaly-hunt', domain: 'target.com' },
  { id: 'ross', name: 'Ross', mode: 'off-price-flip', domain: 'rossstores.com' },
  { id: 'marshalls', name: 'Marshalls', mode: 'off-price-flip', domain: 'marshalls.com' },
  { id: 'tj-maxx', name: 'TJ Maxx', mode: 'off-price-flip', domain: 'tjmaxx.com' },
  { id: 'harbor-freight', name: 'Harbor Freight', mode: 'anomaly-hunt', domain: 'harborfreight.com' },
  { id: 'hobby-lobby', name: 'Hobby Lobby', mode: 'hybrid-decor', domain: 'hobbylobby.com' },
]

export const retailerById = (id?: string) => retailers.find((item) => item.id === id)
