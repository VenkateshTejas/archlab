import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  MarkerType,
  applyNodeChanges,
  useReactFlow,
  useNodesInitialized,
  type Connection,
  type NodeChange,
} from '@xyflow/react'

import { arrange, createNode, emptyBoard, referenceBoard, withoutNode } from '../sim/board'
import { challengeById } from '../sim/challenges'
import { kitByKind, resolved } from '../sim/kit'
import { nextSlot } from '../sim/layout'
import type { NodeMetrics, SimGraph, SimKind, SimNode as BoardNode } from '../sim/types'
import { useSimRun } from '../sim/useSimRun'
import { useRefitOnResize } from '../useRefit'
import { ChallengePicker } from './ChallengePicker'
import { ComponentKit } from './ComponentKit'
import { FlowEdge, type FlowEdgeData, type SimFlowEdge } from './FlowEdge'
import { RunHud } from './RunHud'
import { SimInspector } from './SimInspector'
import { SimNode, type SimFlowNode } from './SimNode'
import { SimReport } from './SimReport'

const nodeTypes = { sim: SimNode }
const edgeTypes = { flow: FlowEdge }

const MAX_INSTANCES = 64

/** Room to leave around the board when framing it. */
const FIT_PADDING = 0.12

interface Props {
  /** Jump to a component's page in Components 101. */
  onOpenDoc: (docId: string) => void
}

/** The one thing on the board you have picked: a component or a wire, never both. */
type Selection = { type: 'node' | 'edge'; id: string } | null

