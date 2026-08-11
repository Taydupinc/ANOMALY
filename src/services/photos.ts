import { db, nowIso, uid } from '../db'
import type { PhotoRecord } from '../types'

type LoadedImage = { source: CanvasImageSource; width: number; height: number; cleanup: () => void }

async function loadImage(file: File): Promise<LoadedImage> {
  if ('createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bitmap, width: bitmap.width, height: bitmap.height, cleanup: () => bitmap.close() }
    } catch {
      // Safari can reject formats here that its regular image decoder still accepts.
    }
  }
  const url = URL.createObjectURL(file)
  const image = new Image()
  image.decoding = 'async'
  const loaded = new Promise<void>((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('This image format could not be decoded on this device.'))
  })
  image.src = url
  try { await loaded } catch (error) { URL.revokeObjectURL(url); throw error }
  return { source: image, width: image.naturalWidth, height: image.naturalHeight, cleanup: () => URL.revokeObjectURL(url) }
}

export async function preparePhoto(file: File, productId: string, observationId?: string): Promise<PhotoRecord> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.')
  if (file.size > 50 * 1024 * 1024) throw new Error('This photo is too large to process safely. Choose an image under 50 MB.')
  const image = await loadImage(file)
  if (!image.width || !image.height) { image.cleanup(); throw new Error('The selected image has invalid dimensions.') }
  const scale = Math.min(1, 1400 / Math.max(image.width, image.height))
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) { image.cleanup(); throw new Error('Photo processing is unavailable on this device.') }
  context.drawImage(image.source, 0, 0, width, height)
  image.cleanup()
  const preferred = file.type === 'image/webp' ? 'image/webp' : 'image/jpeg'
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.78))
  const blob = await encode(preferred) ?? (preferred === 'image/webp' ? await encode('image/jpeg') : null)
  if (!blob) throw new Error('Could not compress photo on this device.')
  return { id: uid(), productId, observationId, blob, mimeType: blob.type || preferred, width, height, createdAt: nowIso() }
}

export async function resizePhoto(file: File, productId: string, observationId?: string): Promise<PhotoRecord> {
  const record = await preparePhoto(file, productId, observationId)
  await db.photos.add(record)
  return record
}

export async function deletePhotoIfUnreferenced(photoId: string) {
  const [productReference, observationReference, discoveryReference, draftReference, manualDraftReference] = await Promise.all([
    db.products.filter((product) => product.defaultPhotoId === photoId).first(),
    db.observations.filter((observation) => observation.photoIds.includes(photoId)).first(),
    db.productDiscoveries.filter((discovery) => discovery.photoIds.includes(photoId)).first(),
    db.drafts.filter((draft) => draft.photoId === photoId).first(),
    db.manualDrafts.filter((draft) => draft.photoId === photoId).first(),
  ])
  if (!productReference && !observationReference && !discoveryReference && !draftReference && !manualDraftReference) await db.photos.delete(photoId)
}
