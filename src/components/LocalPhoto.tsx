import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { db } from '../db'
import { useDbQuery } from '../hooks/useDbQuery'

export function LocalPhoto({ photoId, alt }: { photoId?: string; alt: string }) {
  const photo = useDbQuery(() => photoId ? db.photos.get(photoId) : Promise.resolve(undefined), [photoId], undefined)
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!photo) return setUrl(undefined)
    const next = URL.createObjectURL(photo.blob); setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [photo])
  return <div className="find-photo">{url ? <img src={url} alt={alt} /> : <><ImageOff /><span>LOCAL PHOTO<br />NOT CAPTURED</span></>}</div>
}
