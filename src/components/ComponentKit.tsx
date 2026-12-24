import { CATEGORIES, CATEGORY_META } from '../categories'
import { kit } from '../sim/kit'
import type { KitItem, SimKind, SimNode } from '../sim/types'

const KIT_GROUPS = CATEGORIES.map((category) => ({
  category,
  items: kit.filter((k) => k.category === category),
})).filter((group) => group.items.length > 0)

interface Props {
  /** What is on the board now — drives the counts beside each component. */
  nodes: SimNode[]
  open: boolean
  onToggle: () => void
  onAdd: (kind: SimKind) => void
  onRemove: (kind: SimKind) => void
}

/** The left rail: every component you can place, and how many you have. */
export function ComponentKit({ nodes, open, onToggle, onAdd, onRemove }: Props) {
  return (
    <aside className={`sim-kit ${open ? '' : 'sim-kit--closed'}`}>
      <button className="sim-kit__toggle" onClick={onToggle}>
        {open ? '‹' : '›'}
      </button>
      <div className="sim-kit__intro">
        <strong>Component kit</strong>
        <span>
          <b>+</b> adds, <b>−</b> removes. Drag between the dots on two components to connect them.
        </span>
      </div>
      {KIT_GROUPS.map(({ category, items }) => (
        <div className="sim-kit__group" key={category}>
          <div className="sim-kit__cat">
            <span className={`legend__dot legend__dot--${category}`} />
            {CATEGORY_META[category].label}
          </div>
          {items.map((item) => (
            <KitRow
              key={item.kind}
              item={item}
              count={nodes.filter((n) => n.kind === item.kind).length}
              onAdd={() => onAdd(item.kind)}
              onRemove={() => onRemove(item.kind)}
            />
          ))}
        </div>
      ))}
    </aside>
  )
}

function KitRow({
  item,
  count,
  onAdd,
  onRemove,
}: {
  item: KitItem
  count: number
  onAdd: () => void
  onRemove: () => void
}) {
  // Every design has exactly one client: it can be neither duplicated nor removed.
  const isClient = item.kind === 'client'
  const canAdd = !isClient || count === 0
  const canRemove = !isClient && count > 0
  const addLabel = `Add ${item.name} to the board`
  const removeLabel = `Remove a ${item.name} from the board`

  return (
    <div className={`kit-item ${canAdd ? '' : 'kit-item--off'}`} title={item.blurb}>
      <button className="kit-item__add" onClick={onAdd} disabled={!canAdd} title={addLabel}>
        <span className="kit-item__name">{item.name}</span>
      </button>
      {count > 0 && <span className="kit-item__n">{count}</span>}
      <span className="kit-item__pm">
        <button
          className="kit-item__btn kit-item__btn--minus"
          onClick={onRemove}
          disabled={!canRemove}
          aria-label={removeLabel}
          title={canRemove ? removeLabel : `No ${item.name} on the board`}
        >
          −
        </button>
        <button
          className="kit-item__btn kit-item__btn--plus"
          onClick={onAdd}
          disabled={!canAdd}
          aria-label={addLabel}
          title={addLabel}
        >
          +
        </button>
      </span>
    </div>
  )
}
