import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  MarkerType,
  addEdge,
  applyNodeChanges,
  useReactFlow,
  useNodesInitialized,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from '@xyflow/react'

import { challenges } from '../sim/challenges'
import { kit, kitByKind, defaultVariant, resolved } from '../sim/kit'
import { simulate } from '../sim/engine'
import { layoutSim, nextSlot, SIM_NODE_H } from '../sim/layout'
import type { SimGraph, SimKind, SimReport as Report } from '../sim/types'
import { SimNode, type SimNodeData } from './SimNode'
import { FlowEdge, type FlowEdgeData } from './FlowEdge'
import { SimInspector } from './SimInspector'
import { SimReport } from './SimReport'
import { CATEGORY_META } from './CategoryInfo'

const nodeTypes = { sim: SimNode }
const edgeTypes = { flow: FlowEdge }

/** How long each act of the run plays for. */
const PHASE_MS = 3600

interface Props {
  /** Jump to a component's page in Components 101. */
  onOpenDoc: (docId: string) => void
}

let seq = 0
const nextId = (kind: SimKind) => `${kind}-${++seq}`

/** A board with just the client on it — where every challenge starts. */
function emptyBoard(): SimGraph {
  return {
    nodes: [
      {
        id: nextId('client'),
        kind: 'client',
        variant: defaultVariant('client'),
        instances: 1,
        position: { x: 40, y: 200 },
      },
    ],
    edges: [],
  }
}

