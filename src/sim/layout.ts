import dagre from '@dagrejs/dagre'
import type { SimGraph } from './types'

/** Every board node is drawn at the same size, so layout can be exact. */
export const SIM_NODE_W = 184
export const SIM_NODE_H = 96

/**
 * Is the board being shown on a phone? A left-to-right request flow is the
 * right picture on a desktop, but a dozen 184px nodes across a 375px screen
 * zooms down to something nobody can read. Stacking top-to-bottom trades a
 * little narrative clarity for roughly 2.5x the legible size — the same trade
 * the architecture canvas already makes for its mobile-friendly domain.
 */
export function preferredDir(): 'LR' | 'TB' {
  if (typeof window === 'undefined') return 'LR'
  return window.matchMedia('(max-width: 760px)').matches ? 'TB' : 'LR'
}

/** Tidy the board along the direction a request actually flows. */
export function layoutSim(
  graph: SimGraph,
  dir: 'LR' | 'TB' = preferredDir(),
): Record<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph()
  g.setGraph(
    dir === 'TB'
      ? { rankdir: 'TB', nodesep: 26, ranksep: 54, marginx: 16, marginy: 16 }
      : { rankdir: 'LR', nodesep: 30, ranksep: 70, marginx: 24, marginy: 24 },
  )
  g.setDefaultEdgeLabel(() => ({}))
  for (const n of graph.nodes) g.setNode(n.id, { width: SIM_NODE_W, height: SIM_NODE_H })
  for (const e of graph.edges) {
    if (e.source === e.target) continue
    g.setEdge(e.source, e.target)
  }
  dagre.layout(g)
  const out: Record<string, { x: number; y: number }> = {}
  for (const n of graph.nodes) {
    const p = g.node(n.id)
    if (!p) continue
    out[n.id] = { x: p.x - SIM_NODE_W / 2, y: p.y - SIM_NODE_H / 2 }
  }
  return out
}

/** Where to drop a newly-added component so it does not land on anything. */
export function nextSlot(graph: SimGraph): { x: number; y: number } {
  if (!graph.nodes.length) return { x: 40, y: 160 }
  if (preferredDir() === 'TB') {
    // Stacked boards grow downward, so a new piece goes under the lowest one.
    const maxY = Math.max(...graph.nodes.map((n) => n.position.y))
    const row = graph.nodes.filter((n) => Math.abs(n.position.y - maxY) < 4)
    if (row.length < 2) {
      const maxX = Math.max(...row.map((n) => n.position.x))
      return { x: maxX + SIM_NODE_W + 26, y: maxY }
    }
    return { x: 16, y: maxY + SIM_NODE_H + 28 }
  }
  const maxX = Math.max(...graph.nodes.map((n) => n.position.x))
  const column = graph.nodes.filter((n) => Math.abs(n.position.x - maxX) < 4)
  if (column.length < 4) {
    const maxY = Math.max(...column.map((n) => n.position.y))
    return { x: maxX, y: maxY + SIM_NODE_H + 28 }
  }
  return { x: maxX + SIM_NODE_W + 80, y: 60 }
}
