import { CATEGORIES, CATEGORY_META } from '../categories'
import type { NodeCategory } from '../types'

/** The colour key, doubling as a way in: tap a category to learn what it is. */
export function Legend({
  active,
  onSelect,
}: {
  active: NodeCategory | null
  onSelect: (cat: NodeCategory) => void
}) {
  return (
    <div className="legend">
      <span className="legend__hint">What's this? →</span>
      {CATEGORIES.map((cat) => (
        <button
          key={cat}
          className={`legend__item ${active === cat ? 'legend__item--active' : ''}`}
          onClick={() => onSelect(cat)}
          title={`What is the ${CATEGORY_META[cat].label} category?`}
        >
          <span className={`legend__dot legend__dot--${cat}`} />
          {CATEGORY_META[cat].label}
        </button>
      ))}
    </div>
  )
}