export function SimulatorView({ onOpenDoc }: Props) {
  const [challengeId, setChallengeId] = useState<string | null>(null)
  const [graph, setGraph] = useState<SimGraph>(() => emptyBoard())
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null)

  const [rfNodes, setRfNodes] = useState<Node<SimNodeData>[]>([])
  const [report, setReport] = useState<Report | null>(null)
  const [phaseIdx, setPhaseIdx] = useState(-1) // -1 = not showing live metrics
  const [playing, setPlaying] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(true)

  const challenge = challenges.find((c) => c.id === challengeId) ?? null

  // On a phone the page itself scrolls, so moving between the picker and a
  // board would otherwise keep the previous screen's scroll position and drop
  // you into the middle of the new one.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [challengeId])

  // ── the run ────────────────────────────────────────────────────────────
  const timer = useRef<number | null>(null)
  const stop = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current)
    timer.current = null
  }, [])
  useEffect(() => stop, [stop])

  const run = useCallback(() => {
    if (!challenge) return
    stop()
    const result = simulate(graph, challenge)
    setReport(result)
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    setPhaseIdx(0)
    setPlaying(true)
    let i = 0
    timer.current = window.setInterval(() => {
      i += 1
      if (i >= result.phases.length) {
        stop()
        setPlaying(false)
        // Rest on the act that hurt most, so the board shows the state the
        // verdict is actually talking about. Leaving a calm green frame up
        // next to a report about an outage reads as a bug.
        let worst = 0
        let worstLoss = -1
        result.phases.forEach((p, idx) => {
          if (p.phase.id === 'warmup') return
          const loss = p.offeredRps > 0 ? p.droppedRps / p.offeredRps : 0
          // Ties go to the later act — the failure after the spike.
          if (loss >= worstLoss) {
            worstLoss = loss
            worst = idx
          }
        })
        setPhaseIdx(worst)
        return
      }
      setPhaseIdx(i)
    }, PHASE_MS)
  }, [challenge, graph, stop])

  // Editing the board invalidates the run — the numbers on screen would lie.
  const invalidate = useCallback(() => {
    stop()
    setPlaying(false)
    setReport(null)
    setPhaseIdx(-1)
  }, [stop])

  // ── board editing ──────────────────────────────────────────────────────
  const addComponent = useCallback(
    (kind: SimKind) => {
      invalidate()
      setGraph((g) => {
        if (kind === 'client' && g.nodes.some((n) => n.kind === 'client')) return g
        const id = nextId(kind)
        return {
          ...g,
          nodes: [
            ...g.nodes,
            { id, kind, variant: defaultVariant(kind), instances: 1, position: nextSlot(g) },
          ],
        }
      })
    },
    [invalidate],
  )

  /** Take one of this kind off the board — the mirror of the palette's +. */
  const removeLastOfKind = useCallback(
    (kind: SimKind) => {
      if (kind === 'client') return
      invalidate()
      setGraph((g) => {
        const victims = g.nodes.filter((n) => n.kind === kind)
        if (!victims.length) return g
        // Last added is the one the + button just produced, so - undoes it.
        const id = victims[victims.length - 1].id
        setSelectedNodeId((cur) => (cur === id ? null : cur))
        return {
          nodes: g.nodes.filter((n) => n.id !== id),
          edges: g.edges.filter((e) => e.source !== id && e.target !== id),
        }
      })
    },
    [invalidate],
  )

  const removeNode = useCallback(
    (id: string) => {
      invalidate()
      setSelectedNodeId(null)
      setGraph((g) => ({
        nodes: g.nodes.filter((n) => n.id !== id),
        edges: g.edges.filter((e) => e.source !== id && e.target !== id),
      }))
    },
    [invalidate],
  )

  const setVariant = useCallback(
    (id: string, variantId: string) => {
      invalidate()
      setGraph((g) => ({
        ...g,
        nodes: g.nodes.map((n) => (n.id === id ? { ...n, variant: variantId } : n)),
      }))
    },
    [invalidate],
  )

  const bumpInstances = useCallback(
    (id: string, delta: number) => {
      invalidate()
      setGraph((g) => ({
        ...g,
        nodes: g.nodes.map((n) =>
          n.id === id ? { ...n, instances: Math.max(1, Math.min(64, n.instances + delta)) } : n,
        ),
      }))
    },
    [invalidate],
  )

  const autoArrange = useCallback(() => {
    setGraph((g) => {
      const pos = layoutSim(g)
      return { ...g, nodes: g.nodes.map((n) => ({ ...n, position: pos[n.id] ?? n.position })) }
    })
  }, [])

  const clearBoard = useCallback(() => {
    invalidate()
    setSelectedNodeId(null)
    setGraph(emptyBoard())
  }, [invalidate])

  const loadReference = useCallback(() => {
    if (!challenge) return
    invalidate()
    const ids: Partial<Record<SimKind, string>> = {}
    const nodes = challenge.reference.nodes.map((spec) => {
      const id = nextId(spec.kind)
      ids[spec.kind] = id
      return {
        id,
        kind: spec.kind,
        variant: spec.variant ?? defaultVariant(spec.kind),
        instances: spec.instances ?? 1,
        position: { x: 0, y: 0 },
      }
    })
    const edges = challenge.reference.edges
      .map(([from, to], i) => ({
        id: `ref-e${i}`,
        source: ids[from] ?? '',
        target: ids[to] ?? '',
      }))
      .filter((e) => e.source && e.target)
    const next: SimGraph = { nodes, edges }
    const pos = layoutSim(next)
    setGraph({ ...next, nodes: nodes.map((n) => ({ ...n, position: pos[n.id] ?? n.position })) })
    setSelectedNodeId(null)
  }, [challenge, invalidate])

  // ── React Flow wiring ──────────────────────────────────────────────────
  //
  // React Flow owns one thing we cannot derive: the measured size of each
  // rendered node. It reports that through onNodesChange as a 'dimensions'
  // change, and without applying it the library never learns how big anything
  // is — so fitView has no bounds to fit and the board stays stuck at whatever
  // zoom the first node got. So the view nodes live in their own state, fed by
  // applyNodeChanges, and are rebuilt from `graph` (still the single source of
  // truth for the design) whenever the design or the live metrics change.
  const onNodesChange = useCallback((changes: NodeChange[]) => {
    setRfNodes((ns) => applyNodeChanges(changes, ns) as Node<SimNodeData>[])
    // Deletions have to reach `graph` too, or the rebuild effect below puts
    // the node straight back and Backspace appears to do nothing.
    const removed = changes.filter((c) => c.type === 'remove').map((c) => c.id)
    if (removed.length) {
      invalidate()
      setSelectedNodeId((cur) => (cur && removed.includes(cur) ? null : cur))
      setGraph((g) => ({
        nodes: g.nodes.filter((n) => !removed.includes(n.id) || n.kind === 'client'),
        edges: g.edges.filter(
          (e) => !removed.includes(e.source) && !removed.includes(e.target),
        ),
      }))
    }

    const moved = changes.filter(
      (c): c is Extract<NodeChange, { type: 'position' }> => c.type === 'position' && !!c.position,
    )
    if (!moved.length) return
    setGraph((g) => ({
      ...g,
      nodes: g.nodes.map((n) => {
        const m = moved.find((x) => x.id === n.id)
        return m?.position ? { ...n, position: m.position } : n
      }),
    }))
  }, [invalidate])

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      const removed = changes.filter((c) => c.type === 'remove').map((c) => c.id)
      if (!removed.length) return
      invalidate()
      setGraph((g) => ({ ...g, edges: g.edges.filter((e) => !removed.includes(e.id)) }))
    },
    [invalidate],
  )

  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target || c.source === c.target) return
      invalidate()
      setGraph((g) => {
        if (g.edges.some((e) => e.source === c.source && e.target === c.target)) return g
        const next = addEdge({ ...c, id: `e-${c.source}-${c.target}` }, g.edges as Edge[])
        return {
          ...g,
          edges: next.map((e) => ({ id: e.id, source: e.source, target: e.target })),
        }
      })
    },
    [invalidate],
  )

  // Delete / Backspace removes whatever is selected. Handled here rather than
  // through React Flow's own deleteKeyCode, which keys off its internal
  // selection state and does not see a selection this component owns.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      const el = e.target as HTMLElement | null
      if (
        el &&
        (el.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
      )
        return
      if (selectedNodeId) {
        const node = graph.nodes.find((n) => n.id === selectedNodeId)
        if (node && node.kind !== 'client') {
          e.preventDefault()
          removeNode(selectedNodeId)
        }
      } else if (selectedEdgeId) {
        e.preventDefault()
        removeEdgeRef.current?.(selectedEdgeId)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedNodeId, selectedEdgeId, graph.nodes, removeNode])

  const removeEdge = useCallback(
    (id: string) => {
      invalidate()
      setSelectedEdgeId(null)
      setGraph((g) => ({ ...g, edges: g.edges.filter((e) => e.id !== id) }))
    },
    [invalidate],
  )
  // Lets the key handler above call removeEdge without depending on its
  // declaration order.
  const removeEdgeRef = useRef<((id: string) => void) | null>(null)
  removeEdgeRef.current = removeEdge

  // ── render data ────────────────────────────────────────────────────────
  const phase = report && phaseIdx >= 0 ? report.phases[phaseIdx] : null

  const desiredNodes: Node<SimNodeData>[] = useMemo(
    () =>
      graph.nodes.map((n) => {
        const { item, variant } = resolved(n.kind, n.variant)
        const m = phase?.nodes[n.id]
        return {
          id: n.id,
          type: 'sim',
          position: n.position,
          selected: n.id === selectedNodeId,
          data: {
            name: item.name,
            category: item.category,
            variantName: variant.name,
            instances: n.instances,
            scalable: item.scalable,
            offPath: Boolean(item.offPath),
            flagged: focusNodeId === n.id,
            removable: n.kind !== 'client',
            onRemove: () => removeNode(n.id),
            live: m
              ? {
                  utilization: m.utilization,
                  inRps: m.inRps,
                  droppedRps: m.droppedRps,
                  down: m.down,
                }
              : undefined,
          },
        }
      }),
    [graph.nodes, phase, selectedNodeId, focusNodeId, removeNode],
  )

  // Merge the rebuilt nodes over what React Flow is holding, so everything the
  // library measured (`measured`, and the internals keyed off it) survives.
  useEffect(() => {
    setRfNodes((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]))
      return desiredNodes.map((n) => {
        const old = byId.get(n.id)
        return old ? { ...old, ...n } : n
      })
    })
  }, [desiredNodes])

  const maxEdgeRps = useMemo(() => {
    if (!phase) return 0
    return Math.max(1, ...Object.values(phase.edgeRps))
  }, [phase])

  const rfEdges: Edge<FlowEdgeData>[] = useMemo(
    () =>
      graph.edges.map((e) => {
        const rps = phase?.edgeRps[e.id] ?? 0
        const target = phase?.nodes[e.target]
        let status: FlowEdgeData['status'] = 'idle'
        if (phase && rps > 0) {
          if (target?.down || (target?.utilization ?? 0) > 1) status = 'drop'
          else if ((target?.utilization ?? 0) > 0.8) status = 'hot'
          else status = 'ok'
        }
        // Density reads as throughput; speed reads as how hard it is working.
        const share = maxEdgeRps > 0 ? rps / maxEdgeRps : 0
        const packets = Math.max(1, Math.round(1 + share * 6))
        const duration = status === 'hot' ? 2.6 : status === 'drop' ? 1.5 : 1.3 + (1 - share) * 1.2
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          type: 'flow',
          selected: e.id === selectedEdgeId,
          markerEnd: { type: MarkerType.ArrowClosed },
          data: { packets, duration, status },
        }
      }),
    [graph.edges, phase, maxEdgeRps, selectedEdgeId],
  )

  const selectedNode = graph.nodes.find((n) => n.id === selectedNodeId) ?? null
  const selectedEdge = useMemo(() => {
    const e = graph.edges.find((x) => x.id === selectedEdgeId)
    if (!e) return null
    const from = graph.nodes.find((n) => n.id === e.source)
    const to = graph.nodes.find((n) => n.id === e.target)
    if (!from || !to) return null
    return { id: e.id, from: kitByKind[from.kind].name, to: kitByKind[to.kind].name }
  }, [graph, selectedEdgeId])

  // ── challenge picker ───────────────────────────────────────────────────
  if (!challenge) {
    return (
      <div className="simpick">
        <div className="simpick__inner">
          <div className="simpick__badge">Build it yourself</div>
          <h1 className="simpick__title">Simulator</h1>
          <p className="simpick__lead">
            The architectures show you a design that works. This is the other half: you place the
            components, wire them together, pick each one's variant — then run real traffic through
            it and watch exactly where it gives out.
          </p>
          <div className="simpick__steps">
            {[
              ['Build', 'Drop components on a board and connect them.'],
              ['Choose', 'Each component has variants, and the variant is usually the decision.'],
              ['Run', 'Four acts: warm-up, normal load, a spike, and a failure.'],
              ['Learn', 'A verdict with what breaks, what holds, and what it cost you.'],
            ].map(([t, d], i) => (
              <div className="simpick__step" key={t}>
                <span className="simpick__n">{i + 1}</span>
                <div>
                  <div className="simpick__st">{t}</div>
                  <div className="simpick__sd">{d}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="simpick__pick">Pick a challenge</div>
          <div className="simpick__cards">
            {challenges.map((c) => (
              <button
                key={c.id}
                className="simcard"
                style={{ borderTopColor: c.accent }}
                onClick={() => {
                  setChallengeId(c.id)
                  clearBoard()
                }}
              >
                <div className="simcard__name" style={{ color: c.accent }}>
                  {c.name}
                </div>
                <div className="simcard__tag">{c.tagline}</div>
                <div className="simcard__hard">{c.theHardPart}</div>
                <div className="simcard__go" style={{ color: c.accent }}>
                  Build it →
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    )
  }

  // ── the builder ────────────────────────────────────────────────────────
  const groups = groupKit()

  return (
    <div className="sim">
      <div className="sim-bar">
        <button
          className="sim-bar__back"
          onClick={() => {
            invalidate()
            setChallengeId(null)
          }}
        >
          ‹ Challenges
        </button>
        <div className="sim-bar__title" style={{ color: challenge.accent }}>
          {challenge.name}
        </div>
        <div className="sim-bar__spacer" />
        <button className="sim-btn sim-btn--ghost" onClick={autoArrange}>
          ⤢ <span>Tidy up</span>
        </button>
        <button className="sim-btn sim-btn--ghost" onClick={clearBoard}>
          ↺ <span>Clear</span>
        </button>
        <button
          className={`sim-btn sim-btn--run ${playing ? 'sim-btn--running' : ''}`}
          onClick={run}
          disabled={playing}
        >
          {playing ? '● Running' : '▶ Run simulation'}
        </button>
      </div>

      <div className="sim-body">
        <aside className={`sim-kit ${paletteOpen ? '' : 'sim-kit--closed'}`}>
          <button className="sim-kit__toggle" onClick={() => setPaletteOpen((p) => !p)}>
            {paletteOpen ? '‹' : '›'}
          </button>
          <div className="sim-kit__intro">
            <strong>Component kit</strong>
            <span>
              <b>+</b> adds, <b>−</b> removes. Drag between the dots on two components to
              connect them.
            </span>
          </div>
          {groups.map(([cat, items]) => (
            <div className="sim-kit__group" key={cat}>
              <div className="sim-kit__cat">
                <span className={`legend__dot legend__dot--${cat}`} />
                {CATEGORY_META[cat as keyof typeof CATEGORY_META].label}
              </div>
              {items.map((item) => {
                const already = graph.nodes.filter((n) => n.kind === item.kind).length
                const atMax = item.kind === 'client' && already > 0
                const canRemove = already > 0 && item.kind !== 'client'
                return (
                  <div
                    key={item.kind}
                    className={`kit-item ${atMax ? 'kit-item--off' : ''}`}
                    title={item.blurb}
                  >
                    <button
                      className="kit-item__add"
                      onClick={() => addComponent(item.kind)}
                      disabled={atMax}
                      title={`Add ${item.name} to the board`}
                    >
                      <span className="kit-item__name">{item.name}</span>
                    </button>
                    {already > 0 && <span className="kit-item__n">{already}</span>}
                    <span className="kit-item__pm">
                      <button
                        className="kit-item__btn kit-item__btn--minus"
                        onClick={() => removeLastOfKind(item.kind)}
                        disabled={!canRemove}
                        aria-label={`Remove a ${item.name} from the board`}
                        title={
                          canRemove
                            ? `Remove a ${item.name} from the board`
                            : `No ${item.name} on the board`
                        }
                      >
                        −
                      </button>
                      <button
                        className="kit-item__btn kit-item__btn--plus"
                        onClick={() => addComponent(item.kind)}
                        disabled={atMax}
                        aria-label={`Add ${item.name} to the board`}
                        title={`Add ${item.name} to the board`}
                      >
                        +
                      </button>
                    </span>
                  </div>
                )
              })}
            </div>
          ))}
        </aside>

        <div className="sim-canvas">
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, n) => {
              setSelectedNodeId(n.id)
              setSelectedEdgeId(null)
            }}
            onEdgeClick={(_, e) => {
              setSelectedEdgeId(e.id)
              setSelectedNodeId(null)
            }}
            onPaneClick={() => {
              setSelectedNodeId(null)
              setSelectedEdgeId(null)
            }}
            nodesDraggable
            nodesConnectable
            elementsSelectable
            deleteKeyCode={null}
            minZoom={0.2}
            maxZoom={1.6}
            fitView
            fitViewOptions={{ padding: 0.12 }}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={20} />
            <Controls showInteractive={false} position="bottom-right" />
            <Refit dep={`${challengeId}-${graph.nodes.length}`} />
          </ReactFlow>

          {graph.nodes.length <= 1 && !report && (
            <div className="sim-empty">
              <div className="sim-empty__t">An empty board and one client.</div>
              <div className="sim-empty__d">
                Add components from the kit, then drag from the dot on a component's right edge to
                another component's left edge. To take one off again, use the − in the kit
                or the × on the component.
              </div>
              <button className="sim-btn" onClick={loadReference}>
                Not sure where to start? Load a worked example
              </button>
            </div>
          )}

          {phase && (
            <div className={`hud hud--${phase.phase.id}`}>
              <div className="hud__top">
                <span className="hud__act">
                  Act {phaseIdx + 1}/{report!.phases.length}
                </span>
                <span className="hud__name">{phase.phase.name}</span>
                {phase.phase.load !== 1 && (
                  <span className="hud__load">{formatLoad(phase.phase.load)}</span>
                )}
              </div>
              <div className="hud__caption">{phase.phase.caption}</div>
              <div className="hud__stats">
                <HudStat label="offered" value={fmtRps(phase.offeredRps)} />
                <HudStat
                  label="served"
                  value={fmtRps(phase.servedRps)}
                  tone={phase.servedRps < phase.offeredRps * 0.95 ? 'bad' : 'good'}
                />
                <HudStat
                  label="dropped"
                  value={fmtRps(phase.droppedRps)}
                  tone={phase.droppedRps > 0 ? 'bad' : 'good'}
                />
                <HudStat
                  label="p99"
                  value={`${phase.p99Ms}ms`}
                  tone={phase.p99Ms > challenge.traffic.p99BudgetMs ? 'bad' : 'good'}
                />
              </div>
              {phase.bottleneck && (
                <div className="hud__bottleneck">
                  bottleneck: {kitByKind[graph.nodes.find((n) => n.id === phase.bottleneck)!.kind].name}
                </div>
              )}
              {playing && (
                <div className="hud__progress">
                  <div className="hud__progress-fill" key={phaseIdx} />
                </div>
              )}
              <div className="hud__scrub">
                {report!.phases.map((p, i) => (
                  <button
                    key={p.phase.id}
                    className={`hud__dot ${i === phaseIdx ? 'hud__dot--on' : ''}`}
                    onClick={() => {
                      stop()
                      setPlaying(false)
                      setPhaseIdx(i)
                    }}
                    title={p.phase.name}
                  >
                    {p.phase.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* The verdict waits until the run has played out — reading the answer
            while the traffic is still flowing spoils the only suspense here. */}
        {report && !playing && !selectedNode && !selectedEdge ? (
          <SimReport
            challenge={challenge}
            report={report}
            onFocusNode={setFocusNodeId}
            onLoadReference={loadReference}
            onRerun={run}
          />
        ) : (
          <SimInspector
            challenge={challenge}
            node={selectedNode}
            edge={selectedEdge}
            onVariant={setVariant}
            onInstances={bumpInstances}
            onRemove={removeNode}
            onRemoveEdge={removeEdge}
            onOpenDoc={onOpenDoc}
            onClear={clearBoard}
          />
        )}
      </div>
    </div>
  )
}

/** Palette order follows a request's journey: in at the edge, out at the data. */
function groupKit(): [string, typeof kit][] {
  const order = ['client', 'edge', 'compute', 'cache', 'datastore', 'queue', 'external']
  return order
    .map((cat) => [cat, kit.filter((k) => k.category === cat)] as [string, typeof kit])
    .filter(([, items]) => items.length > 0)
}

function HudStat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className={`hud__stat ${tone ? `hud__stat--${tone}` : ''}`}>
      <span className="hud__stat-v">{value}</span>
      <span className="hud__stat-k">{label}</span>
    </div>
  )
}

function fmtRps(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M/s`
  if (n >= 10_000) return `${Math.round(n / 1000)}k/s`
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}k/s`
  return `${Math.round(n)}/s`
}

function formatLoad(load: number): string {
  if (load < 1) return `${Math.round(load * 100)}% load`
  return `${load}× load`
}

/**
 * Re-fit the board once React Flow has measured it.
 *
 * `useNodesInitialized` does not reliably flip back to false when nodes are
 * added to an already-initialised graph, and freshly-mounted nodes report
 * their size a frame or three later — on a slower device, later still. A
 * single timed fit therefore measures a stale (often single-node) bounding
 * box and leaves the rest of the design off screen. Firing a few times over
 * half a second is idempotent and costs nothing, and it is far more reliable
 * than guessing one delay.
 */
function Refit({ dep }: { dep: string }) {
  const initialized = useNodesInitialized()
  const { fitView } = useReactFlow()
  useEffect(() => {
    if (!initialized) return
    const timers = [60, 260, 600].map((ms) =>
      window.setTimeout(() => fitView({ padding: 0.12, duration: 260, maxZoom: 1 }), ms),
    )
    return () => timers.forEach(window.clearTimeout)
  }, [initialized, dep, fitView])

  // Keep the whole board in view when the window or the panel changes size.
  useEffect(() => {
    const onResize = () => fitView({ padding: 0.12, maxZoom: 1 })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [fitView])
  return null
}

/** Keeps the layout module honest about node height. */
export const SIM_NODE_HEIGHT = SIM_NODE_H
