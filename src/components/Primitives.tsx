import type { ReactNode } from 'react'
import { ChevronRight, HelpCircle } from 'lucide-react'

export function PageHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="page-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>
}

export function Metric({ label, value, note, tone }: { label: string; value: ReactNode; note?: string; tone?: 'hot' | 'good' | 'quiet' }) {
  return <article className={`metric-card ${tone ?? ''}`}><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</article>
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body: string; action?: ReactNode }) {
  return <div className="empty-state">{icon}<h3>{title}</h3><p>{body}</p>{action}</div>
}

export function SectionTitle({ title, meta, action }: { title: string; meta?: string; action?: ReactNode }) {
  return <div className="section-title"><div><h2>{title}</h2>{meta && <span>{meta}</span>}</div>{action}</div>
}

export function RowButton({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  return <button className="row-button" onClick={onClick}>{children}<ChevronRight size={18} /></button>
}

export function Unknown({ children = 'UNKNOWN' }: { children?: ReactNode }) { return <span className="unknown">{children}</span> }
export function WhyButton({ open, setOpen }: { open: boolean; setOpen: (value: boolean) => void }) { return <button className="why-button" onClick={() => setOpen(!open)}><HelpCircle size={15} /> WHY?</button> }
