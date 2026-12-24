import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { CATEGORY_META } from '../categories'
import { compactRps } from '../sim/format'
import type { NodeMetrics } from '../sim/types'
import type { NodeCategory } from '../types'

type SimNodeData = {
  name: string
  category: NodeCategory
  variantName: string
  instances: number
  offPath: boolean
  /** Live metrics while a run is on screen — absent before the first run. */
  live?: NodeMetrics
  /** Flagged by a finding the user is hovering in the report. */
  flagged: boolean
  /** Take this component off the board. Absent when it has to stay (the client). */
  onRemove?: () => void
}

export type SimFlowNode = Node<SimNodeData, 'sim'>

/**
 * A component on the simulator board. Identical in spirit to the architecture
 * canvas node, plus the thing that makes a simulation worth watching: a load
 * gauge that fills in real time and goes red when the component is shedding
 * traffic.
 */
export function SimNode({ data, selected }: NodeProps<SimFlowNode>) {
  const live = data.live
  const u = live?.utilization ?? 0
  const state = live?.down ? 'down' : u > 1 ? 'over' : u > 0.8 ? 'hot' : u > 0 ? 'ok' : 'idle'

  const classes = [
    'snode',
    `snode--${data.category}`,
    `snode--${state}`,
    selected ? 'snode--selected' : '',
    data.flagged ? 'snode--flagged' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={classes}>
      <Handle type="target" position={Position.Left} className="snode__handle" />

      {/* Removal has to be reachable without hunting for it. `nodrag` keeps
          React Flow from treating the press as the start of a drag. */}
      {data.onRemove && (
        <button
          className="snode__del nodrag"
          title={`Remove ${data.name}`}
          aria-label={`Remove ${data.name}`}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            data.onRemove?.()
          }}
        >
          ×
        </button>
      )}

      {state === 'down' && <div className="snode__flag snode__flag--down">✕ down</div>}
      {live && state === 'over' && (
        <div className="snode__flag snode__flag--over">
          ⚠ shedding {compactRps(live.droppedRps)}/s
        </div>
      )}

      <div className="snode__head">
        <span className="snode__cat">{CATEGORY_META[data.category].label}</span>
        {data.instances > 1 && <span className="snode__mult">×{data.instances}</span>}
      </div>
      <div className="snode__title">{data.name}</div>
      <div className="snode__variant">{data.variantName}</div>

      {live && !data.offPath && (
        <div className="snode__meter" title={`${Math.round(u * 100)}% utilised`}>
          <div className="snode__bar">
            <div className="snode__fill" style={{ width: `${Math.min(100, u * 100)}%` }} />
            {u > 1 && <div className="snode__over" />}
          </div>
          <div className="snode__nums">
            <span className="snode__rps">{compactRps(live.inRps)}/s</span>
            <span className="snode__pct">{Math.round(u * 100)}%</span>
          </div>
        </div>
      )}
      {live && data.offPath && <div className="snode__offpath">off the request path</div>}

      <Handle type="source" position={Position.Right} className="snode__handle" />
    </div>
  )
}
