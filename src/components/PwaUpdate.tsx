import { useRegisterSW } from 'virtual:pwa-register/react'

export function PwaUpdate() {
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW()
  if (!needRefresh) return null
  return <div className="update-toast" role="status"><div><strong>Update ready</strong><span>Your local data is safe.</span></div><button onClick={() => updateServiceWorker(true)}>UPDATE</button><button className="ghost" onClick={() => setNeedRefresh(false)}>LATER</button></div>
}
