import { useMemo, type CSSProperties } from 'react'
import { MarkerType, Position, type Edge } from '@xyflow/react'

import { canvasTitle, isSwapped } from './archNode'
import type { ArchFlowNode } from './components/ComponentNode'
import { layoutDomain } from './layout'
import { measureNodes } from './nodeSize'
import type { ArchEdge, ArchNode, Choices, Domain, NodeCategory } from './types'

/** Which sides of a box its wires use, so they follow the way the graph flows. */
const LEFT_TO_RIGHT = { targetPosition: Position.Left, sourcePosition: Position.Right }
const TOP_TO_BOTTOM = { targetPosition: Position.Top, sourcePosition: Position.Bottom }

interface ArchState {
  domain: Domain
  /** The active option at every decision node. */
  choices: Choices
  selectedNode: ArchNode | null
  selectedCategory: NodeCategory | null
}

/**
 * Turns a domain plus what the user has done to it into the nodes and edges
 * React Flow draws: laid out, sized, and lit up with the consequences of the
 * current swap.
 */
export function useArchGraph({ domain, choices, selectedNode, selectedCategory }: ArchState) {
  // Each node is drawn at the exact width dagre reserved for it, so a box can
  // never grow past its slot and collide with a neighbour.
  const { sizes, positions, ranks, sides } = useMemo(() => {
    const sizes = measureNodes(domain.nodes)
    const positions = layoutDomain(domain.nodes, domain.edges, sizes, domain.layout)
    return domain.layout === 'TB'
      ? { sizes, positions, ranks: rankAlong('y', positions), sides: TOP_TO_BOTTOM }
      : { sizes, positions, ranks: rankAlong('x', positions), sides: LEFT_TO_RIGHT }
  }, [domain])

  // The consequence cascade: the components the selected node's *current*
  // choice affects, each with its place in the order the damage spreads.
  const cascade = useMemo(() => {
    const option = selectedNode?.decision?.options.find((o) => o.id === choices[selectedNode.id])
    if (!selectedNode || !option) return new Map<string, number>()
    return cascadeOrder(option.affects, hopsFrom(selectedNode.id, domain.edges))
  }, [selectedNode, choices, domain])

  // Away from the reference design, the cascade renders as *impact* (red + ⚠)
  // rather than a neutral highlight — this is how "what breaks" shows up on the
  // diagram, not just in the panel.
  const isImpact = selectedNode !== null && isSwapped(selectedNode, choices[selectedNode.id])

  const nodes: ArchFlowNode[] = useMemo(
    () =>
      domain.nodes.map((n) => {
        const step = cascade.get(n.id)
        return {
          id: n.id,
          type: 'component',
          position: positions[n.id],
          ...sides,
          style: {
            width: sizes[n.id].width,
            // Timing, not styling: CSS reads these as animation delays.
            '--rank': ranks[n.id], // layer along the flow — staggers the entrance
            '--hop': step ?? 0, // place in the cascade — staggers the damage
          } as CSSProperties,
          data: {
            title: canvasTitle(n),
            category: n.category,
            activeLabel: n.decision?.options.find((o) => o.id === choices[n.id])?.label,
            isHighlighted: step !== undefined && !isImpact,
            isImpacted: step !== undefined && isImpact,
            isChanged: isSwapped(n, choices[n.id]),
            isCategoryMatch: n.category === selectedCategory,
            isDimmed: selectedCategory !== null && n.category !== selectedCategory,
          },
        }
      }),
    [domain, choices, cascade, isImpact, positions, sizes, ranks, sides, selectedCategory],
  )

  const edges: Edge[] = useMemo(
    () =>
      domain.edges.map((e) => {
        const inCascade = e.source === selectedNode?.id && cascade.has(e.target)
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.label,
          // Control-plane edges (DNS resolution) are not request hops — never animate them.
          animated: (e.async && !e.control) || inCascade,
          markerEnd: { type: MarkerType.ArrowClosed },
          className: edgeClass(e, inCascade, isImpact),
        }
      }),
    [domain, selectedNode, cascade, isImpact],
  )

  return { nodes, edges }
}

function edgeClass(e: ArchEdge, inCascade: boolean, isImpact: boolean): string | undefined {
  if (inCascade) return isImpact ? 'edge--impact' : 'edge--cascade'
  if (e.control) return 'edge--control'
  return e.async ? 'edge--async' : undefined
}

/** How many hops downstream every reachable node sits from `start`. */
function hopsFrom(start: string, edges: ArchEdge[]): Map<string, number> {
  const hops = new Map([[start, 0]])
  // A Map iterates entries added mid-loop, which makes it its own BFS queue.
  for (const [id, depth] of hops) {
    for (const e of edges) {
      if (e.source === id && !hops.has(e.target)) hops.set(e.target, depth + 1)
    }
  }
  return hops
}

/**
 * Order the cascade, 1-based. Most `affects` targets are direct neighbours (and
 * some aren't reachable along directed edges at all), so hop distance alone
 * would fire them on the same frame. Sort by distance where the graph gives
 * one, then by authored order, and step through — the damage always ripples.
 */
function cascadeOrder(affects: string[], hops: Map<string, number>): Map<string, number> {
  const distance = (id: string) => hops.get(id) ?? Infinity
  // Array#sort is stable, so equal distances keep their authored order.
  const ordered = [...affects].sort((a, b) =>
    distance(a) === distance(b) ? 0 : distance(a) - distance(b),
  )
  return new Map(ordered.map((id, i) => [id, i + 1]))
}

/**
 * Each node's layer along the flow axis — drives the staggered entrance, so the
 * diagram assembles itself one layer at a time instead of landing as a slab.
 */
function rankAlong(
  axis: 'x' | 'y',
  positions: Record<string, { x: number; y: number }>,
): Record<string, number> {
  const at = (p: { x: number; y: number }) => Math.round(p[axis])
  const layers = [...new Set(Object.values(positions).map(at))].sort((a, b) => a - b)
  return Object.fromEntries(
    Object.entries(positions).map(([id, p]) => [id, layers.indexOf(at(p))]),
  )
}
