import type { ArchNode } from './types'

/**
 * Node box sizing.
 *
 * The canvas has two sources of truth for how big a node is: dagre (which
 * reserves space during layout) and CSS (which draws the box). If they
 * disagree, boxes overlap — a node whose chip text is wider than the reserved
 * width grows rightward into its neighbour. So we measure the text once here
 * and use the same number for both: dagre spacing *and* the rendered width.
 *
 * Sizes are worst-case across every option a node can be swapped to, so the
 * diagram's geometry stays put while you swap instead of reflowing under you.
 *
 * The metrics below mirror `.node*` in styles.css — keep them in sync.
 */

const FONT_STACK = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`

const TITLE_FONT = `600 13px ${FONT_STACK}`
const CHIP_FONT = `600 11px ${FONT_STACK}`
const CATEGORY_FONT = `400 9px ${FONT_STACK}`

const MIN_W = 150 // .node min-width
const CHROME_W = 30 // padding 12+12, border-left 4, border-right 1.5 (rounded up)
const CHIP_CHROME_W = 18 // .node__chip padding 8+8 + 1px border each side
const CATEGORY_TRACKING = 0.8 // .node__category letter-spacing, not in measureText
const SWAP_BADGE_W = 46 // "⇆ swap" + its 9px right offset, sitting beside the category

const H_PLAIN = 50 // category + title
const H_WITH_CHIP = 74 // category + title + option chip

let ctx: CanvasRenderingContext2D | null = null

/** Text width in px, via a detached canvas — no layout thrash, no DOM needed. */
function textWidth(text: string, font: string): number {
  if (!ctx) ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return text.length * 7 // canvas unavailable: rough per-char fallback
  ctx.font = font
  return ctx.measureText(text).width
}

const CATEGORY_LABEL: Record<string, string> = {
  client: 'Client',
  edge: 'Edge',
  compute: 'Service',
  cache: 'Cache',
  datastore: 'Datastore',
  queue: 'Async',
  external: 'External',
}

export interface NodeSize {
  width: number
  height: number
}

/** Measure one node at its widest — the longest option it could ever display. */
export function measureNode(node: ArchNode): NodeSize {
  const hasDecision = Boolean(node.decision)

  // ComponentNode strips a trailing "(default tech)" from the title when the
  // node is swappable, so measure the string that actually renders.
  const title = hasDecision ? node.label.replace(/\s*\(.*\)$/, '') : node.label

  const categoryText = CATEGORY_LABEL[node.category] ?? node.category
  let categoryRow =
    textWidth(categoryText.toUpperCase(), CATEGORY_FONT) + categoryText.length * CATEGORY_TRACKING
  // The "⇆ swap" badge is absolutely positioned top-right, on the category's row.
  if (hasDecision) categoryRow += SWAP_BADGE_W

  const widest = Math.max(
    textWidth(title, TITLE_FONT),
    categoryRow,
    ...(node.decision?.options ?? []).map((o) => textWidth(o.label, CHIP_FONT) + CHIP_CHROME_W),
  )

  return {
    width: Math.max(MIN_W, Math.ceil(widest + CHROME_W)),
    height: hasDecision ? H_WITH_CHIP : H_PLAIN,
  }
}

/** Measure every node in a domain, keyed by node id. */
export function measureNodes(nodes: ArchNode[]): Record<string, NodeSize> {
  const sizes: Record<string, NodeSize> = {}
  for (const n of nodes) sizes[n.id] = measureNode(n)
  return sizes
}
