import { Handle, Position } from '@xyflow/react'
import type { NodeCategory } from '../types'

export interface SimNodeData {
  name: string
  category: NodeCategory
  variantName: string
  instances: number
  scalable: boolean
  offPath: boolean
  /** Live metrics while a run is playing — absent before the first run. */
  live?: {
    utilization: number
    inRps: number
    droppedRps: number
    down: boolean
  }
  /** Flagged by a finding the user is hovering/selecting in the report. */
  flagged?: boolean
  /** False for the Client, which every design needs exactly one of. */
  removable?: boolean
  /** Take this component off the board. */
  onRemove?: () => void
  [key: string]: unknown
}

const CATEGORY_LABEL: Record<NodeCategory, string> = {
  client: 'Client',
  edge: 'Edge',
  compute: 'Service',
  cache: 'Cache',
  datastore: 'Datastore',
  queue: 'Async',
  external: 'External',
}

function rps(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 10_000) return `${Math.round(n / 1000)}k`
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}k`
  if (n >= 100) return `${Math.round(n)}`
  return n > 0 ? n.toFixed(0) : '0'
}

/**
 * A component on the simulator board. Identical in spirit to the architecture
 * canvas node, plus the thing that makes a simulation worth watching: a load
 * gauge that fills in real time and goes red when the component is shedding
 * traffic.
 */
export function SimNode({ data, selected }: { data: SimNodeData; selected: boolean }) {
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
      {data.removable && (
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

      {live?.down && <div className="snode__flag snode__flag--down">✕ down</div>}
      {!live?.down && state === 'over' && (
        <div className="snode__flag snode__flag--over">⚠ shedding {rps(live!.droppedRps)}/s</div>
      )}

      <div className="snode__head">
        <span className="snode__cat">{CATEGORY_LABEL[data.category]}</span>
        {data.instances > 1 && <span className="snode__mult">×{data.instances}</span>}
      </div>
      <div className="snode__title">{data.name}</div>
      <div className="snode__variant">{data.variantName}</div>

      {live && !data.offPath && (
        <div className="snode__meter" title={`${Math.round(u * 100)}% utilised`}>
          <div className="snode__bar">
            <div
              className="snode__fill"
              style={{ width: `${Math.min(100, u * 100)}%` }}
            />
            {u > 1 && <div className="snode__over" />}
          </div>
          <div className="snode__nums">
            <span className="snode__rps">{rps(live.inRps)}/s</span>
            <span className="snode__pct">{Math.round(u * 100)}%</span>
          </div>
        </div>
      )}
      {live && data.offPath && <div className="snode__offpath">off the request path</div>}

      <Handle type="source" position={Position.Right} className="snode__handle" />
    </div>
  )
}
