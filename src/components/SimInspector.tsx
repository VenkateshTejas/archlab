import { kitByKind, resolved } from '../sim/kit'
import type { Challenge, SimNode } from '../sim/types'
import { CATEGORY_META } from './CategoryInfo'

interface Props {
  challenge: Challenge
  node: SimNode | null
  /** "A → B", when a connection is selected instead of a component. */
  edge: { id: string; from: string; to: string } | null
  onVariant: (nodeId: string, variantId: string) => void
  onInstances: (nodeId: string, delta: number) => void
  onRemove: (nodeId: string) => void
  onRemoveEdge: (edgeId: string) => void
  onOpenDoc: (docId: string) => void
  onClear: () => void
}

/**
 * The right-hand pane while you are building: either the challenge brief, the
 * component you have selected (where its variant — and the real products that
 * implement it — gets chosen), or the connection you clicked.
 */
export function SimInspector({
  challenge,
  node,
  edge,
  onVariant,
  onInstances,
  onRemove,
  onRemoveEdge,
  onOpenDoc,
  onClear,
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

  if (node) {
    const item = kitByKind[node.kind]
    const spec = resolved(node.kind, node.variant)
    return (
      <aside className="sim-panel" key={node.id}>
        <div className="sim-panel__kicker">
          <span className={`legend__dot legend__dot--${item.category}`} />
          {CATEGORY_META[item.category].label}
        </div>
        <div className="sim-panel__titlerow">
          <h2 className="sim-panel__title">{item.name}</h2>
          {node.kind !== 'client' && (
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
          <div className="sim-spec">
            <span className="sim-spec__v">
              {spec.capacityRps >= 1e9 ? '∞' : fmt(spec.capacityRps)}
            </span>
            <span className="sim-spec__k">req/s each</span>
          </div>
          <div className="sim-spec">
            <span className="sim-spec__v">{spec.latencyMs}ms</span>
            <span className="sim-spec__k">added latency</span>
          </div>
          <div className="sim-spec">
            <span className="sim-spec__v">${spec.costPerMonth}</span>
            <span className="sim-spec__k">per month each</span>
          </div>
        </div>

        {item.scalable ? (
          <div className="sim-instances">
            <span className="sim-instances__label">Instances</span>
            <div className="sim-stepper">
              <button onClick={() => onInstances(node.id, -1)} disabled={node.instances <= 1}>
                −
              </button>
              <span className="sim-stepper__n">{node.instances}</span>
              <button onClick={() => onInstances(node.id, 1)} disabled={node.instances >= 64}>
                +
              </button>
            </div>
            <span className="sim-instances__hint">
              {fmt(spec.capacityRps * node.instances)} req/s · ${spec.costPerMonth * node.instances}/mo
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
          {item.variants.map((vr) => {
            const on = vr.id === node.variant
            return (
              <button
                key={vr.id}
                className={`sim-variant ${on ? 'sim-variant--on' : ''}`}
                onClick={() => onVariant(node.id, vr.id)}
              >
                <div className="sim-variant__head">
                  <span className="sim-variant__name">{vr.name}</span>
                  {vr.isDefault && <span className="sim-variant__def">common default</span>}
                </div>
                <div className="sim-variant__sum">{vr.summary}</div>
                {on && (
                  <div className="sim-variant__body">
                    <p className="sim-variant__line">
                      <span className="sim-variant__tag sim-variant__tag--good">Buys you</span>
                      {vr.effect}
                    </p>
                    <p className="sim-variant__line">
                      <span className="sim-variant__tag sim-variant__tag--bad">Costs you</span>
                      {vr.tradeoff}
                    </p>
                    <div className="sim-vendors">
                      <span className="sim-vendors__label">In the real world</span>
                      <div className="sim-vendors__list">
                        {vr.vendors.map((p) => (
                          <span key={p} className="vendor-pill">
                            {p}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </button>
            )
          })}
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
          {item.docId && (
            <button className="sim-btn" onClick={() => onOpenDoc(item.docId!)}>
              Read the full explainer
            </button>
          )}
          {node.kind !== 'client' && (
            <button className="sim-btn sim-btn--danger" onClick={() => onRemove(node.id)}>
              Remove from board
            </button>
          )}
        </div>
      </aside>
    )
  }

  // ── nothing selected: the brief ──────────────────────────────────────────
  const t = challenge.traffic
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
        <div className="sim-spec">
          <span className="sim-spec__v">{fmt(t.readRps)}</span>
          <span className="sim-spec__k">reads / sec</span>
        </div>
        <div className="sim-spec">
          <span className="sim-spec__v">{fmt(t.writeRps)}</span>
          <span className="sim-spec__k">writes / sec</span>
        </div>
        <div className="sim-spec">
          <span className="sim-spec__v">{t.p99BudgetMs}ms</span>
          <span className="sim-spec__k">p99 budget</span>
        </div>
        <div className="sim-spec">
          <span className="sim-spec__v">{Math.round(t.cacheability * 100)}%</span>
          <span className="sim-spec__k">of reads repeat</span>
        </div>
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

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${n % 1000 === 0 ? n / 1000 : (n / 1000).toFixed(1)}k`
  return `${n}`
}
