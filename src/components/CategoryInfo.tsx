import { roleName } from '../archNode'
import { CATEGORY_META } from '../categories'
import type { Domain, NodeCategory } from '../types'

/** What a category is, and which components of this architecture belong to it. */
export function CategoryInfo({
  category,
  domain,
  onClose,
}: {
  category: NodeCategory
  domain: Domain
  onClose: () => void
}) {
  const meta = CATEGORY_META[category]
  const members = domain.nodes.filter((n) => n.category === category)

  return (
    <aside className="inspector">
      <button className="inspector__close" onClick={onClose} aria-label="Close">
        ×
      </button>
      <div className="inspector__role">
        <div className="cat-info__swatch-row">
          <span className={`legend__dot legend__dot--${category}`} />
          <div className="inspector__nodename">{meta.label}</div>
        </div>
      </div>

      <div className="istep">
        <div className="istep__label">What this category is</div>
        <p className="istep__body">{meta.what}</p>
      </div>

      <div className="section section--why">
        <div className="section__title">Why components are grouped here</div>
        <p className="section__body">{meta.why}</p>
      </div>

      <div className="istep" style={{ marginTop: 16 }}>
        <div className="istep__label">In this architecture · {members.length}</div>
        <div className="cat-info__members">
          {members.map((m) => (
            <span key={m.id} className="cat-info__chip">
              {roleName(m.label)}
            </span>
          ))}
        </div>
      </div>
    </aside>
  )
}
