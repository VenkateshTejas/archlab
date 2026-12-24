import type { ReactNode } from 'react'
import { CATEGORY_META } from '../categories'
import { fmtSpec } from '../sim/format'
import { resolved } from '../sim/kit'
import type { Challenge, KitVariant, SimNode } from '../sim/types'
import { VendorPills } from './VendorPills'

interface NodeActions {
  /** Most copies of one component a design may run. */
  maxInstances: number
  onVariant: (nodeId: string, variantId: string) => void
  onInstances: (nodeId: string, delta: number) => void
  onRemove: (nodeId: string) => void
  onOpenDoc: (docId: string) => void
}

interface Props extends NodeActions {
  challenge: Challenge
  node: SimNode | null
  /** Set when a connection is selected instead of a component. */
  edge: { id: string; from: string; to: string } | null
  onRemoveEdge: (edgeId: string) => void
  onClear: () => void
}

/**
 * The right-hand pane while you are building: the connection you clicked, the
 * component you have selected (where its variant — and the real products that
 * implement it — gets chosen), or, with nothing selected, the challenge brief.
 */
export function SimInspector({
  challenge,
  node,
  edge,
  onRemoveEdge,
  onClear,
  ...nodeActions
}: Props) {
  if (edge) {
    return (
      <aside className="sim-panel">
        <div className="sim-panel__kicker">Connection</div>
        <h2 className="sim-panel__title">
          {edge.from} → {edge.to}
        </h2>
        <p className="sim-panel__lead">
          Traffic flows in the direction of the arrow. The component on the right only sees
          requests the one on the left sends it.
        </p>
        <button className="sim-btn sim-btn--danger" onClick={() => onRemoveEdge(edge.id)}>
          Remove this connection
        </button>
      </aside>
    )
  }
  // Keyed so each component's panel opens scrolled to the top.
  if (node) return <NodePanel key={node.id} node={node} {...nodeActions} />
  return <BriefPanel challenge={challenge} onClear={onClear} />
}