export function SimulatorView({ onOpenDoc }: Props) {
  const [challengeId, setChallengeId] = useState<string | null>(null)
  const [graph, setGraph] = useState<SimGraph>(emptyBoard)
  const [selection, setSelection] = useState<Selection>(null)
  /** Lit up by hovering a finding in the report. */
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null)
  const [kitOpen, setKitOpen] = useState(true)
  const { report, phase, phaseIdx, playing, play, invalidate, showPhase } = useSimRun()

  const challenge = challengeId ? challengeById[challengeId] : null

  // On a phone the page itself scrolls, so moving between the picker and a
  // board would otherwise keep the previous screen's scroll position and drop
  // you into the middle of the new one.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [challengeId])

  // ── board editing ──────────────────────────────────────────────────────
  /** Change the design. Any edit throws away the last run's numbers. */
  const edit = useCallback(
    (change: (g: SimGraph) => SimGraph) => {
      invalidate()
      setGraph(change)
    },
    [invalidate],
  )

  function replaceBoard(next: SimGraph) {
    invalidate()
    setSelection(null)
    setGraph(next)
  }

  function addComponent(kind: SimKind) {
    edit((g) => {
      if (kind === 'client' && g.nodes.some((n) => n.kind === 'client')) return g
      return { ...g, nodes: [...g.nodes, createNode(kind, nextSlot(g))] }
    })
  }

  /** Take one of this kind off the board — the mirror of the kit's +. */
  function removeLastOfKind(kind: SimKind) {
    // Last added is the one the + button just produced, so − undoes it.
    const victim = graph.nodes.filter((n) => n.kind === kind).pop()
    if (!victim || kind === 'client') return
    edit((g) => withoutNode(g, victim.id))
    setSelection((cur) => (cur?.id === victim.id ? null : cur))
  }

  const removeNode = useCallback(
    (id: string) => {
      edit((g) => withoutNode(g, id))
      setSelection((cur) => (cur?.type === 'node' ? null : cur))
    },
    [edit],
  )

  const removeEdge = useCallback(
    (id: string) => {
      edit((g) => ({ ...g, edges: g.edges.filter((e) => e.id !== id) }))
      setSelection(null)
    },
    [edit],
  )

  function updateNode(id: string, change: (n: BoardNode) => Partial<BoardNode>) {
    edit((g) => ({
      ...g,
      nodes: g.nodes.map((n) => (n.id === id ? { ...n, ...change(n) } : n)),
    }))
  }

  function connect({ source, target }: Connection) {
    if (!source || !target || source === target) return
    edit((g) => {
      if (g.edges.some((e) => e.source === source && e.target === target)) return g
      return { ...g, edges: [...g.edges, { id: `e-${source}-${target}`, source, target }] }
    })
  }

  // Delete / Backspace removes whatever is selected. Handled here rather than
  // through React Flow's own deleteKeyCode, which keys off its internal
  // selection state and does not see a selection this component owns.
  useEffect(() => {
    if (!selection) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      const el = e.target as HTMLElement
      if (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return
      if (selection.type === 'edge') {
        e.preventDefault()
        removeEdge(selection.id)
        return
      }
      const node = graph.nodes.find((n) => n.id === selection.id)
      if (!node || node.kind === 'client') return
      e.preventDefault()
      removeNode(node.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selection, graph.nodes, removeNode, removeEdge])

  // ── React Flow wiring ──────────────────────────────────────────────────
  //
  // React Flow owns one thing we cannot derive: the measured size of each
  // rendered node. It reports that through onNodesChange as a 'dimensions'
  // change, and without applying it the library never learns how big anything
  // is — so fitView has no bounds to fit and the board stays stuck at whatever
  // zoom the first node got. So the view nodes live in their own state, fed by
  // applyNodeChanges, and are rebuilt from `graph` (still the single source of
  // truth for the design) whenever the design or the live metrics change.
  const [rfNodes, setRfNodes] = useState<SimFlowNode[]>([])

  const onNodesChange = useCallback((changes: NodeChange<SimFlowNode>[]) => {
    setRfNodes((ns) => applyNodeChanges(changes, ns))
    const moved = new Map(
      changes.flatMap((c) => (c.type === 'position' && c.position ? [[c.id, c.position]] : [])),
    )
    if (!moved.size) return
    setGraph((g) => ({
      ...g,
      nodes: g.nodes.map((n) => {
        const position = moved.get(n.id)
        return position ? { ...n, position } : n
      }),
    }))
  }, [])

  const desiredNodes: SimFlowNode[] = useMemo(
    () =>
      graph.nodes.map((n) => {
        const { item, variant } = resolved(n.kind, n.variant)
        return {
          id: n.id,
          type: 'sim',
          position: n.position,
          selected: selection?.type === 'node' && selection.id === n.id,
          data: {
            name: item.name,
            category: item.category,
            variantName: variant.name,
            instances: n.instances,
            offPath: Boolean(item.offPath),
            flagged: focusNodeId === n.id,
            live: phase?.nodes[n.id],
            // Every design needs its client, so that one offers no way off.
            onRemove: n.kind === 'client' ? undefined : () => removeNode(n.id),
          },
        }
      }),
    [graph.nodes, phase, selection, focusNodeId, removeNode],
  )

  // Merge the rebuilt nodes over what React Flow is holding, so everything the
  // library measured (`measured`, and the internals keyed off it) survives.
  useEffect(() => {
    setRfNodes((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]))
      return desiredNodes.map((n) => ({ ...byId.get(n.id), ...n }))
    })
  }, [desiredNodes])

  const rfEdges: SimFlowEdge[] = useMemo(() => {
    const busiest = phase ? Math.max(1, ...Object.values(phase.edgeRps)) : 1
    return graph.edges.map((e) => ({
      ...e,
      type: 'flow',
      selected: selection?.type === 'edge' && selection.id === e.id,
      markerEnd: { type: MarkerType.ArrowClosed },
      data: wireTraffic(phase?.edgeRps[e.id] ?? 0, busiest, phase?.nodes[e.target]),
    }))
  }, [graph.edges, phase, selection])

  if (!challenge) {
    return (
      <ChallengePicker
        onPick={(id) => {
          setChallengeId(id)
          replaceBoard(emptyBoard())
        }}
      />
    )
  }

  const nameOf = (id: string) => {
    const node = graph.nodes.find((n) => n.id === id)
    return node && kitByKind[node.kind].name
  }
  const selectedNode =
    (selection?.type === 'node' && graph.nodes.find((n) => n.id === selection.id)) || null
  const selectedEdge =
    (selection?.type === 'edge' && graph.edges.find((e) => e.id === selection.id)) || null

  const loadReference = () => replaceBoard(referenceBoard(challenge))
  const run = () => {
    play(graph, challenge)
    setSelection(null)
  }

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
        <button className="sim-btn sim-btn--ghost" onClick={() => setGraph(arrange)}>
          ⤢ <span>Tidy up</span>
        </button>
        <button className="sim-btn sim-btn--ghost" onClick={() => replaceBoard(emptyBoard())}>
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
        <ComponentKit
          nodes={graph.nodes}
          open={kitOpen}
          onToggle={() => setKitOpen((o) => !o)}
          onAdd={addComponent}
          onRemove={removeLastOfKind}
        />

        <div className="sim-canvas">
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            defaultMarkerColor="context-stroke" // arrowheads match their wire
            onNodesChange={onNodesChange}
            onConnect={connect}
            onNodeClick={(_, n) => setSelection({ type: 'node', id: n.id })}
            onEdgeClick={(_, e) => setSelection({ type: 'edge', id: e.id })}
            onPaneClick={() => setSelection(null)}
            deleteKeyCode={null}
            minZoom={0.2}
            maxZoom={1.6}
            fitView
            fitViewOptions={{ padding: FIT_PADDING }}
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

          {report && phase && (
            <RunHud
              phases={report.phases}
              phaseIdx={phaseIdx}
              playing={playing}
              p99BudgetMs={challenge.traffic.p99BudgetMs}
              bottleneck={phase.bottleneck ? nameOf(phase.bottleneck) : undefined}
              onShowPhase={showPhase}
            />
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
            edge={
              selectedEdge && {
                id: selectedEdge.id,
                from: nameOf(selectedEdge.source) ?? '',
                to: nameOf(selectedEdge.target) ?? '',
              }
            }
            maxInstances={MAX_INSTANCES}
            onVariant={(id, variant) => updateNode(id, () => ({ variant }))}
            onInstances={(id, delta) =>
              updateNode(id, (n) => ({
                instances: Math.max(1, Math.min(MAX_INSTANCES, n.instances + delta)),
              }))
            }
            onRemove={removeNode}
            onRemoveEdge={removeEdge}
            onOpenDoc={onOpenDoc}
            onClear={() => replaceBoard(emptyBoard())}
          />
        )}
      </div>
    </div>
  )
}

/** How a wire should look, given what it carries and the state of the far end. */
function wireTraffic(rps: number, busiest: number, target?: NodeMetrics): FlowEdgeData {
  if (!target || rps <= 0) return { status: 'idle', packets: 0, duration: 0 }
  // Density reads as throughput; speed reads as how hard the far end is working.
  const share = rps / busiest
  const packets = Math.round(1 + share * 6)
  if (target.down || target.utilization > 1) return { status: 'drop', packets, duration: 1.5 }
  if (target.utilization > 0.8) return { status: 'hot', packets, duration: 2.6 }
  return { status: 'ok', packets, duration: 1.3 + (1 - share) * 1.2 }
}

/**
 * Re-fit the board once React Flow has measured it, and whenever the window or
 * the kit changes how much room there is.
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
      window.setTimeout(() => fitView({ padding: FIT_PADDING, duration: 260, maxZoom: 1 }), ms),
    )
    return () => timers.forEach(window.clearTimeout)
  }, [initialized, dep, fitView])

  useRefitOnResize({ padding: FIT_PADDING, duration: 200, maxZoom: 1 })
  return null
}
