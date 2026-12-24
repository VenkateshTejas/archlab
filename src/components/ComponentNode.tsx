import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { CATEGORY_META } from '../categories'
import type { NodeCategory } from '../types'

type ComponentNodeData = {
  title: string
  category: NodeCategory
  /** The current tech/strategy, if this node poses a decision. */
  activeLabel?: string
  /** Affected by the selected node, which is on its recommended choice. */
  isHighlighted: boolean
  /** Affected by the selected node, which has been swapped to something worse. */
  isImpacted: boolean
  /** This node's own choice deviates from the reference design. */
  isChanged: boolean
  isCategoryMatch: boolean
  isDimmed: boolean
}

export type ArchFlowNode = Node<ComponentNodeData, 'component'>

// Custom React Flow node. Title = component name; chip = the currently-selected
// swap option (so a swap is visible at a glance); "swap" badge if clickable.
export function ComponentNode({
  data,
  selected,
  targetPosition = Position.Left,
  sourcePosition = Position.Right,
}: NodeProps<ArchFlowNode>) {
  const classes = [
    'node',
    `node--${data.category}`,
    selected && 'node--selected',
    data.isImpacted && 'node--impacted',
    data.isHighlighted && 'node--highlighted',
    data.isCategoryMatch && 'node--cat-match',
    data.isDimmed && 'node--dimmed',
  ]
    .filter(Boolean)
    .join(' ')

  // The handles sit beside the box, not inside it. React Flow measures them to
  // decide where wires attach, and does so while the box is still animating in:
  // as children they'd be caught mid-rise and every wire would miss by 9px.
  return (
    <>
      <div className={classes}>
        {data.isImpacted && <div className="node__flag node__flag--impact">⚠ impacted</div>}
        {data.isChanged && !data.isImpacted && (
          <div className="node__flag node__flag--changed">● changed</div>
        )}
        <div className="node__category">{CATEGORY_META[data.category].label}</div>
        <div className="node__title">{data.title}</div>
        {data.activeLabel && (
          <>
            <div className="node__chip">{data.activeLabel}</div>
            <div className="node__swap">⇆ swap</div>
          </>
        )}
      </div>
      <Handle type="target" position={targetPosition} />
      <Handle type="source" position={sourcePosition} />
    </>
  )
}
