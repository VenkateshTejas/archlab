import dagre from '@dagrejs/dagre'
import type { ArchNode, ArchEdge } from './types'
import { measureNodes } from './nodeSize'

/**
 * Auto-layout the graph left-to-right with dagre. Dagre assigns each node to a
 * "rank" by following edge direction and orders nodes within a rank to minimize
 * edge crossings — so the diagram stays clean and non-overlapping no matter how
 * many components a domain has. Returns a map of nodeId -> top-left position.
 *
 * Each node is reserved at its *own* measured size (see nodeSize.ts) rather than
 * one flat guess — a node with a long option label is genuinely wider, and
 * spacing it as if it weren't is what makes boxes collide.
 */
export function layoutDomain(
  nodes: ArchNode[],
  edges: ArchEdge[],
  dir: 'LR' | 'TB' = 'LR',
): Record<string, { x: number; y: number }> {
  const sizes = measureNodes(nodes)
  const g = new dagre.graphlib.Graph()
  g.setGraph(
    dir === 'TB'
      ? {
          rankdir: 'TB', // top-to-bottom — reads well on a tall phone screen
          nodesep: 44, // horizontal gap between siblings in the same rank
          ranksep: 58, // vertical gap between ranks (tighter; labels are short)
          marginx: 20,
          marginy: 20,
        }
      : {
          rankdir: 'LR', // left-to-right request flow
          nodesep: 30, // vertical gap between nodes in the same rank
          ranksep: 95, // horizontal gap between ranks — room for edge labels
          marginx: 20,
          marginy: 20,
        },
  )
  g.setDefaultEdgeLabel(() => ({}))

  for (const n of nodes) g.setNode(n.id, sizes[n.id])
  for (const e of edges) g.setEdge(e.source, e.target)

  dagre.layout(g)

  const positions: Record<string, { x: number; y: number }> = {}
  for (const n of nodes) {
    const { x, y } = g.node(n.id)
    // dagre centers nodes; React Flow positions by top-left corner.
    positions[n.id] = {
      x: x - sizes[n.id].width / 2,
      y: y - sizes[n.id].height / 2,
    }
  }
  return positions
}
