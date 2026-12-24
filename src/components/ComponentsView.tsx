import { useState } from 'react'
import { CATEGORY_META } from '../categories'
import { componentDocs } from '../data/components'
import { VendorPills } from './VendorPills'

// "Components 101" — a reference library. Left rail lists every building block;
// the right pane is that component's page (~100-word explainer + common types).
export function ComponentsView({ initialId }: { initialId?: string }) {
  const [doc, setDoc] = useState(
    () => componentDocs.find((c) => c.id === initialId) ?? componentDocs[0],
  )
  // On phones the list is a horizontal strip; show an animated "swipe" cue
  // until the user actually scrolls it.
  const [scrolled, setScrolled] = useState(false)

  return (
    <div className={`components ${scrolled ? 'components--scrolled' : ''}`}>
      <aside
        className="components__list"
        onScroll={(e) => {
          if (!scrolled && e.currentTarget.scrollLeft > 4) setScrolled(true)
        }}
      >
        <div className="components__intro">
          <strong>Building blocks</strong>
          <span>Learn each piece before the full architectures.</span>
        </div>
        {componentDocs.map((c) => (
          <button
            key={c.id}
            className={`comp-item ${c === doc ? 'comp-item--active' : ''}`}
            onClick={() => setDoc(c)}
          >
            <span className={`legend__dot legend__dot--${c.category}`} />
            {c.name}
          </button>
        ))}
      </aside>

      {/* animated scroll hint (mobile only, CSS-gated) */}
      <div className="components__swipe" aria-hidden="true">
        <span className="components__swipe-chevron">›</span>
      </div>

      <section className="components__detail" key={doc.id}>
        {/* two groups, so a wide screen can set them side by side */}
        <div>
          <div className="comp-detail__cat">
            <span className={`legend__dot legend__dot--${doc.category}`} />
            {CATEGORY_META[doc.category].label}
          </div>
          <h1 className="comp-detail__name">{doc.name}</h1>
          <p className="comp-detail__one">{doc.oneLiner}</p>
          <p className="comp-detail__what">{doc.what}</p>
        </div>

        <div>
          <div className="comp-detail__typesh">Common types</div>
          <div className="comp-detail__types">
            {doc.types.map((t) => (
              <div key={t.name} className={`comp-type comp-type--${doc.category}`}>
                <div className="comp-type__name">{t.name}</div>
                <div className="comp-type__note">{t.note}</div>
                {t.vendors && (
                  <div className="comp-type__vendors">
                    <VendorPills vendors={t.vendors} />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
