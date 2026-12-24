import { defaultVariant } from './kit'
import { layoutSim } from './layout'
import type { Challenge, SimGraph, SimKind, SimNode } from './types'

let seq = 0

/** A component ready to go on the board, on its default variant unless told otherwise. */
export function createNode(
  kind: SimKind,
  position: SimNode['position'],
  { variant = defaultVariant(kind), instances = 1 }: { variant?: string; instances?: number } = {},
): SimNode {
  return { id: `${kind}-${++seq}`, kind, variant, instances, position }
}

/** A board with just the client on it — where every challenge starts. */
export function emptyBoard(): SimGraph {
  return { nodes: [createNode('client', { x: 40, y: 200 })], edges: [] }
}

/** Tidy every component along the direction a request flows. */
export function arrange(graph: SimGraph): SimGraph {
  const positions = layoutSim(graph)
  return { ...graph, nodes: graph.nodes.map((n) => ({ ...n, position: positions[n.id] ?? n.position })) }
}

/** The challenge's worked answer, wired up and laid out. */
export function referenceBoard({ reference }: Challenge): SimGraph {
  const nodes = reference.nodes.map((spec) => createNode(spec.kind, { x: 0, y: 0 }, spec))
  const idOf = new Map(nodes.map((n) => [n.kind, n.id]))
  const edges = reference.edges.flatMap(([from, to], i) => {
    const source = idOf.get(from)
    const target = idOf.get(to)
    return source && target ? [{ id: `ref-e${i}`, source, target }] : []
  })
  return arrange({ nodes, edges })
}

/** Take a component off the board, along with every wire attached to it. */
export function withoutNode(graph: SimGraph, id: string): SimGraph {
  return {
    nodes: graph.nodes.filter((n) => n.id !== id),
    edges: graph.edges.filter((e) => e.source !== id && e.target !== id),
  }
}
