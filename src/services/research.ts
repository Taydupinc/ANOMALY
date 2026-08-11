import { db, nowIso, uid } from '../db'
import { retailerById } from '../data/retailers'
import type { Product, ResearchTaskType } from '../types'

export type SearchAction = 'web' | 'upc' | 'model' | 'ebay' | 'facebook' | 'retailer' | 'site'

const retailerSearchTemplates: Partial<Record<string, (query: string) => string>> = {
  lowes: (query) => `https://www.lowes.com/search?searchTerm=${query}`,
  'sams-club': (query) => `https://www.samsclub.com/s/${query}`,
  walmart: (query) => `https://www.walmart.com/search?q=${query}`,
  'home-depot': (query) => `https://www.homedepot.com/s/${query}`,
  target: (query) => `https://www.target.com/s?searchTerm=${query}`,
  'harbor-freight': (query) => `https://www.harborfreight.com/search?q=${query}`,
  'hobby-lobby': (query) => `https://www.hobbylobby.com/search/?text=${query}`,
}

export function searchUrl(action: SearchAction, product: Product, retailerId?: string) {
  const retailer = retailerById(retailerId)
  const model = product.modelNumber?.trim()
  const title = product.title?.trim()
  const upc = product.upc?.trim()
  const brandModel = product.manufacturer?.trim() && model ? `${product.manufacturer.trim()} ${model}` : ''
  const best = upc || model || brandModel || title || product.retailerSku?.trim() || ''
  const q = encodeURIComponent(best)
  if (action === 'web' || action === 'upc') return `https://www.google.com/search?q=${q}`
  if (action === 'model') return `https://www.google.com/search?q=${encodeURIComponent(`"${model || brandModel || title || upc || product.retailerSku || ''}"`)}`
  if (action === 'ebay') return `https://www.ebay.com/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1`
  if (action === 'facebook') return `https://www.facebook.com/marketplace/search/?query=${q}`
  if (action === 'retailer' && retailerId && retailerSearchTemplates[retailerId]) return retailerSearchTemplates[retailerId]!(q)
  if ((action === 'retailer' || action === 'site') && retailer?.domain) return `https://www.google.com/search?q=${encodeURIComponent(`site:${retailer.domain} ${best}`)}`
  return `https://www.google.com/search?q=${q}`
}

const taskForAction: Record<SearchAction, ResearchTaskType> = {
  web: 'identify-item', upc: 'identify-item', model: 'identify-item', ebay: 'ebay-comps', facebook: 'facebook-comps', retailer: 'retailer-lookup', site: 'retailer-lookup',
}

export async function queueResearchTask(productId: string, task: ResearchTaskType, retailerId?: string) {
  const duplicate = await db.researchQueue.where('productId').equals(productId).filter((item) => item.task === task && !item.completedAt).first()
  if (!duplicate) await db.researchQueue.add({ id: uid(), productId, retailerId, task, createdAt: nowIso() })
  return duplicate?.id ?? 'queued'
}

export async function openOrQueue(action: SearchAction, product: Product, retailerId?: string) {
  if (navigator.onLine) {
    const opened = window.open('about:blank', '_blank')
    if (opened) {
      opened.opener = null
      opened.location.replace(searchUrl(action, product, retailerId))
      return 'opened' as const
    }
  }
  await queueResearchTask(product.id, taskForAction[action], retailerId)
  return 'queued' as const
}
