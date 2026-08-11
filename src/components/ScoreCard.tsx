import { useState } from 'react'
import type { ScoreResult } from '../types'
import { WhyButton } from './Primitives'

export function ScoreCard({ result }: { result: ScoreResult }) {
  const [open, setOpen] = useState(false)
  const high = result.score >= 68
  return <article className={`score-card ${high ? 'high' : ''}`}>
    <div className="score-top"><div><span className="eyebrow">SCAN PRIORITY</span><h2>{result.action} <b>· {result.score}</b></h2></div><div className="score-ring" style={{ '--score': `${result.score * 3.6}deg` } as React.CSSProperties}><span>{result.score}</span></div></div>
    <div className="score-footer"><span>Known signals only. Unknowns add no positive claim.</span><WhyButton open={open} setOpen={setOpen} /></div>
    {open && <div className="score-breakdown">{result.components.map((component, index) => <div key={`${component.label}-${index}`}><span><strong>{component.label}</strong><small>{component.detail}</small></span><b className={component.points < 0 ? 'negative' : ''}>{component.points > 0 ? '+' : ''}{component.points}</b></div>)}</div>}
  </article>
}