function NodePanel({
  node,
  maxInstances,
  onVariant,
  onInstances,
  onRemove,
  onOpenDoc,
}: NodeActions & { node: SimNode }) {
  const spec = resolved(node.kind, node.variant)
  const { item } = spec
  const { docId } = item
  // Every design needs its client, so it is the one piece you cannot take off.
  const removable = node.kind !== 'client'

  return (
    <aside className="sim-panel">
      <div className="sim-panel__kicker">
        <span className={`legend__dot legend__dot--${item.category}`} />
        {CATEGORY_META[item.category].label}
      </div>
      <div className="sim-panel__titlerow">
        <h2 className="sim-panel__title">{item.name}</h2>
        {removable && (
          <button
            className="sim-remove"
            onClick={() => onRemove(node.id)}
            title={`Remove ${item.name} from the board`}
          >
            × Remove
          </button>
        )}
      </div>
      <p className="sim-panel__lead">{item.blurb}</p>

      <div className="sim-specs">
        {/* The client and observability are modelled as having no ceiling. */}
        <Spec label="req/s each">{spec.capacityRps >= 1e9 ? '∞' : fmtSpec(spec.capacityRps)}</Spec>
        <Spec label="added latency">{spec.latencyMs}ms</Spec>
        <Spec label="per month each">${spec.costPerMonth}</Spec>
      </div>

      {item.scalable ? (
        <div className="sim-instances">
          <span className="sim-instances__label">Instances</span>
          <div className="sim-stepper">
            <button onClick={() => onInstances(node.id, -1)} disabled={node.instances <= 1}>
              −
            </button>
            <span className="sim-stepper__n">{node.instances}</span>
            <button
              onClick={() => onInstances(node.id, 1)}
              disabled={node.instances >= maxInstances}
            >
              +
            </button>
          </div>
          <span className="sim-instances__hint">
            {fmtSpec(spec.capacityRps * node.instances)} req/s · $
            {spec.costPerMonth * node.instances}/mo
          </span>
        </div>
      ) : (
        <div className="sim-instances sim-instances--fixed">
          <span className="sim-instances__hint">
            This component does not scale by adding copies — change the variant instead.
          </span>
        </div>
      )}

      <div className="sim-sectionh">Variant</div>
      <div className="sim-variants">
        {item.variants.map((variant) => (
          <VariantCard
            key={variant.id}
            variant={variant}
            active={variant.id === node.variant}
            onPick={() => onVariant(node.id, variant.id)}
          />
        ))}
      </div>

      <div className="sim-sectionh">Why you would add one</div>
      <ul className="sim-list sim-list--pro">
        {item.pros.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <div className="sim-sectionh">What it costs you</div>
      <ul className="sim-list sim-list--con">
        {item.cons.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>

      <div className="sim-panel__actions">
        {docId && (
          <button className="sim-btn" onClick={() => onOpenDoc(docId)}>
            Read the full explainer
          </button>
        )}
        {removable && (
          <button className="sim-btn sim-btn--danger" onClick={() => onRemove(node.id)}>
            Remove from board
          </button>
        )}
      </div>
    </aside>
  )
}

/** One swappable flavour; the active one opens up to show what it buys and costs. */
function VariantCard({
  variant,
  active,
  onPick,
}: {
  variant: KitVariant
  active: boolean
  onPick: () => void
}) {
  return (
    <button className={`sim-variant ${active ? 'sim-variant--on' : ''}`} onClick={onPick}>
      <div className="sim-variant__head">
        <span className="sim-variant__name">{variant.name}</span>
        {variant.isDefault && <span className="sim-variant__def">common default</span>}
      </div>
      <div className="sim-variant__sum">{variant.summary}</div>
      {active && (
        <div className="sim-variant__body">
          <p className="sim-variant__line">
            <span className="sim-variant__tag sim-variant__tag--good">Buys you</span>
            {variant.effect}
          </p>
          <p className="sim-variant__line">
            <span className="sim-variant__tag sim-variant__tag--bad">Costs you</span>
            {variant.tradeoff}
          </p>
          <div className="sim-vendors">
            <span className="sim-vendors__label">In the real world</span>
            <div className="sim-vendors__list">
              <VendorPills vendors={variant.vendors} />
            </div>
          </div>
        </div>
      )}
    </button>
  )
}

function BriefPanel({ challenge, onClear }: { challenge: Challenge; onClear: () => void }) {
  const { traffic } = challenge
  return (
    <aside className="sim-panel">
      <div className="sim-panel__kicker" style={{ color: challenge.accent }}>
        The brief
      </div>
      <h2 className="sim-panel__title">{challenge.name}</h2>
      <p className="sim-panel__lead">{challenge.brief}</p>

      <div className="sim-hard">
        <div className="sim-hard__k">The hard part</div>
        <p>{challenge.theHardPart}</p>
      </div>

      <div className="sim-sectionh">It has to</div>
      <ul className="sim-list sim-list--req">
        {challenge.requirements.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>

      <div className="sim-sectionh">Traffic you will get</div>
      <div className="sim-specs sim-specs--wide">
        <Spec label="reads / sec">{fmtSpec(traffic.readRps)}</Spec>
        <Spec label="writes / sec">{fmtSpec(traffic.writeRps)}</Spec>
        <Spec label="p99 budget">{traffic.p99BudgetMs}ms</Spec>
        <Spec label="of reads repeat">{Math.round(traffic.cacheability * 100)}%</Spec>
      </div>

      <div className="sim-sectionh">How to build</div>
      <ol className="sim-howto">
        <li>Add components from the kit — the left rail on a desktop, the strip above on a phone.</li>
        <li>Drag from the dot on a component's right edge to another component's left edge to connect them.</li>
        <li>Click a component to pick its variant — the variant usually matters more than the component.</li>
        <li>
          To take something off: the <strong>−</strong> in the kit, the <strong>×</strong> on the
          component itself, or select it and press Delete. Click a connection to remove just the
          wire.
        </li>
        <li>Hit Run and watch where it hurts.</li>
      </ol>

      <button className="sim-btn sim-btn--quiet" onClick={onClear}>
        Clear the board
      </button>
    </aside>
  )
}

/** One figure on a spec sheet: the number, and what it counts. */
function Spec({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="sim-spec">
      <span className="sim-spec__v">{children}</span>
      <span className="sim-spec__k">{label}</span>
    </div>
  )
}
